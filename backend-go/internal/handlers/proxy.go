// proxy.go ports routes/proxy.js: GET /api/proxy/image?url= streams images
// through the backend to bypass Strava CDN CORS, with a 24h browser cache on
// successes.
package handlers

import (
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/httpx"
)

// proxyHostAllowed limits the proxy to the hosts profile photos actually live
// on. Without it the endpoint was an open relay / SSRF hole: any caller could
// make the server fetch internal addresses (e.g. cloud metadata at
// 169.254.169.254). Strava photos are on its CloudFront distributions;
// athletes who signed up via Google/Facebook can have avatars there instead.
func proxyHostAllowed(host string) bool {
	host = strings.ToLower(host)
	switch host {
	case "dgalywyr863hv.cloudfront.net", // athlete profile photos
		"d3nn82uaxijpm6.cloudfront.net", // Strava static assets / default avatars
		"dgtzuqphqg23d.cloudfront.net",  // activity photos
		"graph.facebook.com":
		return true
	}
	for _, suffix := range []string{".strava.com", ".googleusercontent.com", ".fbcdn.net"} {
		if strings.HasSuffix(host, suffix) {
			return true
		}
	}
	return false
}

const maxProxyBytes = 10 << 20 // 10 MB — profile photos are ~100 KB

var proxyClient = &http.Client{
	Timeout: 15 * time.Second,
	// Re-check every redirect hop so an allowed host can't bounce us inward.
	CheckRedirect: func(req *http.Request, via []*http.Request) error {
		if len(via) >= 5 {
			return errors.New("too many redirects")
		}
		if req.URL.Scheme != "https" || !proxyHostAllowed(req.URL.Hostname()) {
			return errors.New("redirect to disallowed host")
		}
		return nil
	},
}

// ProxyImage streams a remote image. Same behavior as proxy.js: missing url →
// 400, malformed url → 400, non-200 upstream → that status with
// {"error":"Failed to fetch image"}, other network trouble → 500.
// Hardened beyond Node: https only (Node's https.get also refused http://)
// and only allowlisted image hosts (400 "Image host not allowed").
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
	if parsed.Scheme != "https" || !proxyHostAllowed(parsed.Hostname()) {
		httpx.Error(w, http.StatusBadRequest, "Image host not allowed")
		return
	}

	resp, err := proxyClient.Get(parsed.String())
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

	// Images only: never let an allowed host's HTML/JS be served from our origin.
	ct := resp.Header.Get("Content-Type")
	if !strings.HasPrefix(strings.ToLower(ct), "image/") || strings.Contains(strings.ToLower(ct), "svg") {
		io.Copy(io.Discard, io.LimitReader(resp.Body, maxProxyBytes))
		httpx.Error(w, http.StatusUnsupportedMediaType, "Not an image")
		return
	}
	w.Header().Set("Content-Type", ct)
	w.Header().Set("Cache-Control", "public, max-age=86400")
	w.WriteHeader(http.StatusOK)
	io.Copy(w, io.LimitReader(resp.Body, maxProxyBytes))
}
