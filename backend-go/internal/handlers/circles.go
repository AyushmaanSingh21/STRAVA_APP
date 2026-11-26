// circles.go ports routes/circles.js — the Phase 2 friend leaderboards.
// Five routes: POST /circles (create+auto-join), POST /circles/{code}/join,
// GET /circles/mine, GET /circles/{code}/leaderboard (public, the code IS the
// invite), PATCH /circles/{code}/me (privacy toggle / leave).
package handlers

import (
	"fmt"
	"math/rand"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/auth"
	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/httpx"
	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/store"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

// Unambiguous alphabet — no 0/O, 1/I/L to misread off a shared link.
const codeChars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"

func randomCode() string {
	b := make([]byte, 4)
	for i := range b {
		b[i] = codeChars[rand.Intn(len(codeChars))]
	}
	return "RUN-" + string(b)
}

// MetricAliases maps the public metric name to the MonthlyStat field, same as
// the METRICS table in circles.js. Unknown names fall back to "distance".
var metricAliases = map[string]string{
	"distance": "distanceKm",
	"runs":     "runs",
	"time":     "timeMin",
	"days":     "activeDays",
	"streak":   "streak",
}

func normaliseCode(raw string) string { return strings.ToUpper(strings.TrimSpace(raw)) }

func circleNameOK(name string) bool { return name != "" && len(name) <= 60 }

// CreateCircle is POST /circles, auth-protected. Owner auto-joins as a
// sharing member; returns { code, sharePath }.
func CreateCircle(st *store.Store) http.HandlerFunc {
	return auth.Middleware(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Name string `json:"name"`
		}
		if !httpx.DecodeBody(w, r, &body) {
			return
		}
		name := strings.TrimSpace(body.Name)
		if !circleNameOK(name) {
			httpx.Error(w, http.StatusBadRequest, "name is required (max 60 chars)")
			return
		}

		sc, ok := auth.FromContext(r.Context())
		if !ok {
			httpx.Error(w, http.StatusUnauthorized, "Invalid or expired Strava token")
			return
		}

		// Retry on the (unlikely) unique-code collision, like the 5-attempt
		// loop in circles.js. The code field is unique, so FindOneAndUpdate
		// upsert either lands the doc or hits E11000.
		var circle bson.M
		for attempt := 0; attempt < 5 && circle == nil; attempt++ {
			ctx, cancel := reqCtx()
			code := randomCode()
			err := st.DB.Collection(store.ColCircles).FindOneAndUpdate(ctx,
				bson.M{"code": code},
				bson.M{
					"$setOnInsert": bson.M{
						"code":          code,
						"name":          name,
						"ownerStravaId": sc.StravaID,
						"createdAt":     time.Now(),
					},
				},
				options.FindOneAndUpdate().SetUpsert(true).SetReturnDocument(options.After),
			).Decode(&circle)
			cancel()
			if err != nil {
				if mongoDuplicate(err) || err == mongo.ErrNoDocuments {
					circle = nil
					continue
				}
				logger.Error("[CIRCLES] create failed", "err", err)
				httpx.Error(w, http.StatusInternalServerError, "Failed to create circle")
				return
			}
		}
		if circle == nil {
			httpx.Error(w, http.StatusInternalServerError, "Could not allocate a code, try again")
			return
		}

		code := fmt.Sprint(circle["code"])
		sharing := true
		if _, err := upsertMember(st, code, sc.StravaID, sc.Athlete.Firstname, sc.Athlete.Profile, &sharing); err != nil {
			// Node awaited this inside the same try → 500, never a memberless circle.
			logger.Error("[CIRCLES] create failed (owner auto-join)", "err", err)
			httpx.Error(w, http.StatusInternalServerError, "Failed to create circle")
			return
		}

		httpx.JSON(w, http.StatusOK, bson.M{
			"success":   true,
			"code":      code,
			"name":      circle["name"],
			"sharePath": fmt.Sprintf("/circle/%s", code),
		})
	})
}

