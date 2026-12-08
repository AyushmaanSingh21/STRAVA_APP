// Package handlers holds the HTTP endpoints. users.go keeps the users
// collection: one row per athlete (Strava id + login dates, nothing else),
// written only when Strava itself vouches for the athlete during login, and
// removed when the athlete revokes access (see webhook.go).
package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"sync"
	"time"

	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/httpx"
	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/store"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

// athleteID pulls the numeric id out of Strava's athlete object.
func athleteID(raw json.RawMessage) (string, error) {
	if len(raw) == 0 {
		return "", errors.New("no athlete in token response")
	}
	var a struct {
		ID json.Number `json:"id"`
	}
	if err := json.Unmarshal(raw, &a); err != nil || a.ID == "" {
		return "", errors.New("athlete id missing")
	}
	return a.ID.String(), nil
}

// RecordLogin upserts the athlete from a successful token exchange. The id
// comes from Strava's own response, so nobody can add or touch other rows.
// Only the id and login dates are kept; names and photos stored by older
// versions are erased on the next login.
func RecordLogin(ctx context.Context, st *store.Store, athlete json.RawMessage) error {
	if st == nil {
		return errors.New("database not connected")
	}
	id, err := athleteID(athlete)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	_, err = st.DB.Collection(store.ColUsers).UpdateOne(ctx,
		bson.M{"stravaId": id},
		bson.M{
			"$set":         bson.M{"stravaId": id, "lastLogin": time.Now()},
			"$unset":       bson.M{"firstname": "", "lastname": "", "profile": ""},
			"$setOnInsert": bson.M{"joinedAt": time.Now()},
		},
		options.UpdateOne().SetUpsert(true),
	)
	if err == nil {
		countCache.invalidate()
	}
	return err
}

// DeleteUser removes an athlete's row (they revoked access on Strava).
func DeleteUser(ctx context.Context, st *store.Store, stravaID string) error {
	if st == nil {
		return errors.New("database not connected")
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	_, err := st.DB.Collection(store.ColUsers).DeleteOne(ctx, bson.M{"stravaId": stravaID})
	if err == nil {
		countCache.invalidate()
	}
	return err
}

// The landing page asks for the count on every visit; one cheap estimate a
// minute is plenty and keeps a refresh storm off the database.
var countCache = &cachedCount{}

type cachedCount struct {
	mu  sync.Mutex
	n   int64
	at  time.Time
	set bool
}

func (c *cachedCount) invalidate() { c.mu.Lock(); c.set = false; c.mu.Unlock() }

// CountUsers is GET /api/users/count → {count} for the landing page banner.
func CountUsers(st *store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		countCache.mu.Lock()
		if countCache.set && time.Since(countCache.at) < time.Minute {
			n := countCache.n
			countCache.mu.Unlock()
			httpx.JSON(w, http.StatusOK, map[string]any{"count": n})
			return
		}
		countCache.mu.Unlock()

		if st == nil {
			httpx.Error(w, http.StatusServiceUnavailable, "Failed to count users")
			return
		}
		ctx, cancel := reqCtx()
		defer cancel()
		n, err := st.DB.Collection(store.ColUsers).EstimatedDocumentCount(ctx)
		if err != nil {
			logger.Error("Error counting users", "err", err)
			httpx.Error(w, http.StatusInternalServerError, "Failed to count users")
			return
		}
		countCache.mu.Lock()
		countCache.n, countCache.at, countCache.set = n, time.Now(), true
		countCache.mu.Unlock()
		httpx.JSON(w, http.StatusOK, map[string]any{"count": n})
	}
}
