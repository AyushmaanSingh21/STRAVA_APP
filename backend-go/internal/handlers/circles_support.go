// circles_support.go: shared Mongo helpers for the circles handlers —
// membership upserts, circle-detail lookups, monthly-stat batch reads,
// duplicate-key detection, and the leaderboard value comparator.
package handlers

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/store"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

// mongoDuplicate detects the E11000 unique-key violation Mongoose surfaced as
// error.code === 11000.
func mongoDuplicate(err error) bool {
	if err == nil {
		return false
	}
	var we mongo.WriteException
	if ok := asType(err, &we); ok {
		for _, e := range we.WriteErrors {
			if e.Code == 11000 {
				return true
			}
		}
	}
	return strings.Contains(err.Error(), "E11000")
}

// asType is a tiny errors.As substitute for *mongo.WriteException.
func asType(err error, target *mongo.WriteException) bool {
	for err != nil {
		if we, ok := err.(*mongo.WriteException); ok {
			*target = *we
			return true
		}
		unwrapper, ok := err.(interface{ Unwrap() error })
		if !ok {
			return false
		}
		err = unwrapper.Unwrap()
	}
	return false
}

// upsertMember inserts/refreshes a CircleMember row, matching what Mongoose
// sent for circles.js' findOneAndUpdate(..., {upsert, setDefaultsOnInsert}):
//
//   - $set always carries firstname/profile (Node wrote `athlete.x || ”`);
//     sharing is $set only when the caller passes a bool (create → true).
//   - $setOnInsert carries ONLY the schema defaults that are not already in
//     $set (joinedAt, sharing:true). MongoDB rejects an update that names the
//     same path in both operators (ConflictingUpdateOperators) — that bug made
//     every join 500 and left created circles without their owner.
//   - circleCode/stravaId come from the equality filter on insert.
//
// sharing==nil therefore never overwrites an existing member's privacy choice.
func upsertMember(st *store.Store, code, stravaID, firstname, profile string, sharing *bool) (bson.M, error) {
	set := bson.M{"firstname": firstname, "profile": profile}
	onInsert := bson.M{"joinedAt": time.Now()}
	if sharing != nil {
		set["sharing"] = *sharing
	} else {
		onInsert["sharing"] = true
	}

	ctx, cancel := reqCtx()
	defer cancel()
	var member bson.M
	err := st.DB.Collection(store.ColMembers).FindOneAndUpdate(ctx,
		bson.M{"circleCode": code, "stravaId": stravaID},
		bson.M{"$set": set, "$setOnInsert": onInsert},
		options.FindOneAndUpdate().SetUpsert(true).SetReturnDocument(options.After),
	).Decode(&member)
	return member, err
}

// circleDetails fetches circle docs and per-circle sharing-member counts by
// code (the $in find + aggregate from Node's /circles/mine). ctx should be
// alive for all reads.
func circleDetails(st *store.Store, ctx context.Context, codes []string) (map[string]bson.M, map[string]int, error) {
	circleByCode := map[string]bson.M{}
	cursor, err := st.DB.Collection(store.ColCircles).Find(ctx, bson.M{"code": bson.M{"$in": codes}})
	if err != nil {
		return nil, nil, err
	}
	var circles []bson.M
	if err := cursor.All(ctx, &circles); err != nil {
		return nil, nil, err
	}
	for _, c := range circles {
		circleByCode[fmt.Sprint(c["code"])] = c
	}

	// Aggregate: group members by circleCode where sharing=true.
	matchStage := bson.M{"$match": bson.M{"circleCode": bson.M{"$in": codes}, "sharing": true}}
	groupStage := bson.M{"$group": bson.M{"_id": "$circleCode", "members": bson.M{"$sum": 1}}}
	aggCursor, err := st.DB.Collection(store.ColMembers).Aggregate(ctx, []bson.M{matchStage, groupStage})
	if err != nil {
		return nil, nil, err
	}
	var counts []bson.M
	if err := aggCursor.All(ctx, &counts); err != nil {
		return nil, nil, err
	}
	sharingCounts := map[string]int{}
	for _, c := range counts {
		n, _ := c["members"].(int32)
		sharingCounts[fmt.Sprint(c["_id"])] = int(n)
	}
	return circleByCode, sharingCounts, nil
}

// monthlyStatsForIDs fetches the month's stats for the given stravaIds and
// indexes them by stravaId (the statById map in Node's leaderboard).
func monthlyStatsForIDs(st *store.Store, ctx context.Context, month string, ids []string) (map[string]bson.M, error) {
	out := map[string]bson.M{}
	if len(ids) == 0 {
		return out, nil
	}
	cursor, err := st.DB.Collection(store.ColMonthlyStats).Find(ctx,
		bson.M{"month": month, "stravaId": bson.M{"$in": ids}})
	if err != nil {
		return nil, err
	}
	var stats []bson.M
	if err := cursor.All(ctx, &stats); err != nil {
		return nil, err
	}
	for _, s := range stats {
		id, _ := s["stravaId"].(string)
		out[id] = s
	}
	return out, nil
}

// compareStatField orders two leaderboard values (mixed int64/float64 come
// back from Mongo as int32/int64/float64 depending on written type).
func compareStatField(a, b any) int {
	af, aok := asFloat(a)
	bf, bok := asFloat(b)
	if !aok && !bok {
		return 0
	}
	if !aok {
		return -1
	}
	if !bok {
		return 1
	}
	if af < bf {
		return -1
	}
	if af > bf {
		return 1
	}
	return 0
}

func asFloat(v any) (float64, bool) {
	switch n := v.(type) {
	case int32:
		return float64(n), true
	case int64:
		return float64(n), true
	case float64:
		return n, true
	}
	return 0, false
}
