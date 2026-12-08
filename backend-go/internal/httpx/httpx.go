// Package httpx holds the cross-cutting HTTP plumbing ported from server.js:
// CORS, request logging, panic recovery, the 1 MB body cap, and JSON
// encode/decode helpers that keep response shapes identical to Express.
package httpx

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

// JSON writes v with an explicit application/json header, one line — matching
// Express res.json() single-line output shape.
func JSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	enc.Encode(v)
}

// Error writes {"error": "msg"} — the universal error shape every endpoint
// in the Node backend used. finish=false skips WriteHeader for callers that
// are mid-stream (proxy), so it's never used there.
func Error(w http.ResponseWriter, status int, msg string) {
	JSON(w, status, map[string]string{"error": msg})
}

// DecodeBody reads a 1 MB-capped JSON body into dst (permissive like
// express.json — unknown fields ignored, malformed body → 400).
func DecodeBody(w http.ResponseWriter, r *http.Request, dst any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	dec := json.NewDecoder(r.Body)
	if err := dec.Decode(dst); err != nil {
		Error(w, http.StatusBadRequest, "invalid JSON body")
		return false
	}
	return true
}

// CORS ported from `app.use(cors())`. If ALLOWED_ORIGINS is empty it behaves
// like the old wide-open cors() (echo *); otherwise it only echoes origins on
// the allowlist and refuses the rest.
func CORS(allowed []string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		// The answer depends on Origin even when there is none (no CORS headers
		// then), so caches must key on it. Without this a browser reused a
		// cached no-Origin image (sent without CORS headers) for a crossOrigin
		// <img>, and the profile photo on the card failed to load.
		if len(allowed) > 0 {
			w.Header().Set("Vary", "Origin")
		}
		if origin != "" {
			if len(allowed) == 0 {
				w.Header().Set("Access-Control-Allow-Origin", "*")
			} else if containsOrigin(allowed, origin) {
				w.Header().Set("Access-Control-Allow-Origin", origin)
			}
			w.Header().Set("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type,Authorization")
			w.Header().Set("Access-Control-Max-Age", "86400")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func containsOrigin(allowed []string, origin string) bool {
	for _, a := range allowed {
		if a == "*" || strings.EqualFold(a, origin) {
			return true
		}
	}
	return false
}

// Recover turns handler panics into 500s instead of dropped connections
// (Express's default error handler did the same via its error middleware).
func Recover(logger *slog.Logger, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if rec := recover(); rec != nil {
				logger.Error("panic recovered", "err", fmt.Sprint(rec), "path", r.URL.Path)
				Error(w, http.StatusInternalServerError, "internal server error")
			}
		}()
		next.ServeHTTP(w, r)
	})
}

// RequestLogger mirrors the ad-hoc console.log lines ([ROAST], [CIRCLES] …)
// as structured slog entries: method, path, status, duration.
func RequestLogger(logger *slog.Logger, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		sw := &statusWriter{ResponseWriter: w, code: http.StatusOK}
		next.ServeHTTP(sw, r)
		logger.Info("http", "method", r.Method, "path", r.URL.Path, "status", sw.code, "ms", time.Since(start).Milliseconds())
	})
}

type statusWriter struct {
	http.ResponseWriter
	code      int
	wroteHead bool
}

func (s *statusWriter) WriteHeader(code int) {
	if !s.wroteHead {
		s.code = code
		s.wroteHead = true
	}
	s.ResponseWriter.WriteHeader(code)
}

// SecurityHeaders: this is a JSON API, so nothing it serves should be
// sniffed, framed or leak a referrer.
func SecurityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		next.ServeHTTP(w, r)
	})
}

// clientIP: behind Render's proxy the caller is the first X-Forwarded-For hop.
// A client can forge that header, which only lets it dodge its own limit;
// it can't use it to throttle anyone else.
func clientIP(r *http.Request) string {
	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		if i := strings.IndexByte(xff, ','); i >= 0 {
			xff = xff[:i]
		}
		if ip := strings.TrimSpace(xff); ip != "" {
			return ip
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// Per-IP limits per minute. Login routes forward to Strava, so they are
// tight; everything else is generous (a whole office on one IP stays fine).
const (
	authPerMinute  = 20
	otherPerMinute = 240
	maxTrackedIPs  = 50000
)

type window struct {
	start time.Time
	auth  int
	other int
}

// RateLimit is a fixed one-minute window per IP, in memory (one instance).
// /health is exempt so Render's health checks never trip it.
func RateLimit(next http.Handler) http.Handler {
	var mu sync.Mutex
	seen := map[string]*window{}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/health" || r.Method == http.MethodOptions {
			next.ServeHTTP(w, r)
			return
		}
		ip, now := clientIP(r), time.Now()
		isAuth := strings.HasPrefix(r.URL.Path, "/api/auth/")

		mu.Lock()
		if len(seen) > maxTrackedIPs {
			for k, v := range seen {
				if now.Sub(v.start) > time.Minute {
					delete(seen, k)
				}
			}
		}
		win := seen[ip]
		if win == nil || now.Sub(win.start) > time.Minute {
			win = &window{start: now}
			seen[ip] = win
		}
		over := false
		if isAuth {
			win.auth++
			over = win.auth > authPerMinute
		} else {
			win.other++
			over = win.other > otherPerMinute
		}
		retry := int(time.Minute.Seconds() - now.Sub(win.start).Seconds())
		mu.Unlock()

		if over {
			w.Header().Set("Retry-After", strconv.Itoa(max(retry, 1)))
			Error(w, http.StatusTooManyRequests, "Too many requests, slow down a little")
			return
		}
		next.ServeHTTP(w, r)
	})
}
