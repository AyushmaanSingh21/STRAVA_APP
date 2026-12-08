// oauth.go: the Strava login exchange. It used to run in the browser, which
// put the client secret in the public JS bundle; only the server holds it now.
package handlers

import (
	"errors"
	"net/http"
	"strings"

	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/httpx"
	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/store"
	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/strava"
)

// ExchangeToken is POST /api/auth/strava/exchange {code}. On success the
// athlete Strava returned is recorded (id + login date only); a database
// hiccup never blocks the login itself.
func ExchangeToken(o strava.OAuth, st *store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Code string `json:"code"`
		}
		if !httpx.DecodeBody(w, r, &body) {
			return
		}
		code := strings.TrimSpace(body.Code)
		if code == "" {
			httpx.Error(w, http.StatusBadRequest, "Missing code")
			return
		}
		if !o.Configured() {
			notConfigured(w)
			return
		}
		t, err := o.Exchange(r.Context(), code)
		if err == nil {
			if rerr := RecordLogin(r.Context(), st, t.Athlete); rerr != nil {
				logger.Error("[OAUTH] could not record login", "err", rerr)
			}
		}
		writeToken(w, t, err)
	}
}

// RefreshToken is POST /api/auth/strava/refresh {refreshToken}.
func RefreshToken(o strava.OAuth) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			RefreshToken string `json:"refreshToken"`
		}
		if !httpx.DecodeBody(w, r, &body) {
			return
		}
		refresh := strings.TrimSpace(body.RefreshToken)
		if refresh == "" {
			httpx.Error(w, http.StatusBadRequest, "Missing refreshToken")
			return
		}
		if !o.Configured() {
			notConfigured(w)
			return
		}
		t, err := o.Refresh(r.Context(), refresh)
		writeToken(w, t, err)
	}
}

func notConfigured(w http.ResponseWriter) {
	logger.Error("[OAUTH] STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET not set")
	httpx.Error(w, http.StatusServiceUnavailable, "Strava login is not configured")
}

// writeToken keeps the one distinction the frontend acts on: 401 means this
// user must sign in again; anything else is temporary and keeps their session.
func writeToken(w http.ResponseWriter, t *strava.Token, err error) {
	w.Header().Set("Cache-Control", "no-store")
	switch {
	case err == nil:
		httpx.JSON(w, http.StatusOK, t)
	case errors.Is(err, strava.ErrGrantRejected):
		httpx.Error(w, http.StatusUnauthorized, "Strava rejected this login")
	default:
		logger.Error("[OAUTH] token request failed", "err", err)
		httpx.Error(w, http.StatusBadGateway, "Could not reach Strava login")
	}
}
