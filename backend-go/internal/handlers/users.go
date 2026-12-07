// Package handlers ports the Node endpoints 1:1. users.go covers the two
// user-stats routes from server.js: POST /api/users/track (upsert) and
// GET /api/users/count (live counter for the landing page banner).
package handlers

import (
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/httpx"
	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/store"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

// FlexID accepts a JSON string or number. Strava athlete ids are numbers and
// the frontend forwards them as-is; Mongoose used to cast them to strings.
type FlexID string

func (f *FlexID) UnmarshalJSON(b []byte) error {
	if string(b) == "null" {
		*f = ""
		return nil
	}
	var s string
	if json.Unmarshal(b, &s) == nil {
		*f = FlexID(s)
		return nil
	}
	var n json.Number
	if json.Unmarshal(b, &n) == nil {
		*f = FlexID(n.String())
		return nil
	}
	return errors.New("id must be a string or a number")
}

type TrackRequest struct {
	StravaID  FlexID `json:"stravaId"`
	Firstname string `json:"firstname"`
	Lastname  string `json:"lastname"`
	Profile   string `json:"profile"`
}

// TrackUser is POST /api/users/track: upsert stravaId + lastLogin (names and
// photos are dropped, see below); joinedAt is set only on first insert, mirroring the Mongoose
// document with joinedAt/lastLogin defaults and findOneAndUpdate(upsert).
func TrackUser(st *store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var body TrackRequest
		if !httpx.DecodeBody(w, r, &body) {
			return
		}
		stravaID := string(body.StravaID)
		if stravaID == "" {
			httpx.Error(w, http.StatusBadRequest, "Missing stravaId")
			return
		}

		// Only the id and login dates are kept. Names and photos are Strava
		// data we don't need, so they are ignored and any stored by older
		// versions are erased on the next login.
		set := bson.M{"stravaId": stravaID, "lastLogin": time.Now()}
		unset := bson.M{"firstname": "", "lastname": "", "profile": ""}

		ctx, cancel := reqCtx()
		defer cancel()
		_, err := st.DB.Collection(store.ColUsers).UpdateOne(ctx,
			bson.M{"stravaId": stravaID},
			bson.M{"$set": set, "$unset": unset, "$setOnInsert": bson.M{"joinedAt": time.Now()}},
			options.UpdateOne().SetUpsert(true),
		)
		if err != nil {
			logger.Error("Error tracking user", "err", err)
			httpx.Error(w, http.StatusInternalServerError, "Failed to track user")
			return
		}
		httpx.JSON(w, http.StatusOK, map[string]any{"success": true})
	}
}

// CountUsers is GET /api/users/count: the real document count, returned as
// { count } for the frontend banner.
func CountUsers(st *store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := reqCtx()
		defer cancel()
		count, err := st.DB.Collection(store.ColUsers).CountDocuments(ctx, bson.M{})
		if err != nil {
			logger.Error("Error counting users", "err", err)
			httpx.Error(w, http.StatusInternalServerError, "Failed to count users")
			return
		}
		httpx.JSON(w, http.StatusOK, map[string]any{"count": count})
	}
}
