// Package store owns the MongoDB connection, collections and indexes.
// Collection names MUST match Mongoose's defaults because production data
// was written by the Node app: "users", "circles", "circlemembers",
// "monthlystats" (Mongoose lowercase-pluralizes the model names).
package store

import (
	"context"
	"fmt"
	"net/url"
	"strings"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

// Collections, named exactly like Mongoose produced them.
var (
	ColUsers        = "users"
	ColCircles      = "circles"
	ColMembers      = "circlemembers"
	ColMonthlyStats = "monthlystats"
)

type Store struct {
	Client *mongo.Client
	DB     *mongo.Database
}

func Connect(ctx context.Context, uri string) (*Store, error) {
	opts := options.Client().ApplyURI(uri)
	client, err := mongo.Connect(opts)
	if err != nil {
		return nil, err
	}
	pingCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if err := client.Ping(pingCtx, nil); err != nil {
		return nil, err
	}
	return &Store{Client: client, DB: client.Database(dbNameFromURI(uri))}, nil
}

// dbNameFromURI extracts the database name from a standard/SRV Mongo URI,
// matching Mongoose's rule: the URI path's db, else "test".
// Format: scheme://[user:pass@]host1[,host2...]/[db][?options]. Userinfo and
// hosts can't contain a raw '/' (the spec requires it percent-encoded), so
// the first '/' after "://" starts the path.
func dbNameFromURI(uri string) string {
	rest := uri
	if i := strings.Index(rest, "://"); i >= 0 {
		rest = rest[i+3:]
	}
	slash := strings.IndexByte(rest, '/')
	if slash < 0 {
		return "test"
	}
	db := rest[slash+1:]
	if i := strings.IndexByte(db, '?'); i >= 0 {
		db = db[:i]
	}
	if db == "" {
		return "test"
	}
	if dec, err := url.PathUnescape(db); err == nil {
		db = dec
	}
	return db
}

// DBName reports which database the store is bound to (for boot logs).
func (s *Store) DBName() string { return s.DB.Name() }

// EnsureIndexes recreates the unique/lookup indexes Mongoose declared at
// model-definition time, so a fresh database behaves identically.
//
// Keys MUST be bson.D (ordered): a compound index's field order matters and
// mongo-driver v2 refuses multi-key maps ("multi-key map passed in for
// ordered parameter keys") — with maps, every index after the first compound
// one silently never got created on a fresh database.
// CreateOne/CreateMany are no-ops for indexes that already exist with the
// same spec (e.g. the ones Mongoose built in production).
func (s *Store) EnsureIndexes(ctx context.Context) error {
	k := func(fields ...string) bson.D {
		d := bson.D{}
		for _, f := range fields {
			d = append(d, bson.E{Key: f, Value: 1})
		}
		return d
	}
	// A FRESH options builder per index: the driver writes the generated
	// index name into the builder, so a shared one leaks "stravaId_1" into
	// every later index (→ IndexOptionsConflict on boot).
	unique := func() *options.IndexOptionsBuilder { return options.Index().SetUnique(true) }
	specs := map[string][]mongo.IndexModel{
		ColUsers: {{Keys: k("stravaId"), Options: unique()}},
		ColCircles: {
			{Keys: k("code"), Options: unique()},
			{Keys: k("ownerStravaId")},
		},
		ColMembers: {
			{Keys: k("circleCode", "stravaId"), Options: unique()},
			{Keys: k("circleCode")},
			{Keys: k("stravaId")},
		},
		ColMonthlyStats: {
			{Keys: k("stravaId", "month"), Options: unique()},
			{Keys: k("stravaId")},
			{Keys: k("month")},
		},
	}
	for _, col := range []string{ColUsers, ColCircles, ColMembers, ColMonthlyStats} {
		if _, err := s.DB.Collection(col).Indexes().CreateMany(ctx, specs[col]); err != nil {
			return fmt.Errorf("indexes on %s: %w", col, err)
		}
	}
	return nil
}

func (s *Store) Close(ctx context.Context) error { return s.Client.Disconnect(ctx) }
