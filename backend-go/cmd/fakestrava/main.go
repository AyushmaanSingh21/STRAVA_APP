// Command fakestrava is a LOCAL-ONLY stand-in for the Strava REST API (and
// Gemini) so every backend endpoint can be exercised without a paid Strava
// API plan or Gemini quota. Point the backend at it with:
//
//	STRAVA_API_BASE=http://localhost:5055/api/v3
//	GEMINI_API_BASE=http://localhost:5055/gemini   (optional)
//
// Both overrides are ignored by the backend when APP_ENV=production.
//
// Tokens decide who you are (any unknown token = the primary athlete):
//
//	fake-athlete2   second athlete (for join / leaderboard ranking)
//	fake-noruns     athlete whose activities contain no runs
//	fake-bad        Strava 401 (expired/invalid token)
//	fake-forbidden  Strava 403
//	fake-strava-500 Strava 500 (backend must answer 502 on protected routes)
//	fake-noid       200 with no athlete id (backend must answer 401)
//
// OAuth: POST /api/v3/oauth/token with client fake-client / fake-secret.
// Codes: fake-code ok, fake-code-500 Strava down, others rejected. Refresh
// tokens: fake-refresh ok, fake-refresh-500 Strava down, others rejected.
//
// The primary athlete comes from -dump (a real Strava export such as
// backend-go/strava-data-dump.json) when the file exists, else synthetic
// data. Synthetic activities are dated relative to "now" so recency stats
// are non-zero.
//
// Fake Gemini: POST /gemini/{model}:generateContent returns a canned text;
// API key "fail" returns a 429. Inspection: GET /_fake/last-prompt,
// GET /_fake/calls.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

type persona struct {
	Profile    map[string]any
	Stats      map[string]any
	Activities []map[string]any
}

var (
	mu         sync.Mutex
	lastPrompt string
	calls      = map[string]int{}
)

func count(key string) {
	mu.Lock()
	calls[key]++
	mu.Unlock()
}

