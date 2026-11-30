// Command apismoke drives every backend endpoint over real HTTP and reports
// PASS/FAIL per check. It encodes docs/TESTING-GUIDE.md plus the edge cases
// around it (caps, normalisation, privacy, ranking, error shapes).
//
//	-mode fake    full suite; backend must run with STRAVA_API_BASE pointing
//	              at cmd/fakestrava (and ideally GEMINI_API_BASE too). Writes
//	              data → run it ONLY against a throwaway database.
//	-mode real    section C of the testing guide with a real Strava token
//	              (env STRAVA_TOKEN). Writes data for that athlete.
//	-mode public  read-only/validation checks only, safe against staging/prod.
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
	"regexp"
	"strings"
	"time"
)

var (
	base     = flag.String("base", "http://localhost:5099", "backend base URL")
	mode     = flag.String("mode", "fake", "fake | real | public")
	fakeURL  = flag.String("fake", "http://localhost:5055", "fakestrava base URL (fake mode: prompt inspection)")
	origin   = flag.String("origin", "http://localhost:5173", "an origin that IS on ALLOWED_ORIGINS")
	strict   = flag.Bool("strict-cors", true, "expect ALLOWED_ORIGINS to be set (foreign origins get no ACAO)")
	wantDump = flag.String("dump", "dev", "expected /api/dev/dump behavior: dev (200) | prod (404) | skip")
	fakeGem  = flag.Bool("fake-gemini", true, "fake mode: backend uses the fake Gemini (assert prompt contents)")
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
		publicValidationChecks()
		authBoundaryNoToken()
	case "fake":
		infraChecks()
		usersChecks(true, runID)
		proxyChecks()
		publicValidationChecks()
		authBoundaryNoToken()
		authBoundaryFake()
		oauthChecks()
		statsChecks("fake-primary", runID)
		circlesChecks(runID)
		roastChecks()
	case "real":
		tok := os.Getenv("STRAVA_TOKEN")
		if tok == "" {
			fmt.Println("set STRAVA_TOKEN to a real Strava access token")
			os.Exit(2)
		}
		realChecks(tok, runID)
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
		r := call("OPTIONS", "/circles", "", nil, "Origin", *origin, "Access-Control-Request-Method", "POST", "Access-Control-Request-Headers", "authorization,content-type")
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
	check("wrong method on known route (GET /stats/sync) → 405", func() string {
		return expect(call("GET", "/stats/sync", "", nil), 405, "")
	})
	check("malformed JSON → 400 invalid JSON body", func() string {
		return expect(call("POST", "/api/users/track", "", "{not json"), 400, "invalid JSON body")
	})
	check("body > 1MB → 400 (cap enforced)", func() string {
		big := `{"stravaId":"x","firstname":"` + strings.Repeat("a", (1<<20)+10) + `"}`
		return expect(call("POST", "/api/users/track", "", big), 400, "invalid JSON body")
	})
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

// ---------------------------------------------------------------- public validation

func publicValidationChecks() {
	group("Public validation (no token needed)")
	check("leaderboard unknown code → 404 Circle not found", func() string {
		return expect(call("GET", "/circles/RUN-0000/leaderboard", "", nil), 404, "Circle not found")
	})
	check("leaderboard unknown code + bad month → 404 (code checked first)", func() string {
		return expect(call("GET", "/circles/RUN-0000/leaderboard?month=2026-13", "", nil), 404, "Circle not found")
	})
	check("roast/generate {} → 400 Access token required", func() string {
		return expect(call("POST", "/api/roast/generate", "", map[string]any{}), 400, "Access token required")
	})
	check("roast/chat {} → 400 Message required", func() string {
		return expect(call("POST", "/api/roast/chat", "", map[string]any{}), 400, "Message required")
	})
}

// ---------------------------------------------------------------- auth

var protected = []struct{ method, path string }{
	{"POST", "/stats/sync"},
	{"POST", "/circles"},
	{"POST", "/circles/RUN-0000/join"},
	{"GET", "/circles/mine"},
	{"PATCH", "/circles/RUN-0000/me"},
}

func authBoundaryNoToken() {
	group("Auth boundary: no / malformed Authorization header")
	for _, p := range protected {
		p := p
		check(p.method+" "+p.path+" without token → 401 Missing Bearer token", func() string {
			return expect(call(p.method, p.path, "", map[string]any{}), 401, "Missing Bearer token")
		})
	}
	check("token without Bearer prefix → 401 Missing Bearer token", func() string {
		return expect(call("GET", "/circles/mine", "", nil, "Authorization", "abc123"), 401, "Missing Bearer token")
	})
	if *mode != "fake" { // the fake Strava accepts unknown tokens by design
		check("gibberish Bearer token (real Strava rejects) → 401", func() string {
			r := call("GET", "/circles/mine", "gibberish123", nil)
			return expect(r, 401, "Invalid or expired Strava token")
		})
	}
}

func authBoundaryFake() {
	group("Auth boundary: Strava failure modes (fake Strava)")
	cases := []struct {
		tok, want string
		status    int
	}{
		{"fake-bad", "Invalid or expired Strava token", 401},
		{"fake-forbidden", "Invalid or expired Strava token", 401},
		{"fake-noid", "Invalid or expired Strava token", 401},
		{"fake-strava-500", "Could not verify token with Strava", 502},
	}
	for _, c := range cases {
		c := c
		for _, p := range protected {
			p := p
			check(fmt.Sprintf("%s %s [%s] → %d", p.method, p.path, c.tok, c.status), func() string {
				return expect(call(p.method, p.path, c.tok, map[string]any{}), c.status, c.want)
			})
		}
	}
	check("valid token is checked against Strava (fake saw /athlete calls)", func() string {
		r, err := client.Get(*fakeURL + "/_fake/calls")
		if err != nil {
			return "fake not reachable: " + err.Error()
		}
		defer r.Body.Close()
		var m map[string]float64
		json.NewDecoder(r.Body).Decode(&m)
		return cond(m["athlete"] > 0, "fake Strava saw no /athlete calls — is STRAVA_API_BASE set on the backend?")
	})
}

// ---------------------------------------------------------------- stats

func athleteID(tok string) string {
	if tok == "fake-athlete2" {
		return "900000002"
	}
	if tok == "fake-noruns" {
		return "900000003"
	}
	r, err := client.Do(func() *http.Request {
		q, _ := http.NewRequest("GET", *fakeURL+"/api/v3/athlete", nil)
		q.Header.Set("Authorization", "Bearer "+tok)
		return q
	}())
	if err != nil {
		return ""
	}
	defer r.Body.Close()
	var a map[string]any
	json.NewDecoder(r.Body).Decode(&a)
	return fmt.Sprintf("%.0f", a["id"])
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

func statsChecks(tok, runID string) {
	group("Stats: POST /stats/sync")
	month := "2001-01"
	ok := map[string]any{"month": month, "distanceKm": 42.5, "runs": 6.5, "timeMin": 260.4, "elevationM": 300, "activeDays": 5, "streak": 2}
	check("missing required numbers → 400", func() string {
		return expect(call("POST", "/stats/sync", tok, map[string]any{"month": month, "runs": 1}), 400, "distanceKm, runs and timeMin are required numbers")
	})
	for _, bad := range []string{"2026-13", "2026-1", "26-01", "2026-00", "abcd-ef"} {
		bad := bad
		check("month "+bad+" → 400 month must be YYYY-MM", func() string {
			return expect(call("POST", "/stats/sync", tok, map[string]any{"month": bad, "distanceKm": 1, "runs": 1, "timeMin": 1}), 400, "month must be YYYY-MM")
		})
	}
	caps := []struct {
		field string
		max   float64
	}{{"distanceKm", 5000}, {"runs", 500}, {"timeMin", 60000}, {"elevationM", 200000}, {"activeDays", 31}, {"streak", 31}}
	for _, c := range caps {
		c := c
		check(fmt.Sprintf("%s = %v (cap) → 200", c.field, c.max), func() string {
			b := map[string]any{"month": "2001-02", "distanceKm": 1, "runs": 1, "timeMin": 1}
			b[c.field] = c.max
			return expect(call("POST", "/stats/sync", tok, b), 200, "")
		})
		check(fmt.Sprintf("%s = %v (cap+0.01) → 400 stat out of range", c.field, c.max), func() string {
			b := map[string]any{"month": "2001-02", "distanceKm": 1, "runs": 1, "timeMin": 1}
			b[c.field] = c.max + 0.01
			return expect(call("POST", "/stats/sync", tok, b), 400, "stat out of range")
		})
		check(fmt.Sprintf("%s = -1 → 400 stat out of range", c.field), func() string {
			b := map[string]any{"month": "2001-02", "distanceKm": 1, "runs": 1, "timeMin": 1}
			b[c.field] = -1
			return expect(call("POST", "/stats/sync", tok, b), 400, "stat out of range")
		})
	}
	var firstID any
	check("valid sync → 200 {success, month, stat}; integers rounded half-up; distance kept exact", func() string {
		r := call("POST", "/stats/sync", tok, ok)
		stat, _ := r.JSON["stat"].(map[string]any)
		if stat == nil {
			return "no stat in " + short(r.Raw)
		}
		firstID = stat["_id"]
		return all(expect(r, 200, ""),
			cond(r.JSON["success"] == true, "no success"),
			cond(r.str("month") == month, "month %q", r.str("month")),
			cond(stat["stravaId"] == athleteID(tok), "stat.stravaId %v, want %v (must come from token, not body)", stat["stravaId"], athleteID(tok)),
			cond(stat["distanceKm"] == 42.5, "distanceKm %v", stat["distanceKm"]),
			cond(stat["runs"] == 7.0, "runs %v, want 7 (6.5 rounds up like Math.round)", stat["runs"]),
			cond(stat["timeMin"] == 260.0, "timeMin %v, want 260", stat["timeMin"]),
			cond(stat["updatedAt"] != nil, "no updatedAt"))
	})
	check("re-sync same month → same document updated (no duplicate row)", func() string {
		b := map[string]any{}
		for k, v := range ok {
			b[k] = v
		}
		b["distanceKm"] = 50.25
		r := call("POST", "/stats/sync", tok, b)
		stat, _ := r.JSON["stat"].(map[string]any)
		if stat == nil {
			return "no stat in " + short(r.Raw)
		}
		return all(expect(r, 200, ""), cond(stat["_id"] == firstID, "_id changed %v → %v (duplicate row)", firstID, stat["_id"]), cond(stat["distanceKm"] == 50.25, "distanceKm %v", stat["distanceKm"]))
	})
	check("stravaId in body is ignored (cannot write for someone else)", func() string {
		r := call("POST", "/stats/sync", tok, map[string]any{"stravaId": "someone-else", "month": month, "distanceKm": 1, "runs": 1, "timeMin": 1})
		stat, _ := r.JSON["stat"].(map[string]any)
		return all(expect(r, 200, ""), cond(stat != nil && stat["stravaId"] == athleteID(tok), "stat written for %v", stat["stravaId"]))
	})
	check("month omitted → current UTC month", func() string {
		now := time.Now().UTC()
		want := fmt.Sprintf("%04d-%02d", now.Year(), int(now.Month()))
		r := call("POST", "/stats/sync", tok, map[string]any{"distanceKm": 1, "runs": 1, "timeMin": 1})
		return all(expect(r, 200, ""), cond(r.str("month") == want, "month %q, want %q", r.str("month"), want))
	})
	check("malformed JSON body (after auth) → 400", func() string {
		return expect(call("POST", "/stats/sync", tok, "{oops"), 400, "invalid JSON body")
	})
}

// ---------------------------------------------------------------- circles

var codeRe = regexp.MustCompile(`^RUN-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$`)

func findCircle(r resp, code string) map[string]any {
	list, _ := r.JSON["circles"].([]any)
	for _, c := range list {
		m, _ := c.(map[string]any)
		if m["code"] == code {
			return m
		}
	}
	return nil
}

func entries(r resp) []map[string]any {
	list, _ := r.JSON["entries"].([]any)
	out := []map[string]any{}
	for _, e := range list {
		if m, ok := e.(map[string]any); ok {
			out = append(out, m)
		}
	}
	return out
}

func circlesChecks(runID string) {
	group("Circles: create / join / mine / leaderboard / patch")
	owner, friend, outsider := "fake-primary", "fake-athlete2", "fake-noruns"
	ownerID, friendID := athleteID(owner), athleteID(friend)
	lbMonth := "2001-03"

	check("create without name → 400", func() string {
		return expect(call("POST", "/circles", owner, map[string]any{}), 400, "name is required (max 60 chars)")
	})
	check("create with whitespace-only name → 400", func() string {
		return expect(call("POST", "/circles", owner, map[string]any{"name": "   "}), 400, "name is required (max 60 chars)")
	})
	check("create with 61-char name → 400", func() string {
		return expect(call("POST", "/circles", owner, map[string]any{"name": strings.Repeat("x", 61)}), 400, "name is required (max 60 chars)")
	})
	var code string
	name := "Smoke Crew " + runID
	check("create → 200 {code RUN-XXXX, name, sharePath}", func() string {
		r := call("POST", "/circles", owner, map[string]any{"name": "  " + name + "  "})
		code = r.str("code")
		return all(expect(r, 200, ""),
			cond(codeRe.MatchString(code), "code %q not RUN-XXXX from the unambiguous alphabet", code),
			cond(r.str("name") == name, "name %q, want trimmed %q", r.str("name"), name),
			cond(r.str("sharePath") == "/circle/"+code, "sharePath %q", r.str("sharePath")))
	})
	if code == "" {
		check("circle code available for remaining checks", func() string { return "create failed; skipping circle flow" })
		return
	}
	check("codes are unique across 5 creates", func() string {
		seen := map[string]bool{code: true}
		for i := 0; i < 5; i++ {
			c := call("POST", "/circles", owner, map[string]any{"name": fmt.Sprintf("dup-%s-%d", runID, i)}).str("code")
			if c == "" || seen[c] {
				return "duplicate/empty code " + c
			}
			seen[c] = true
		}
		return ""
	})
	check("owner auto-joined: /mine lists circle, members 1, sharing true", func() string {
		c := findCircle(call("GET", "/circles/mine", owner, nil), code)
		return all(cond(c != nil, "circle not in owner's /mine"), cond(c != nil && c["members"] == 1.0, "members %v", c["members"]), cond(c != nil && c["sharing"] == true, "sharing %v", c["sharing"]))
	})
	check("join unknown code → 404 Circle not found", func() string {
		return expect(call("POST", "/circles/RUN-0000/join", friend, "{}"), 404, "Circle not found")
	})
	check("friend joins with lowercase + padded code → 200, code normalised, sharing true", func() string {
		r := call("POST", "/circles/"+strings.ToLower(code)+"%20/join", friend, "{}")
		return all(expect(r, 200, ""), cond(r.str("code") == code, "code %q", r.str("code")), cond(r.str("name") == name, "name %q", r.str("name")), cond(r.JSON["sharing"] == true, "sharing %v", r.JSON["sharing"]))
	})
	check("re-join is idempotent (members stays 2)", func() string {
		call("POST", "/circles/"+code+"/join", friend, "{}")
		c := findCircle(call("GET", "/circles/mine", owner, nil), code)
		return cond(c != nil && c["members"] == 2.0, "members %v, want 2", c["members"])
	})
	check("friend's /mine lists the circle", func() string {
		return cond(findCircle(call("GET", "/circles/mine", friend, nil), code) != nil, "missing")
	})
	check("outsider's /mine → 200 with empty array (not null)", func() string {
		r := call("GET", "/circles/mine", outsider, nil)
		list, isArr := r.JSON["circles"].([]any)
		return all(expect(r, 200, ""), cond(isArr, "circles is not an array: %s", short(r.Raw)), cond(findCircle(r, code) == nil && list != nil, "outsider sees circle"))
	})

	// Seed this month's stats for both, then rank.
	call("POST", "/stats/sync", owner, map[string]any{"month": lbMonth, "distanceKm": 50, "runs": 9, "timeMin": 300, "activeDays": 4, "streak": 3})
	call("POST", "/stats/sync", friend, map[string]any{"month": lbMonth, "distanceKm": 80.5, "runs": 4, "timeMin": 420, "activeDays": 10, "streak": 1})

	lb := func(q string) resp { return call("GET", "/circles/"+code+"/leaderboard"+q, "", nil) }
	check("leaderboard (no token needed) default metric = distance, ranked desc", func() string {
		r := lb("?month=" + lbMonth)
		e := entries(r)
		if len(e) != 2 {
			return fmt.Sprintf("%d entries, want 2: %s", len(e), short(r.Raw))
		}
		circle, _ := r.JSON["circle"].(map[string]any)
		return all(expect(r, 200, ""),
			cond(r.str("metric") == "distance" && r.str("month") == lbMonth, "metric %q month %q", r.str("metric"), r.str("month")),
			cond(circle["code"] == code && circle["name"] == name, "circle %v", circle),
			cond(e[0]["stravaId"] == friendID && e[0]["value"] == 80.5 && e[0]["rank"] == 1.0, "rank1 %v", e[0]),
			cond(e[1]["stravaId"] == ownerID && e[1]["value"] == 50.0 && e[1]["rank"] == 2.0, "rank2 %v", e[1]),
			cond(e[0]["hasData"] == true && e[0]["updatedAt"] != nil, "hasData/updatedAt %v", e[0]),
			cond(e[0]["firstname"] == "Second", "firstname %v", e[0]["firstname"]))
	})
	for _, m := range []struct{ metric, first string }{{"runs", ownerID}, {"time", friendID}, {"days", friendID}, {"streak", ownerID}} {
		m := m
		check("metric="+m.metric+" re-ranks", func() string {
			r := lb("?month=" + lbMonth + "&metric=" + m.metric)
			e := entries(r)
			return all(expect(r, 200, ""), cond(r.str("metric") == m.metric, "metric %q", r.str("metric")), cond(len(e) == 2 && e[0]["stravaId"] == m.first, "first %v, want %s", e, m.first))
		})
	}
	check("unknown metric falls back to distance", func() string {
		r := lb("?month=" + lbMonth + "&metric=bogus")
		return all(expect(r, 200, ""), cond(r.str("metric") == "distance", "metric %q", r.str("metric")))
	})
	check("month with no data → members listed, hasData false, value 0", func() string {
		e := entries(lb("?month=2001-12"))
		return cond(len(e) == 2 && e[0]["hasData"] == false && e[0]["value"] == 0.0 && e[0]["updatedAt"] == nil, "entries %v", e)
	})
	check("bad month on real circle → 400", func() string {
		return expect(lb("?month=2001-13"), 400, "month must be YYYY-MM")
	})
	check("lowercase code works for leaderboard", func() string {
		return expect(call("GET", "/circles/"+strings.ToLower(code)+"/leaderboard", "", nil), 200, "")
	})

	me := func(tok string, body any) resp { return call("PATCH", "/circles/"+code+"/me", tok, body) }
	check("PATCH sharing non-boolean → 400", func() string {
		return expect(me(friend, map[string]any{"sharing": "no"}), 400, "")
	})
	check("PATCH empty body → 400 sharing must be boolean", func() string {
		return expect(me(friend, map[string]any{}), 400, "sharing must be boolean or use { leave: true }")
	})
	check("PATCH by non-member → 404 Not a member of this circle", func() string {
		return expect(me(outsider, map[string]any{"sharing": false}), 404, "Not a member of this circle")
	})
	check("friend sharing:false → 200; hidden from board; owner's /mine members 1", func() string {
		r := me(friend, map[string]any{"sharing": false})
		e := entries(lb("?month=" + lbMonth))
		c := findCircle(call("GET", "/circles/mine", owner, nil), code)
		fm := findCircle(call("GET", "/circles/mine", friend, nil), code)
		return all(expect(r, 200, ""), cond(r.JSON["sharing"] == false, "sharing %v", r.JSON["sharing"]),
			cond(len(e) == 1 && e[0]["stravaId"] == ownerID, "board %v", e),
			cond(c != nil && c["members"] == 1.0, "members %v", c["members"]),
			cond(fm != nil && fm["sharing"] == false, "friend's own /mine sharing %v", fm))
	})
	check("re-join does NOT silently re-enable sharing", func() string {
		r := call("POST", "/circles/"+code+"/join", friend, "{}")
		return all(expect(r, 200, ""), cond(r.JSON["sharing"] == false, "sharing %v, want false (privacy choice must survive re-join)", r.JSON["sharing"]))
	})
	check("friend sharing:true → back on the board", func() string {
		r := me(friend, map[string]any{"sharing": true})
		return all(expect(r, 200, ""), cond(len(entries(lb("?month="+lbMonth))) == 2, "not back on board"))
	})
	check("friend leave → 200 {left:true}; gone from /mine and board", func() string {
		r := me(friend, map[string]any{"leave": true})
		return all(expect(r, 200, ""), cond(r.JSON["left"] == true && r.str("code") == code, "body %s", short(r.Raw)),
			cond(findCircle(call("GET", "/circles/mine", friend, nil), code) == nil, "still in friend's /mine"),
			cond(len(entries(lb("?month="+lbMonth))) == 1, "still on board"))
	})
	check("friend can re-join after leaving (sharing back to default true)", func() string {
		r := call("POST", "/circles/"+code+"/join", friend, "{}")
		return all(expect(r, 200, ""), cond(r.JSON["sharing"] == true, "sharing %v", r.JSON["sharing"]))
	})
}

// ---------------------------------------------------------------- roast

var roastStatKeys = []string{"totalActivities", "totalDistance", "totalTime", "avgDistance", "avgPace", "fastestPace", "slowestPace", "paceVariance", "longestRun", "shortestRun", "shortRuns", "mediumRuns", "longRuns", "lastWeekRuns", "lastMonthRuns", "morningRuns", "eveningRuns", "totalElevation", "avgElevation", "flatRuns", "consistencyScore", "insights"}

func lastPrompt() string {
	r, err := client.Get(*fakeURL + "/_fake/last-prompt")
	if err != nil {
		return ""
	}
	defer r.Body.Close()
	b, _ := io.ReadAll(r.Body)
	return string(b)
}

func roastChecks() {
	group("Roast: /api/roast/generate, /api/roast/chat")
	check("generate malformed JSON → 400", func() string {
		return expect(call("POST", "/api/roast/generate", "", "{x"), 400, "invalid JSON body")
	})
	check("generate with token Strava rejects → 500 {error, message}", func() string {
		r := call("POST", "/api/roast/generate", "", map[string]any{"accessToken": "fake-bad"})
		return all(expect(r, 500, "Failed to generate roast"), cond(r.str("message") != "", "no message"))
	})
	var stats map[string]any
	check("generate → 200 {success, roast, stats(all 22 keys), athlete}", func() string {
		r := call("POST", "/api/roast/generate", "", map[string]any{"accessToken": "fake-primary"})
		stats, _ = r.JSON["stats"].(map[string]any)
		ath, _ := r.JSON["athlete"].(map[string]any)
		missing := []string{}
		for _, k := range roastStatKeys {
			if _, ok := stats[k]; !ok {
				missing = append(missing, k)
			}
		}
		_, insightsArr := stats["insights"].([]any)
		return all(expect(r, 200, ""),
			cond(r.JSON["success"] == true && r.str("roast") != "", "no roast: %s", short(r.Raw)),
			cond(len(missing) == 0, "stats missing keys %v (zeros must be emitted like Node)", missing),
			cond(len(stats) == len(roastStatKeys), "stats has %d keys, want %d", len(stats), len(roastStatKeys)),
			cond(insightsArr, "insights not an array"),
			cond(regexp.MustCompile(`^\d+:\d{2}$`).MatchString(fmt.Sprint(stats["avgPace"])), "avgPace %v not m:ss", stats["avgPace"]),
			cond(ath != nil && ath["name"] != nil && ath["photo"] != nil && ath["location"] != nil, "athlete %v", ath))
	})
	if *fakeGem {
		check("roast prompt = system prompt + name + full analysis JSON", func() string {
			p := lastPrompt()
			return all(cond(strings.Contains(p, "USER DATA TO ROAST"), "prompt missing USER DATA block"),
				cond(strings.Contains(p, `"morningRuns"`) && strings.Contains(p, `"consistencyScore"`), "analysis JSON not in prompt"),
				cond(strings.Contains(p, "running commentator"), "system prompt missing"))
		})
	}
	check("generate for athlete with no runs → 200, stats = {totalActivities:0, message}", func() string {
		r := call("POST", "/api/roast/generate", "", map[string]any{"accessToken": "fake-noruns"})
		s, _ := r.JSON["stats"].(map[string]any)
		return all(expect(r, 200, ""), cond(len(s) == 2 && s["totalActivities"] == 0.0 && s["message"] == "No running data found. Go run first!", "stats %v", s))
	})
	check("chat with message + history + userData → 200 {success, response}", func() string {
		r := call("POST", "/api/roast/chat", "", map[string]any{
			"message":             "how can I improve?",
			"conversationHistory": []any{map[string]any{"role": "user", "content": "hi coach"}, map[string]any{"role": "ai", "content": "hello runner"}},
			"userData":            stats,
		})
		return all(expect(r, 200, ""), cond(r.JSON["success"] == true && r.str("response") != "", "body %s", short(r.Raw)))
	})
	if *fakeGem {
		check("chat prompt carries history (user:/ai:), userData and message", func() string {
			p := lastPrompt()
			return all(cond(strings.Contains(p, "user: hi coach") && strings.Contains(p, "ai: hello runner"), "history missing"),
				cond(strings.Contains(p, "USER'S CURRENT MESSAGE: how can I improve?"), "message missing"),
				cond(strings.Contains(p, `"totalActivities"`), "userData missing"))
		})
	}
	check("chat with message only (no history/userData) → 200", func() string {
		return expect(call("POST", "/api/roast/chat", "", map[string]any{"message": "hello"}), 200, "")
	})
}

// ---------------------------------------------------------------- real token

func realChecks(tok, runID string) {
	group("Real Strava token: section C of TESTING-GUIDE")
	now := time.Now().UTC()
	month := fmt.Sprintf("%04d-%02d", now.Year(), int(now.Month()))
	body := map[string]any{"distanceKm": 42.5, "runs": 6, "timeMin": 260, "elevationM": 300, "activeDays": 5, "streak": 2, "month": month}
	var statID any
	check("C1 stats/sync → 200; re-sync → same row", func() string {
		a := call("POST", "/stats/sync", tok, body)
		b := call("POST", "/stats/sync", tok, body)
		sa, _ := a.JSON["stat"].(map[string]any)
		sb, _ := b.JSON["stat"].(map[string]any)
		if sa != nil {
			statID = sa["_id"]
		}
		return all(expect(a, 200, ""), expect(b, 200, ""), cond(sa != nil && sb != nil && sb["_id"] == statID, "duplicate row"))
	})
	var code string
	check("C2 create circle", func() string {
		r := call("POST", "/circles", tok, map[string]any{"name": "Real Smoke " + runID})
		code = r.str("code")
		return all(expect(r, 200, ""), cond(codeRe.MatchString(code), "code %q", code))
	})
	check("C3 join own circle → 200 sharing true", func() string {
		r := call("POST", "/circles/"+code+"/join", tok, "{}")
		return all(expect(r, 200, ""), cond(r.JSON["sharing"] == true, "sharing %v", r.JSON["sharing"]))
	})
	check("C4 /mine lists it, members 1", func() string {
		c := findCircle(call("GET", "/circles/mine", tok, nil), code)
		return cond(c != nil && c["members"] == 1.0, "circle %v", c)
	})
	check("C6 leaderboard shows my synced value", func() string {
		e := entries(call("GET", "/circles/"+code+"/leaderboard?month="+month, "", nil))
		return cond(len(e) == 1 && e[0]["value"] == 42.5 && e[0]["hasData"] == true, "entries %v", e)
	})
	check("C7 sharing:false hides me", func() string {
		r := call("PATCH", "/circles/"+code+"/me", tok, map[string]any{"sharing": false})
		return all(expect(r, 200, ""), cond(len(entries(call("GET", "/circles/"+code+"/leaderboard", "", nil))) == 0, "still visible"))
	})
	check("C8 sharing:true then leave", func() string {
		a := call("PATCH", "/circles/"+code+"/me", tok, map[string]any{"sharing": true})
		b := call("PATCH", "/circles/"+code+"/me", tok, map[string]any{"leave": true})
		return all(expect(a, 200, ""), expect(b, 200, ""), cond(findCircle(call("GET", "/circles/mine", tok, nil), code) == nil, "still listed"))
	})
	var stats any
	check("C9 roast/generate (real Strava + real Gemini)", func() string {
		r := call("POST", "/api/roast/generate", "", map[string]any{"accessToken": tok})
		stats = r.JSON["stats"]
		return all(expect(r, 200, ""), cond(r.str("roast") != "", "no roast: %s", short(r.Raw)))
	})
	check("C10 roast/chat", func() string {
		r := call("POST", "/api/roast/chat", "", map[string]any{"message": "how can I improve?", "conversationHistory": []any{}, "userData": stats})
		return all(expect(r, 200, ""), cond(r.str("response") != "", "no response"))
	})
}
