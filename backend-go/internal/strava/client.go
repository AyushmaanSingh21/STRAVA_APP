// Package strava is the thin client over the Strava REST API, matching
// config/strava.js (apiBaseUrl) and the athlete call used by
// middleware/verifyStravaToken.js.
package strava

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"time"
)

// DefaultAPIBaseURL is https://www.strava.com/api/v3, per Node config/strava.js.
const DefaultAPIBaseURL = "https://www.strava.com/api/v3"

// APIBaseURL is the Strava base every call uses. Local testing can point it at
// a fake Strava (cmd/fakestrava) with STRAVA_API_BASE; the override is
// IGNORED when APP_ENV/NODE_ENV=production, because a fake Strava accepts any
// token — in prod that would let anyone authenticate as anyone.
var APIBaseURL = resolveBaseURL()

func resolveBaseURL() string {
	override := strings.TrimRight(os.Getenv("STRAVA_API_BASE"), "/")
	if override == "" {
		return DefaultAPIBaseURL
	}
	env := os.Getenv("APP_ENV")
	if env == "" {
		env = os.Getenv("NODE_ENV")
	}
	if env == "production" {
		slog.Warn("STRAVA_API_BASE ignored in production", "value", override)
		return DefaultAPIBaseURL
	}
	slog.Warn("USING NON-REAL STRAVA API (dev/test only)", "base", override)
	return override
}

// Athlete is the subset of GET /api/v3/athlete we consume.
type Athlete struct {
	ID        int64   `json:"id"`
	Firstname string  `json:"firstname"`
	Lastname  string  `json:"lastname"`
	Profile   string  `json:"profile"`
	City      string  `json:"city"`
	State     string  `json:"state"`
	Country   string  `json:"country"`
	Sex       string  `json:"sex"`
	Weight    float64 `json:"weight"`
	Premium   bool    `json:"premium"`
	CreatedAt string  `json:"created_at"`
}

// UnverifiableError lets the auth middleware treat Strava 401/403 as our 401
// and network trouble as 502, exactly like the axios catch in the Node code.
type StatusError struct {
	Code int
	Body string
	Err  error
}

func (e *StatusError) Error() string {
	if e.Body != "" {
		return fmt.Sprintf("strava status %d: %s", e.Code, e.Body)
	}
	return fmt.Sprintf("strava status %d: %v", e.Code, e.Err)
}

// GetAthlete calls GET https://www.strava.com/api/v3/athlete with the given
// Bearer token (8s timeout, like the axios call in verifyStravaToken.js).
func GetAthlete(ctx context.Context, token string) (*Athlete, error) {
	reqCtx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, APIBaseURL+"/athlete", nil)
	if err != nil {
		return nil, &StatusError{Err: err}
	}
	req.Header.Set("Authorization", "Bearer "+token)

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, &StatusError{Err: err}
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 2048))
		return nil, &StatusError{Code: resp.StatusCode, Body: string(body)}
	}

	var athlete Athlete
	if err := json.NewDecoder(resp.Body).Decode(&athlete); err != nil {
		return nil, &StatusError{Err: err}
	}
	if athlete.ID == 0 {
		// mirror “if (!athlete || !athlete.id) → 401”
		return nil, &StatusError{Code: http.StatusUnauthorized, Body: `{"message":"no athlete id"}`}
	}
	return &athlete, nil
}
