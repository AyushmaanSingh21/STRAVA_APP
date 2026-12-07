// Package strava talks to Strava for the login exchange (see oauth.go).
package strava

import (
	"log/slog"
	"os"
	"strings"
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