// JoinCircle is POST /circles/{code}/join, auth-protected. Identity comes
// from the verified token, never the request body.
func JoinCircle(st *store.Store) http.HandlerFunc {
	return auth.Middleware(func(w http.ResponseWriter, r *http.Request) {
		code := normaliseCode(r.PathValue("code"))

		ctx, cancel := reqCtx()
		defer cancel()
		var circle bson.M
		err := st.DB.Collection(store.ColCircles).FindOne(ctx, bson.M{"code": code}).Decode(&circle)
		if err != nil {
			httpx.Error(w, http.StatusNotFound, "Circle not found")
			return
		}

		sc, ok := auth.FromContext(r.Context())
		if !ok {
			httpx.Error(w, http.StatusUnauthorized, "Invalid or expired Strava token")
			return
		}
		member, err := upsertMember(st, code, sc.StravaID, sc.Athlete.Firstname, sc.Athlete.Profile, nil)
		if err != nil {
			logger.Error("[CIRCLES] join failed", "err", err)
			httpx.Error(w, http.StatusInternalServerError, "Failed to join circle")
			return
		}

		sharing := true
		if v, ok := member["sharing"].(bool); ok {
			sharing = v
		}
		httpx.JSON(w, http.StatusOK, bson.M{
			"success": true,
			"code":    code,
			"name":    circle["name"],
			"sharing": sharing,
		})
	})
}

// MyCircles is GET /circles/mine, auth-protected: memberships + circle docs +
// per-circle sharing-member counts, identical output shape to the Node one.
func MyCircles(st *store.Store) http.HandlerFunc {
	return auth.Middleware(func(w http.ResponseWriter, r *http.Request) {
		sc, ok := auth.FromContext(r.Context())
		if !ok {
			httpx.Error(w, http.StatusUnauthorized, "Invalid or expired Strava token")
			return
		}

		ctx, cancel := reqCtx()
		defer cancel()
		cursor, err := st.DB.Collection(store.ColMembers).Find(ctx, bson.M{"stravaId": sc.StravaID})
		if err != nil {
			logger.Error("[CIRCLES] mine failed", "err", err)
			httpx.Error(w, http.StatusInternalServerError, "Failed to list circles")
			return
		}
		var memberships []bson.M
		if err := cursor.All(ctx, &memberships); err != nil {
			logger.Error("[CIRCLES] mine failed", "err", err)
			httpx.Error(w, http.StatusInternalServerError, "Failed to list circles")
			return
		}

		codes := make([]string, 0, len(memberships))
		for _, m := range memberships {
			codes = append(codes, fmt.Sprint(m["circleCode"]))
		}
		if len(codes) == 0 {
			httpx.JSON(w, http.StatusOK, bson.M{"success": true, "circles": []any{}})
			return
		}

		// Shareable through the same ctx window as the member docs.
		circleByCode, sharingCounts, aggErr := circleDetails(st, ctx, codes)
		if aggErr != nil {
			logger.Error("[CIRCLES] mine failed", "err", aggErr)
			httpx.Error(w, http.StatusInternalServerError, "Failed to list circles")
			return
		}

		out := make([]bson.M, 0)
		for _, m := range memberships {
			code := fmt.Sprint(m["circleCode"])
			c, ok := circleByCode[code]
			if !ok {
				continue
			}
			sharing := true // Node: memberships.find(...)?.sharing ?? true
			if v, ok := m["sharing"].(bool); ok {
				sharing = v
			}
			out = append(out, bson.M{
				"code":    c["code"],
				"name":    c["name"],
				"members": sharingCounts[code],
				"sharing": sharing,
			})
		}
		httpx.JSON(w, http.StatusOK, bson.M{"success": true, "circles": out})
	})
}

