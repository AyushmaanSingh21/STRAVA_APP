package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/strava"
)

const testSecret = "s3cret-value"

// withStrava points the client at a fake token endpoint for one test.
func withStrava(t *testing.T, h http.HandlerFunc) {
	t.Helper()
	srv := httptest.NewServer(h)
	old := strava.APIBaseURL
	strava.APIBaseURL = srv.URL
	t.Cleanup(func() { strava.APIBaseURL = old; srv.Close() })
}

func post(h http.HandlerFunc, body string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	h(rec, httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body)))
	return rec
}

var app = strava.OAuth{ClientID: "42", ClientSecret: testSecret}

func TestExchangeSendsServerSideCredentials(t *testing.T) {
	withStrava(t, func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		if r.URL.Path != "/oauth/token" || r.PostForm.Get("client_id") != "42" ||
			r.PostForm.Get("client_secret") != testSecret || r.PostForm.Get("code") != "abc" ||
			r.PostForm.Get("grant_type") != "authorization_code" {
			t.Errorf("unexpected token request: %s %v", r.URL.Path, r.PostForm)
		}
		_, _ = w.Write([]byte(`{"access_token":"a","refresh_token":"r","expires_at":123,"athlete":{"id":168504644,"firstname":"Ayu"}}`))
	})
	rec := post(ExchangeToken(app), `{"code":" abc "}`)
	if rec.Code != 200 || rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("code %d, cache %q", rec.Code, rec.Header().Get("Cache-Control"))
	}
	var out struct {
		AccessToken string `json:"access_token"`
		ExpiresAt   int64  `json:"expires_at"`
		Athlete     struct {
			ID int64 `json:"id"`
		} `json:"athlete"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil || out.AccessToken != "a" || out.ExpiresAt != 123 || out.Athlete.ID != 168504644 {
		t.Fatalf("body %s (%v)", rec.Body, err)
	}
}

func TestTokenErrorMapping(t *testing.T) {
	cases := []struct {
		name, body string
		status     int
		want       int
	}{
		{"bad code", `{"errors":[{"resource":"AuthorizationCode","code":"invalid"}]}`, 400, 401},
		{"bad refresh token", `{"errors":[{"resource":"RefreshToken","code":"invalid"}]}`, 400, 401},
		{"our app credentials are wrong", `{"errors":[{"resource":"Application","code":"invalid"}]}`, 401, 502},
		{"strava down", `oops`, 503, 502},
		{"rate limited", `{}`, 429, 502},
		{"200 without tokens", `{}`, 200, 502},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			withStrava(t, func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(c.status)
				_, _ = w.Write([]byte(c.body))
			})
			for _, rec := range []*httptest.ResponseRecorder{
				post(ExchangeToken(app), `{"code":"x"}`),
				post(RefreshToken(app), `{"refreshToken":"x"}`),
			} {
				if rec.Code != c.want {
					t.Errorf("got %d, want %d: %s", rec.Code, c.want, rec.Body)
				}
				if strings.Contains(rec.Body.String(), testSecret) {
					t.Error("client secret leaked into the response")
				}
			}
		})
	}
}

func TestOAuthInputAndConfig(t *testing.T) {
	withStrava(t, func(http.ResponseWriter, *http.Request) { t.Error("must not call Strava") })
	for _, c := range []struct {
		h    http.HandlerFunc
		body string
		want int
	}{
		{ExchangeToken(app), `{}`, 400},
		{ExchangeToken(app), `{bad`, 400},
		{RefreshToken(app), `{"refreshToken":"  "}`, 400},
		{ExchangeToken(strava.OAuth{ClientID: "42"}), `{"code":"x"}`, 503},
		{RefreshToken(strava.OAuth{}), `{"refreshToken":"x"}`, 503},
	} {
		if rec := post(c.h, c.body); rec.Code != c.want {
			t.Errorf("%s: got %d, want %d", c.body, rec.Code, c.want)
		}
	}
}

func TestFlexIDAcceptsNumbersAndStrings(t *testing.T) {
	for in, want := range map[string]string{
		`{"stravaId":168504644}`:         "168504644",
		`{"stravaId":"168504644"}`:       "168504644",
		`{"stravaId":12345678901234567}`: "12345678901234567",
		`{"stravaId":null}`:              "",
		`{}`:                             "",
	} {
		var b TrackRequest
		if err := json.Unmarshal([]byte(in), &b); err != nil || string(b.StravaID) != want {
			t.Errorf("%s: got %q (%v), want %q", in, b.StravaID, err, want)
		}
	}
	var b TrackRequest
	if json.Unmarshal([]byte(`{"stravaId":{"$ne":""}}`), &b) == nil {
		t.Error("objects must be rejected")
	}
}