func main() {
	addr := flag.String("addr", ":5055", "listen address")
	dump := flag.String("dump", "strava-data-dump.json", "Strava export for the primary athlete (optional)")
	flag.Parse()

	primary := loadDump(*dump)
	if primary == nil {
		log.Printf("dump %q not found/unreadable, using synthetic primary athlete", *dump)
		primary = synthetic(900000001, "Fake", "Runner", "Pune", []string{"Run", "Run", "TrailRun", "Run", "VirtualRun", "Run", "Ride", "Run", "Run", "Walk", "Run", "Run"})
	} else {
		log.Printf("primary athlete loaded from %s (id %v, %d activities)", *dump, primary.Profile["id"], len(primary.Activities))
	}
	personas := map[string]*persona{
		"fake-athlete2": synthetic(900000002, "Second", "Tester", "Delhi", []string{"Run", "Run", "Run"}),
		"fake-noruns":   synthetic(900000003, "Cyclist", "Only", "Goa", []string{"Ride", "Walk", "Ride"}),
	}

	who := func(w http.ResponseWriter, r *http.Request) *persona {
		token := strings.TrimSpace(strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer "))
		switch token {
		case "":
			stravaError(w, http.StatusUnauthorized)
			return nil
		case "fake-bad":
			stravaError(w, http.StatusUnauthorized)
			return nil
		case "fake-forbidden":
			stravaError(w, http.StatusForbidden)
			return nil
		case "fake-strava-500":
			w.WriteHeader(http.StatusInternalServerError)
			w.Write([]byte(`{"message":"Internal Server Error"}`))
			return nil
		case "fake-noid":
			writeJSON(w, map[string]any{"firstname": "Ghost"})
			return nil
		}
		if p, ok := personas[token]; ok {
			return p
		}
		return primary
	}

	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/v3/oauth/token", func(w http.ResponseWriter, r *http.Request) {
		count("oauth")
		_ = r.ParseForm()
		reject := func(code int, resource string) {
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.WriteHeader(code)
			json.NewEncoder(w).Encode(map[string]any{"message": "Bad Request", "errors": []any{map[string]any{"resource": resource, "field": "", "code": "invalid"}}})
		}
		if r.PostForm.Get("client_id") != "fake-client" || r.PostForm.Get("client_secret") != "fake-secret" {
			reject(http.StatusUnauthorized, "Application")
			return
		}
		out := map[string]any{"token_type": "Bearer", "access_token": "fake-primary", "refresh_token": "fake-refresh", "expires_at": time.Now().Add(6 * time.Hour).Unix(), "expires_in": 21600}
		switch r.PostForm.Get("grant_type") + " " + r.PostForm.Get("code") + r.PostForm.Get("refresh_token") {
		case "authorization_code fake-code":
			out["athlete"] = primary.Profile
			writeJSON(w, out)
		case "refresh_token fake-refresh":
			writeJSON(w, out)
		case "authorization_code fake-code-500", "refresh_token fake-refresh-500":
			w.WriteHeader(http.StatusServiceUnavailable)
		default:
			reject(http.StatusBadRequest, "AuthorizationCode")
		}
	})
	mux.HandleFunc("GET /api/v3/athlete", func(w http.ResponseWriter, r *http.Request) {
		count("athlete")
		if p := who(w, r); p != nil {
			writeJSON(w, p.Profile)
		}
	})
	mux.HandleFunc("GET /api/v3/athletes/{id}/stats", func(w http.ResponseWriter, r *http.Request) {
		count("stats")
		p := who(w, r)
		if p == nil {
			return
		}
		if idString(p.Profile["id"]) != r.PathValue("id") {
			// Real Strava: you may only read your own stats.
			stravaError(w, http.StatusForbidden)
			return
		}
		writeJSON(w, p.Stats)
	})
	mux.HandleFunc("GET /api/v3/athlete/activities", func(w http.ResponseWriter, r *http.Request) {
		count("activities")
		p := who(w, r)
		if p == nil {
			return
		}
		perPage, _ := strconv.Atoi(r.URL.Query().Get("per_page"))
		if perPage <= 0 {
			perPage = 30 // Strava default
		}
		acts := p.Activities
		if len(acts) > perPage {
			acts = acts[:perPage]
		}
		writeJSON(w, acts)
	})

	mux.HandleFunc("POST /gemini/{rest}", func(w http.ResponseWriter, r *http.Request) {
		count("gemini")
		if !strings.HasSuffix(r.PathValue("rest"), ":generateContent") {
			http.NotFound(w, r)
			return
		}
		var req struct {
			Contents []struct {
				Parts []struct {
					Text string `json:"text"`
				} `json:"parts"`
			} `json:"contents"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		prompt := ""
		if len(req.Contents) > 0 && len(req.Contents[0].Parts) > 0 {
			prompt = req.Contents[0].Parts[0].Text
		}
		mu.Lock()
		lastPrompt = prompt
		mu.Unlock()
		if r.URL.Query().Get("key") == "fail" {
			w.WriteHeader(http.StatusTooManyRequests)
			writeJSON(w, map[string]any{"error": map[string]any{"code": 429, "message": "fake quota exceeded", "status": "RESOURCE_EXHAUSTED"}})
			return
		}
		writeJSON(w, map[string]any{"candidates": []any{map[string]any{
			"content":      map[string]any{"parts": []any{map[string]any{"text": fmt.Sprintf("[fake-gemini] reply to a %d-char prompt 🏃", len(prompt))}}},
			"finishReason": "STOP",
		}}})
	})

	mux.HandleFunc("GET /_fake/last-prompt", func(w http.ResponseWriter, _ *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Write([]byte(lastPrompt))
	})
	mux.HandleFunc("GET /_fake/calls", func(w http.ResponseWriter, _ *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		writeJSON(w, calls)
	})

	log.Printf("fake Strava on %s  (STRAVA_API_BASE=http://localhost%s/api/v3, GEMINI_API_BASE=http://localhost%s/gemini)", *addr, *addr, *addr)
	log.Fatal(http.ListenAndServe(*addr, mux))
}

// idString renders a JSON id (float64 after decoding, int64 when synthetic)
// without scientific notation.
func idString(v any) string {
	switch n := v.(type) {
	case float64:
		return strconv.FormatFloat(n, 'f', 0, 64)
	case int64:
		return strconv.FormatInt(n, 10)
	}
	return fmt.Sprint(v)
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	json.NewEncoder(w).Encode(v)
}

// stravaError mimics Strava's real error body.
func stravaError(w http.ResponseWriter, code int) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(map[string]any{
		"message": "Authorization Error",
		"errors":  []any{map[string]any{"resource": "Athlete", "field": "access_token", "code": "invalid"}},
	})
}

func loadDump(path string) *persona {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	var d struct {
		Profile    map[string]any   `json:"profile"`
		Stats      map[string]any   `json:"stats"`
		Activities []map[string]any `json:"activities"`
	}
	if err := json.Unmarshal(raw, &d); err != nil || d.Profile == nil || d.Profile["id"] == nil {
		return nil
	}
	if d.Stats == nil {
		d.Stats = map[string]any{}
	}
	return &persona{Profile: d.Profile, Stats: d.Stats, Activities: d.Activities}
}

// synthetic builds a persona whose activities are spread over the last ~25
// days (newest first, like Strava), mixing morning and evening starts.
func synthetic(id int64, first, last, city string, types []string) *persona {
	now := time.Now().UTC()
	acts := make([]map[string]any, 0, len(types))
	for i, t := range types {
		dist := 3000.0 + float64((i*3700)%12000) // 3–15 km
		pace := 300.0 + float64((i*23)%90)       // 5:00–6:30 /km in s/km
		hour := 6
		if i%3 == 2 {
			hour = 18
		}
		start := time.Date(now.Year(), now.Month(), now.Day(), hour, 15, 0, 0, time.UTC).AddDate(0, 0, -(1 + i*2))
		acts = append(acts, map[string]any{
			"id":                   id*1000 + int64(i),
			"name":                 fmt.Sprintf("%s activity %d", t, i+1),
			"type":                 t,
			"sport_type":           t,
			"distance":             dist,
			"moving_time":          int(dist / 1000 * pace),
			"elapsed_time":         int(dist/1000*pace) + 60,
			"total_elevation_gain": float64((i * 37) % 160),
			"start_date":           start.Format(time.RFC3339),
			"start_date_local":     start.Format(time.RFC3339),
		})
	}
	return &persona{
		Profile: map[string]any{
			"id": id, "firstname": first, "lastname": last, "city": city, "state": "", "country": "India",
			"profile":        "https://dgalywyr863hv.cloudfront.net/pictures/athletes/fake/large.jpg",
			"profile_medium": "https://dgalywyr863hv.cloudfront.net/pictures/athletes/fake/medium.jpg",
		},
		Stats:      map[string]any{"all_run_totals": map[string]any{"count": len(types)}},
		Activities: acts,
	}
}