// Leaderboard is GET /circles/{code}/leaderboard?month=YYYY-MM&metric=... —
// public to code holders, reads only cached MonthlyStats. Only sharing
// members appear; entries come sorted with rank 1..N.
func Leaderboard(st *store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		code := normaliseCode(r.PathValue("code"))

		ctx, cancel := reqCtx()
		defer cancel()
		var circle bson.M
		err := st.DB.Collection(store.ColCircles).FindOne(ctx, bson.M{"code": code}).Decode(&circle)
		if err != nil {
			httpx.Error(w, http.StatusNotFound, "Circle not found")
			return
		}

		month := r.URL.Query().Get("month")
		if month == "" {
			month = currentMonthKey()
		}
		if !monthRe.MatchString(month) {
			httpx.Error(w, http.StatusBadRequest, "month must be YYYY-MM")
			return
		}
		metric := r.URL.Query().Get("metric")
		field, ok := metricAliases[metric]
		if !ok {
			metric = "distance"
			field = "distanceKm"
		}

		cursor, err := st.DB.Collection(store.ColMembers).Find(ctx, bson.M{"circleCode": code, "sharing": true})
		if err != nil {
			logger.Error("[CIRCLES] leaderboard failed", "err", err)
			httpx.Error(w, http.StatusInternalServerError, "Failed to load leaderboard")
			return
		}
		var members []bson.M
		if err := cursor.All(ctx, &members); err != nil {
			logger.Error("[CIRCLES] leaderboard failed", "err", err)
			httpx.Error(w, http.StatusInternalServerError, "Failed to load leaderboard")
			return
		}

		ids := make([]string, 0, len(members))
		for _, m := range members {
			ids = append(ids, fmt.Sprint(m["stravaId"]))
		}
		statByID, err := monthlyStatsForIDs(st, ctx, month, ids)
		if err != nil {
			logger.Error("[CIRCLES] leaderboard failed", "err", err)
			httpx.Error(w, http.StatusInternalServerError, "Failed to load leaderboard")
			return
		}

		type entry struct {
			StravaID  string `bson:"stravaId" json:"stravaId"`
			Firstname string `bson:"firstname" json:"firstname"`
			Profile   string `bson:"profile" json:"profile"`
			Value     any    `json:"value"`
			HasData   bool   `json:"hasData"`
			UpdatedAt any    `json:"updatedAt"`
			Rank      int    `json:"rank"`
		}

		list := make([]entry, 0, len(members))
		for _, m := range members {
			e := entry{
				StravaID:  fmt.Sprint(m["stravaId"]),
				Firstname: "Runner",
				Profile:   "",
				Value:     0,
				HasData:   false,
			}
			if v, ok := m["firstname"].(string); ok && v != "" {
				e.Firstname = v
			}
			if v, ok := m["profile"].(string); ok {
				e.Profile = v
			}
			if stat, ok := statByID[e.StravaID]; ok {
				e.HasData = true
				if val, ok := stat[field]; ok {
					e.Value = val
				} else {
					e.Value = 0
				}
				if t, ok := stat["updatedAt"]; ok {
					e.UpdatedAt = t
				}
			}
			list = append(list, e)
		}
		sort.SliceStable(list, func(i, j int) bool { return compareStatField(list[i].Value, list[j].Value) > 0 })
		for i := range list {
			list[i].Rank = i + 1
		}

		httpx.JSON(w, http.StatusOK, bson.M{
			"success": true,
			"circle":  bson.M{"code": circle["code"], "name": circle["name"]},
			"month":   month,
			"metric":  metric,
			"entries": list,
		})
	}
}

// UpdateMe is PATCH /circles/{code}/me: { leave: true } removes membership,
// else { sharing: bool } toggles board visibility.
func UpdateMe(st *store.Store) http.HandlerFunc {
	return auth.Middleware(func(w http.ResponseWriter, r *http.Request) {
		code := normaliseCode(r.PathValue("code"))
		var body struct {
			Sharing *bool `json:"sharing"`
			Leave   bool  `json:"leave"`
		}
		if !httpx.DecodeBody(w, r, &body) {
			return
		}

		sc, ok := auth.FromContext(r.Context())
		if !ok {
			httpx.Error(w, http.StatusUnauthorized, "Invalid or expired Strava token")
			return
		}

		ctx, cancel := reqCtx()
		defer cancel()
		if body.Leave {
			_, err := st.DB.Collection(store.ColMembers).DeleteOne(ctx,
				bson.M{"circleCode": code, "stravaId": sc.StravaID})
			if err != nil {
				logger.Error("[CIRCLES] update failed", "err", err)
				httpx.Error(w, http.StatusInternalServerError, "Failed to update membership")
				return
			}
			httpx.JSON(w, http.StatusOK, bson.M{"success": true, "left": true, "code": code})
			return
		}

		if body.Sharing == nil {
			httpx.Error(w, http.StatusBadRequest, "sharing must be boolean or use { leave: true }")
			return
		}
		var member bson.M
		err := st.DB.Collection(store.ColMembers).FindOneAndUpdate(ctx,
			bson.M{"circleCode": code, "stravaId": sc.StravaID},
			bson.M{"$set": bson.M{"sharing": *body.Sharing}},
			options.FindOneAndUpdate().SetReturnDocument(options.After),
		).Decode(&member)
		if err != nil {
			httpx.Error(w, http.StatusNotFound, "Not a member of this circle")
			return
		}
		httpx.JSON(w, http.StatusOK, bson.M{"success": true, "code": code, "sharing": member["sharing"]})
	})
}
