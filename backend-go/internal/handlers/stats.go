// stats.go ports routes/stats.js: POST /stats/sync upserts one MonthlyStat
// row per verified athlete per month (and refreshes the identity row), the
// cache the Circles leaderboards read from.
package handlers

import (
	"fmt"
	"net/http"
	"regexp"
	"time"

	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/auth"
	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/httpx"
	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/store"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

// MONTH_RE mirrors the same literal as routes/stats.js.
var monthRe = regexp.MustCompile(`^\d{4}-(0[1-9]|1[0-2])$`)

func currentMonthKey() string {
	now := time.Now().UTC()
	return fmt.Sprintf("%04d-%02d", now.Year(), int(now.Month()))
}

type SyncRequest struct {
	Month      string   `json:"month"`
	DistanceKm *float64 `json:"distanceKm"`
	Runs       *float64 `json:"runs"`
	TimeMin    *float64 `json:"timeMin"`
	ElevationM *float64 `json:"elevationM"`
	ActiveDays *float64 `json:"activeDays"`
	Streak     *float64 `json:"streak"`
}

// SyncStats is POST /stats/sync behind auth.Middleware (mirroring the
// verifyStravaToken route guard), with the exact same caps and upsert.
func SyncStats(st *store.Store) http.HandlerFunc {
	return auth.Middleware(func(w http.ResponseWriter, r *http.Request) {
		var body SyncRequest
		if !httpx.DecodeBody(w, r, &body) {
			return
		}

		month := body.Month
		if month == "" {
			month = currentMonthKey()
		}
		if !monthRe.MatchString(month) {
			httpx.Error(w, http.StatusBadRequest, "month must be YYYY-MM")
			return
		}

		// Node's `?? 0` only defaults the optional three; required three are
		// null-checked like they were num() coerced.
		elevationM := 0.0
		activeDays := 0.0
		streak := 0.0
		if body.ElevationM != nil {
			elevationM = *body.ElevationM
		}
		if body.ActiveDays != nil {
			activeDays = *body.ActiveDays
		}
		if body.Streak != nil {
			streak = *body.Streak
		}
		if body.DistanceKm == nil || body.Runs == nil || body.TimeMin == nil {
			httpx.Error(w, http.StatusBadRequest, "distanceKm, runs and timeMin are required numbers")
			return
		}
		distanceKm := *body.DistanceKm
		runs := *body.Runs
		timeMin := *body.TimeMin
		if distanceKm < 0 || distanceKm > 5000 ||
			runs < 0 || runs > 500 ||
			timeMin < 0 || timeMin > 60000 ||
			elevationM < 0 || elevationM > 200000 ||
			activeDays < 0 || activeDays > 31 ||
			streak < 0 || streak > 31 {
			httpx.Error(w, http.StatusBadRequest, "stat out of range")
			return
		}

		sc, ok := auth.FromContext(r.Context())
		if !ok {
			httpx.Error(w, http.StatusUnauthorized, "Invalid or expired Strava token")
			return
		}

		now := newDate()
		set := bson.M{
			"distanceKm": distanceKm,
			"runs":       round(runs),
			"timeMin":    round(timeMin),
			"elevationM": round(elevationM),
			"activeDays": round(activeDays),
			"streak":     round(streak),
			"updatedAt":  now,
		}

		ctx, cancel := reqCtx()
		defer cancel()
		// Mongoose upsert inserts with all of stravaId+month+updatedAt; $set
		// then replaces updated values — replicate with upsert + $setOnInsert.
		result := st.DB.Collection(store.ColMonthlyStats).FindOneAndUpdate(ctx,
			bson.M{"stravaId": sc.StravaID, "month": month},
			bson.M{
				"$set": set,
				"$setOnInsert": bson.M{
					"stravaId": sc.StravaID,
					"month":    month,
				},
			},
			options.FindOneAndUpdate().SetUpsert(true).SetReturnDocument(options.After),
		)
		var stat bson.M
		if err := result.Decode(&stat); err != nil {
			logger.Error("[STATS] sync failed", "err", err)
			httpx.Error(w, http.StatusInternalServerError, "Failed to sync stats")
			return
		}

		// Secondary: refresh the users identity row while we're here.
		athlete := sc.Athlete
		userSet := bson.M{"stravaId": sc.StravaID, "lastLogin": now}
		if athlete.Firstname != "" {
			userSet["firstname"] = athlete.Firstname
		}
		if athlete.Lastname != "" {
			userSet["lastname"] = athlete.Lastname
		}
		if athlete.Profile != "" {
			userSet["profile"] = athlete.Profile
		}
		_, _ = st.DB.Collection(store.ColUsers).UpdateOne(ctx,
			bson.M{"stravaId": sc.StravaID},
			bson.M{
				"$set":         userSet,
				"$setOnInsert": bson.M{"joinedAt": now},
			},
			options.UpdateOne().SetUpsert(true),
		)

		httpx.JSON(w, http.StatusOK, bson.M{"success": true, "month": month, "stat": stat})
	})
}

func newDate() time.Time { return time.Now() }

// round replicates Math.round.
func round(v float64) int64 { return int64(v + 0.5) }
