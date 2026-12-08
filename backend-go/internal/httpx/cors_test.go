package httpx

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCORSVaryAlwaysSet(t *testing.T) {
	h := CORS([]string{"https://www.runwrapped.me"}, http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {}))
	for _, origin := range []string{"", "https://www.runwrapped.me", "https://evil.example"} {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "/api/proxy/image", nil)
		if origin != "" {
			req.Header.Set("Origin", origin)
		}
		h.ServeHTTP(rec, req)
		if rec.Header().Get("Vary") != "Origin" {
			t.Errorf("origin %q: Vary = %q, want Origin (else caches mix CORS and non-CORS copies)", origin, rec.Header().Get("Vary"))
		}
		allow := rec.Header().Get("Access-Control-Allow-Origin")
		if want := map[string]string{"https://www.runwrapped.me": "https://www.runwrapped.me"}[origin]; allow != want {
			t.Errorf("origin %q: allow-origin = %q, want %q", origin, allow, want)
		}
	}
}
