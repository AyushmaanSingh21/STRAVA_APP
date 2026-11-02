// proxy.go ports routes/proxy.js: GET /api/proxy/image?url= streams images
// through the backend to bypass Strava CDN CORS, with a 24h browser cache on
// successes.
package handlers

import (
	"io"
	"net/http"
	"net/url"
	"time"

	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/httpx"
)

// ProxyImage streams a remote image. Same behavior as proxy.js: missing url →
// 400, malformed url → 400, non-200 upstream → that status with
// {"error":"Failed to fetch image"}, other network trouble → 500.
func ProxyImage(w http.ResponseWriter, r *http.Request) {
	rawURL := r.URL.Query().Get("url")
	if rawURL == "" {
		httpx.Error(w, http.StatusBadRequest, "Missing image URL")
		return
	}
	parsed, err := url.Parse(rawURL)
	if err != nil || parsed.Scheme == "" || parsed.Host == "" {
		httpx.Error(w, http.StatusBadRequest, "Invalid URL")
		return
	}

	client := &http.Client{Timeout: 15 * time.Second}
	resp, err := client.Get(rawURL)
	if err != nil {
		logger.Error("Image proxy error", "err", err)
		httpx.Error(w, http.StatusInternalServerError, "Failed to proxy image")
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		// Match proxy.js: pass the upstream status through with the same body.
		httpx.Error(w, resp.StatusCode, "Failed to fetch image")
		io.Copy(io.Discard, resp.Body)
		return
	}

	w.Header().Set("Content-Type", resp.Header.Get("Content-Type"))
	w.Header().Set("Cache-Control", "public, max-age=86400")
	w.WriteHeader(http.StatusOK)
	io.Copy(w, resp.Body)
}
