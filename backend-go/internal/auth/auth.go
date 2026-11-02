// Package auth ports middleware/verifyStravaToken.js: sessionless auth where
// the client sends its Strava access token, we resolve the REAL stravaId from
// Strava's GET /athlete, and attach it to the request. A client can never
// write someone else's stats without their token.
package auth

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/httpx"
	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/strava"
)

var logger = slog.Default()

// Middleware wraps an endpoint with Strava token verification. The decoded
// athlete and resolved stravaID are handed to the next handler via a context
// value (the Go analog of req.stravaId / req.athlete).
func Middleware(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		header := r.Header.Get("Authorization")
		token := strings.TrimPrefix(header, "Bearer ")
		token = strings.TrimSpace(token)
		if token == "" || header == token { // no "Bearer " prefix
			httpx.Error(w, http.StatusUnauthorized, "Missing Bearer token")
			return
		}

		athlete, err := strava.GetAthlete(r.Context(), token)
		if err != nil {
			var sErr *strava.StatusError
			if errors.As(err, &sErr) {
				// Bad/expired/revoked token at Strava → 401 here, not 500.
				if sErr.Code == http.StatusUnauthorized || sErr.Code == http.StatusForbidden {
					httpx.Error(w, http.StatusUnauthorized, "Invalid or expired Strava token")
					return
				}
			}
			logger.Error("[AUTH] token verify failed", "err", err)
			httpx.Error(w, http.StatusBadGateway, "Could not verify token with Strava")
			return
		}

		stravaID := strconv.FormatInt(athlete.ID, 10)
		next(w, r.WithContext(WithStravaContext(r.Context(), stravaID, athlete)))
	}
}

// Keys/struct carried on the request context.
type ctxKey struct{}

type StravaContext struct {
	StravaID string
	Athlete  *strava.Athlete
}

func WithStravaContext(ctx context.Context, stravaID string, athlete *strava.Athlete) context.Context {
	return context.WithValue(ctx, ctxKey{}, StravaContext{StravaID: stravaID, Athlete: athlete})
}

func FromContext(ctx context.Context) (StravaContext, bool) {
	sc, ok := ctx.Value(ctxKey{}).(StravaContext)
	return sc, ok
}
