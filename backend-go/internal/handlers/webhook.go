// webhook.go: Strava's push subscription. The only event we act on is an
// athlete revoking access ("authorized": "false"): their row is deleted right
// away (Strava's API agreement asks for deletion when access is revoked).
//
// One-time setup (see docs/DEPLOYMENT.md): set STRAVA_WEBHOOK_VERIFY_TOKEN on
// the server, then create the subscription with Strava's push_subscriptions
// API pointing at https://<backend>/api/strava/webhook.
package handlers

import (
	"context"
	"crypto/subtle"
	"net/http"
	"strconv"

	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/httpx"
	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/store"
)

// WebhookVerify answers Strava's subscription handshake:
// GET ?hub.mode=subscribe&hub.verify_token=…&hub.challenge=… → {"hub.challenge": …}
func WebhookVerify(verifyToken string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		got := q.Get("hub.verify_token")
		if q.Get("hub.mode") != "subscribe" || verifyToken == "" ||
			subtle.ConstantTimeCompare([]byte(got), []byte(verifyToken)) != 1 {
			httpx.Error(w, http.StatusForbidden, "verification failed")
			return
		}
		httpx.JSON(w, http.StatusOK, map[string]string{"hub.challenge": q.Get("hub.challenge")})
	}
}

type webhookEvent struct {
	ObjectType     string            `json:"object_type"`
	AspectType     string            `json:"aspect_type"`
	OwnerID        int64             `json:"owner_id"`
	SubscriptionID int64             `json:"subscription_id"`
	Updates        map[string]string `json:"updates"`
}

// WebhookEvent receives Strava events. It must answer 200 within 2 seconds,
// so the delete runs after the reply. If subscriptionID is set, events from
// any other subscription are ignored.
func WebhookEvent(st *store.Store, subscriptionID int64) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var ev webhookEvent
		if !httpx.DecodeBody(w, r, &ev) {
			return
		}
		w.WriteHeader(http.StatusOK)

		if subscriptionID != 0 && ev.SubscriptionID != subscriptionID {
			return
		}
		if ev.ObjectType != "athlete" || ev.Updates["authorized"] != "false" || ev.OwnerID == 0 {
			return
		}
		id := strconv.FormatInt(ev.OwnerID, 10)
		go func() {
			if err := DeleteUser(context.Background(), st, id); err != nil {
				logger.Error("[WEBHOOK] delete on deauthorize failed", "err", err)
				return
			}
			logger.Info("[WEBHOOK] athlete revoked access; row deleted")
		}()
	}
}
