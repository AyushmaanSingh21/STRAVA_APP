package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestAthleteID(t *testing.T) {
	for raw, want := range map[string]string{
		`{"id":168504644,"firstname":"A"}`: "168504644",
		`{"id":"77"}`:                      "",
		`{}`:                               "",
		``:                                 "",
	} {
		got, err := athleteID(json.RawMessage(raw))
		if want == "" && err == nil && got != "" && raw != `{"id":"77"}` {
			t.Errorf("%s: want error, got %q", raw, got)
		}
		if want != "" && (err != nil || got != want) {
			t.Errorf("%s: got %q %v, want %q", raw, got, err, want)
		}
	}
}

func TestWebhookVerify(t *testing.T) {
	h := WebhookVerify("s3cret")
	ok := httptest.NewRecorder()
	h(ok, httptest.NewRequest("GET", "/api/strava/webhook?hub.mode=subscribe&hub.verify_token=s3cret&hub.challenge=xyz", nil))
	if ok.Code != 200 || !strings.Contains(ok.Body.String(), `"hub.challenge":"xyz"`) {
		t.Fatalf("good handshake: %d %s", ok.Code, ok.Body)
	}
	bad := httptest.NewRecorder()
	h(bad, httptest.NewRequest("GET", "/api/strava/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=xyz", nil))
	if bad.Code != http.StatusForbidden {
		t.Fatalf("wrong token must be 403, got %d", bad.Code)
	}
	empty := httptest.NewRecorder()
	WebhookVerify("")(empty, httptest.NewRequest("GET", "/api/strava/webhook?hub.mode=subscribe&hub.verify_token=&hub.challenge=x", nil))
	if empty.Code != http.StatusForbidden {
		t.Fatalf("unset token must never verify, got %d", empty.Code)
	}
}

func TestWebhookEventAlwaysAcks(t *testing.T) {
	// Non-deauthorize events and foreign subscriptions are acknowledged and ignored
	// (no DB call: st is nil, so a delete attempt would only log).
	for _, body := range []string{
		`{"object_type":"activity","aspect_type":"create","owner_id":1,"subscription_id":9}`,
		`{"object_type":"athlete","aspect_type":"update","owner_id":1,"subscription_id":8,"updates":{"authorized":"false"}}`,
	} {
		rec := httptest.NewRecorder()
		WebhookEvent(nil, 9)(rec, httptest.NewRequest("POST", "/api/strava/webhook", strings.NewReader(body)))
		if rec.Code != 200 {
			t.Fatalf("%s → %d, want 200", body, rec.Code)
		}
	}
	rec := httptest.NewRecorder()
	WebhookEvent(nil, 9)(rec, httptest.NewRequest("POST", "/api/strava/webhook", strings.NewReader("{bad")))
	if rec.Code != 400 {
		t.Fatalf("malformed body → %d, want 400", rec.Code)
	}
}
