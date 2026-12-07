// Command apismoke drives every backend endpoint over real HTTP and reports
// PASS/FAIL per check.
//
//	-mode fake    full suite; backend must run with STRAVA_API_BASE pointing at
//	              cmd/fakestrava. Writes data: throwaway database only.
//	-mode public  read-only checks, safe against staging/prod.
//
// Exit code 1 if any check fails.
package main

import (
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
)

var (
	base     = flag.String("base", "http://localhost:5099", "backend base URL")
	mode     = flag.String("mode", "fake", "fake | public")
	origin   = flag.String("origin", "http://localhost:5173", "an origin that IS on ALLOWED_ORIGINS")
	strict   = flag.Bool("strict-cors", true, "expect ALLOWED_ORIGINS to be set (foreign origins get no ACAO)")
	wantDump = flag.String("dump", "dev", "expected /api/dev/dump behavior: dev (200) | prod (404) | skip")
	verbose  = flag.Bool("v", false, "print response bodies of failures in full")
)

var client = &http.Client{Timeout: 90 * time.Second}

type resp struct {
	Status int
	Header http.Header
	Raw    []byte
	JSON   map[string]any
}

func (r resp) str(k string) string {
	v, _ := r.JSON[k].(string)
	return v
}

func call(method, path, token string, body any, hdr ...string) resp {
	var rdr io.Reader
	switch b := body.(type) {
	case nil:
	case string:
		rdr = strings.NewReader(b)
	case []byte:
		rdr = bytes.NewReader(b)
	default:
		j, _ := json.Marshal(b)
		rdr = bytes.NewReader(j)
	}
	req, err := http.NewRequest(method, *base+path, rdr)
	if err != nil {
		return resp{Status: -1, Raw: []byte(err.Error())}
	}
	if rdr != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	for i := 0; i+1 < len(hdr); i += 2 {
		req.Header.Set(hdr[i], hdr[i+1])
	}
	res, err := client.Do(req)
	if err != nil {
		return resp{Status: -1, Raw: []byte(err.Error())}
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	out := resp{Status: res.StatusCode, Header: res.Header, Raw: raw}
	_ = json.Unmarshal(raw, &out.JSON)
	return out
}

// ---- tiny check framework ----

var (
	section        string
	passed, failed int
	failures       []string
)

func group(name string) {
	section = name
	fmt.Printf("\n== %s\n", name)
}

// check runs fn; fn returns "" on success or a reason.
func check(name string, fn func() string) {
	reason := func() (r string) {
		defer func() {
			if p := recover(); p != nil {
				r = fmt.Sprintf("panic: %v", p)
			}
		}()
		return fn()
	}()
	if reason == "" {
		passed++
		fmt.Printf("  PASS  %s\n", name)
		return
	}
	failed++
	failures = append(failures, fmt.Sprintf("[%s] %s: %s", section, name, reason))
	fmt.Printf("  FAIL  %s\n        → %s\n", name, reason)
}

func short(b []byte) string {
	s := string(bytes.TrimSpace(b))
	if !*verbose && len(s) > 300 {
		s = s[:300] + "…"
	}
	return s
}

// expect checks status and (optionally) the exact error message.
func expect(r resp, status int, errMsg string) string {
	if r.Status != status {
		return fmt.Sprintf("status %d, want %d; body %s", r.Status, status, short(r.Raw))
	}
	if errMsg != "" && r.str("error") != errMsg {
		return fmt.Sprintf("error %q, want %q", r.str("error"), errMsg)
	}
	return ""
}

func num(v any) (float64, bool) {
	f, ok := v.(float64)
	return f, ok
}

func all(reasons ...string) string {
	for _, r := range reasons {
		if r != "" {
			return r
		}
	}
	return ""
}

func cond(ok bool, format string, a ...any) string {
	if ok {
		return ""
	}
	return fmt.Sprintf(format, a...)
}

// ---- main ----

func main() {
	flag.Parse()
	fmt.Printf("apismoke  mode=%s  base=%s\n", *mode, *base)
	if r := call("GET", "/health", "", nil); r.Status != 200 {
		fmt.Printf("backend not reachable at %s (%d %s)\n", *base, r.Status, short(r.Raw))
		os.Exit(2)
	}

	runID := fmt.Sprintf("%d", time.Now().UnixNano()%1e9)

	switch *mode {
	case "public":
		infraChecks()
		usersChecks(false, runID)
		proxyChecks()
	case "fake":
		infraChecks()
		usersChecks(true, runID)
		proxyChecks()
		oauthChecks()
	default:
		fmt.Println("unknown -mode")
		os.Exit(2)
	}

	fmt.Printf("\n%d passed, %d failed\n", passed, failed)
	if failed > 0 {
		fmt.Println("\nFailures:")
		for _, f := range failures {
			fmt.Println("  - " + f)
		}
		os.Exit(1)
	}
}

// ---------------------------------------------------------------- infra

func infraChecks() {
	group("Infra: health, CORS, routing, body parsing")
	check("GET /health → 200 {ok:true}", func() string {
		r := call("GET", "/health", "", nil)
		return all(expect(r, 200, ""), cond(r.JSON["ok"] == true, "body %s", short(r.Raw)))
	})
	check("CORS preflight (allowed origin) → 204 + ACAO + Authorization allowed", func() string {
		r := call("OPTIONS", "/api/auth/strava/exchange", "", nil, "Origin", *origin, "Access-Control-Request-Method", "POST", "Access-Control-Request-Headers", "authorization,content-type")
		acao := r.Header.Get("Access-Control-Allow-Origin")
		return all(
			cond(r.Status == 204, "status %d, want 204", r.Status),
			cond(acao == *origin || acao == "*", "ACAO %q, want %q", acao, *origin),
			cond(strings.Contains(strings.ToLower(r.Header.Get("Access-Control-Allow-Headers")), "authorization"), "Authorization header not allowed"),
			cond(strings.Contains(r.Header.Get("Access-Control-Allow-Methods"), "PATCH"), "PATCH not allowed"),
		)
	})
	check("CORS simple GET (allowed origin) echoes ACAO", func() string {
		r := call("GET", "/api/users/count", "", nil, "Origin", *origin)
		acao := r.Header.Get("Access-Control-Allow-Origin")
		return cond(acao == *origin || acao == "*", "ACAO %q", acao)
	})
	if *strict {
		check("CORS foreign origin → no ACAO", func() string {
			r := call("GET", "/api/users/count", "", nil, "Origin", "https://evil.example")
			return cond(r.Header.Get("Access-Control-Allow-Origin") == "", "ACAO %q leaked to foreign origin", r.Header.Get("Access-Control-Allow-Origin"))
		})
	}
	check("unknown route → 404", func() string {
		return expect(call("GET", "/nope-"+fmt.Sprint(time.Now().Unix()), "", nil), 404, "")
	})
	check("wrong method on known route (GET /api/users/track) → 405", func() string {
		return expect(call("GET", "/api/users/track", "", nil), 405, "")
	})
	check("malformed JSON → 400 invalid JSON body", func() string {
		return expect(call("POST", "/api/users/track", "", "{not json"), 400, "invalid JSON body")
	})
	check("body > 1MB → 400 (cap enforced)", func() string {
		big := `{"stravaId":"x","firstname":"` + strings.Repeat("a", (1<<20)+10) + `"}`
		return expect(call("POST", "/api/users/track", "", big), 400, "invalid JSON body")
	})
	for _, p := range []struct{ m, path string }{
		{"POST", "/api/roast/generate"}, {"POST", "/api/roast/chat"}, {"POST", "/stats/sync"},
		{"POST", "/circles"}, {"GET", "/circles/mine"}, {"GET", "/circles/RUN-0000/leaderboard"},
	} {
		check("removed: "+p.m+" "+p.path+" → 404", func() string { return expect(call(p.m, p.path, "", nil), 404, "") })
	}
	switch *wantDump {
	case "dev":
		check("GET /api/dev/dump → 200 Strava-shaped JSON (dev mode)", func() string {
			r := call("GET", "/api/dev/dump", "", nil)
			_, hasProfile := r.JSON["profile"]
			_, hasActs := r.JSON["activities"]
			return all(expect(r, 200, ""), cond(hasProfile && hasActs, "missing profile/activities keys"))
		})
	case "prod":
		check("GET /api/dev/dump → 404 (disabled in production)", func() string {
			return expect(call("GET", "/api/dev/dump", "", nil), 404, "")
		})
	}
}

// ---------------------------------------------------------------- users

func usersChecks(writes bool, runID string) {
	group("Users: /api/users/track, /api/users/count")
	check("track {} → 400 Missing stravaId", func() string {
		return expect(call("POST", "/api/users/track", "", map[string]any{}), 400, "Missing stravaId")
	})
	var before float64
	check("count → 200 {count:number}", func() string {
		r := call("GET", "/api/users/count", "", nil)
		n, ok := num(r.JSON["count"])
		before = n
		return all(expect(r, 200, ""), cond(ok, "count not a number: %s", short(r.Raw)))
	})
	if !writes {
		return
	}
	id := "smoke-user-" + runID
	check("track new user → 200 {success:true}, count +1", func() string {
		r := call("POST", "/api/users/track", "", map[string]any{"stravaId": id, "firstname": "Smoke"})
		c := call("GET", "/api/users/count", "", nil)
		n, _ := num(c.JSON["count"])
		return all(expect(r, 200, ""), cond(r.JSON["success"] == true, "no success"), cond(n == before+1, "count %v, want %v", n, before+1))
	})
	check("track with a NUMERIC stravaId (what the frontend sends) → 200", func() string {
		return expect(call("POST", "/api/users/track", "", map[string]any{"stravaId": 900000001, "firstname": "Num"}), 200, "")
	})
	before = func() float64 { n, _ := num(call("GET", "/api/users/count", "", nil).JSON["count"]); return n - 1 }()
	check("re-track same user, new name → 200, count unchanged (upsert, no dup)", func() string {
		r := call("POST", "/api/users/track", "", map[string]any{"stravaId": id, "firstname": "Renamed", "lastname": "X", "profile": "https://example.com/p.jpg"})
		c := call("GET", "/api/users/count", "", nil)
		n, _ := num(c.JSON["count"])
		return all(expect(r, 200, ""), cond(n == before+1, "count %v, want %v", n, before+1))
	})
}

// ---------------------------------------------------------------- proxy

func proxyChecks() {
	group("Image proxy: /api/proxy/image")
	check("no url → 400 Missing image URL", func() string {
		return expect(call("GET", "/api/proxy/image", "", nil), 400, "Missing image URL")
	})
	check("garbage url → 400 Invalid URL", func() string {
		return expect(call("GET", "/api/proxy/image?url=not-a-url", "", nil), 400, "Invalid URL")
	})
	check("internal host (SSRF) → 400, never fetched", func() string {
		r := call("GET", "/api/proxy/image?url="+qs("http://169.254.169.254/latest/meta-data/"), "", nil)
		return cond(r.Status == 400, "status %d, want 400 (proxy must refuse non-Strava hosts); body %s", r.Status, short(r.Raw))
	})
	check("non-allowlisted public host → 400", func() string {
		r := call("GET", "/api/proxy/image?url="+qs("https://example.com/a.png"), "", nil)
		return expect(r, 400, "Image host not allowed")
	})
	check("non-https Strava URL → 400", func() string {
		r := call("GET", "/api/proxy/image?url="+qs("http://dgalywyr863hv.cloudfront.net/pictures/x.jpg"), "", nil)
		return cond(r.Status == 400, "status %d, want 400", r.Status)
	})
	check("Strava CDN missing image → upstream status passed through + error JSON", func() string {
		r := call("GET", "/api/proxy/image?url="+qs("https://dgalywyr863hv.cloudfront.net/pictures/athletes/0/0/0/does-not-exist.jpg"), "", nil)
		if r.Status == 500 {
			return "500 — network to Strava CDN unavailable? " + short(r.Raw)
		}
		return all(cond(r.Status >= 400 && r.Status < 500, "status %d, want upstream 4xx", r.Status), cond(r.str("error") == "Failed to fetch image", "error %q", r.str("error")))
	})
	check("real Strava CDN image → 200 image/* + 24h cache", func() string {
		// Strava's default athlete avatar: a stable, public CDN object.
		img := "https://d3nn82uaxijpm6.cloudfront.net/assets/avatar/athlete/large.png"
		if v := os.Getenv("SMOKE_IMAGE_URL"); v != "" {
			img = v
		}
		r := call("GET", "/api/proxy/image?url="+qs(img), "", nil)
		if r.Status == 500 {
			return "500 — network to Strava CDN unavailable? " + short(r.Raw)
		}
		return all(expect(r, 200, ""),
			cond(strings.HasPrefix(r.Header.Get("Content-Type"), "image/"), "content-type %q", r.Header.Get("Content-Type")),
			cond(r.Header.Get("Cache-Control") == "public, max-age=86400", "cache-control %q", r.Header.Get("Cache-Control")),
			cond(len(r.Raw) > 0, "empty body"))
	})
}

func qs(s string) string {
	return strings.ReplaceAll(strings.ReplaceAll(strings.ReplaceAll(s, ":", "%3A"), "/", "%2F"), "?", "%3F")
}

func oauthChecks() {
	group("Strava login: /api/auth/strava/exchange, /refresh")
	ex, re := "/api/auth/strava/exchange", "/api/auth/strava/refresh"
	check("exchange good code → 200 tokens + athlete, no-store", func() string {
		r := call("POST", ex, "", map[string]any{"code": "fake-code"})
		ath, _ := r.JSON["athlete"].(map[string]any)
		_, idIsNumber := num(ath["id"])
		exp, _ := num(r.JSON["expires_at"])
		return all(expect(r, 200, ""),
			cond(r.str("access_token") != "" && r.str("refresh_token") != "", "missing tokens"),
			cond(exp > float64(time.Now().Unix()), "expires_at %v", exp),
			cond(idIsNumber, "athlete.id missing"),
			cond(r.Header.Get("Cache-Control") == "no-store", "tokens must not be cached"),
			cond(!strings.Contains(string(r.Raw), "fake-secret"), "CLIENT SECRET LEAKED"))
	})
	check("refresh good token → 200", func() string {
		r := call("POST", re, "", map[string]any{"refreshToken": "fake-refresh"})
		return all(expect(r, 200, ""), cond(r.str("access_token") != "", "no access_token"))
	})
	check("exchange bad code → 401", func() string {
		return expect(call("POST", ex, "", map[string]any{"code": "nope"}), 401, "Strava rejected this login")
	})
	check("refresh revoked token → 401", func() string {
		return expect(call("POST", re, "", map[string]any{"refreshToken": "nope"}), 401, "Strava rejected this login")
	})
	check("exchange while Strava is down → 502", func() string {
		return expect(call("POST", ex, "", map[string]any{"code": "fake-code-500"}), 502, "Could not reach Strava login")
	})
	check("refresh while Strava is down → 502 (not 401: keeps the session)", func() string {
		return expect(call("POST", re, "", map[string]any{"refreshToken": "fake-refresh-500"}), 502, "Could not reach Strava login")
	})
	check("exchange {} → 400", func() string { return expect(call("POST", ex, "", map[string]any{}), 400, "Missing code") })
	check("refresh {} → 400", func() string { return expect(call("POST", re, "", map[string]any{}), 400, "Missing refreshToken") })
}
