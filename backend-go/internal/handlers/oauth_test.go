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
	rec := post(ExchangeToken(app, nil), `{"code":" abc "}`)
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
				post(ExchangeToken(app, nil), `{"code":"x"}`),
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
		{ExchangeToken(app, nil), `{}`, 400},
		{ExchangeToken(app, nil), `{bad`, 400},
		{RefreshToken(app), `{"refreshToken":"  "}`, 400},
		{ExchangeToken(strava.OAuth{ClientID: "42"}, nil), `{"code":"x"}`, 503},
		{RefreshToken(strava.OAuth{}), `{"refreshToken":"x"}`, 503},
	} {
		if rec := post(c.h, c.body); rec.Code != c.want {
			t.Errorf("%s: got %d, want %d", c.body, rec.Code, c.want)
		}
	}
}

func TestAthleteIDFromStrava(t *testing.T) {
	// Strava ids are JSON numbers; big ones must survive without float rounding.
	got, err := athleteID(json.RawMessage(`{"id":12345678901234567}`))
	if err != nil || got != "12345678901234567" {
		t.Fatalf("got %q %v", got, err)
	}
	if _, err := athleteID(json.RawMessage(`{"id":{"$ne":""}}`)); err == nil {
		t.Error("objects must be rejected")
	}
}
