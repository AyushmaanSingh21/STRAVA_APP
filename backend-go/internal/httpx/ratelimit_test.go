package httpx

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestRateLimit(t *testing.T) {
	h := RateLimit(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(200) }))
	hit := func(path, ip string) int {
		r := httptest.NewRequest("POST", path, nil)
		r.Header.Set("X-Forwarded-For", ip+", 10.0.0.1")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Code
	}
	for i := 0; i < authPerMinute; i++ {
		if c := hit("/api/auth/strava/exchange", "1.1.1.1"); c != 200 {
			t.Fatalf("request %d blocked early: %d", i+1, c)
		}
	}
	if c := hit("/api/auth/strava/exchange", "1.1.1.1"); c != http.StatusTooManyRequests {
		t.Fatalf("over the auth limit: got %d, want 429", c)
	}
	if c := hit("/api/auth/strava/exchange", "2.2.2.2"); c != 200 {
		t.Fatalf("another IP must not be affected: %d", c)
	}
	if c := hit("/api/users/count", "1.1.1.1"); c != 200 {
		t.Fatalf("other routes have their own budget: %d", c)
	}
	for i := 0; i < 5*authPerMinute; i++ {
		r := httptest.NewRequest("GET", "/health", nil)
		r.Header.Set("X-Forwarded-For", "1.1.1.1")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != 200 {
			t.Fatalf("/health must be exempt")
		}
	}
}
