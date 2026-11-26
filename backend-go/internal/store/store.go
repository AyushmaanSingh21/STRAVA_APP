// Package store owns the MongoDB connection, collections and indexes.
// Collection names MUST match Mongoose's defaults because production data
// was written by the Node app: "users", "circles", "circlemembers",
// "monthlystats" (Mongoose lowercase-pluralizes the model names).
package store

import (
	"context"
	"net/url"
	"strings"
	"time"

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
func (s *Store) EnsureIndexes(ctx context.Context) error {
	_, err := s.DB.Collection(ColUsers).Indexes().CreateOne(ctx, mongo.IndexModel{
		Keys:    map[string]int{"stravaId": 1},
		Options: options.Index().SetUnique(true),
	})
	if err != nil {
		return err
	}
	_, err = s.DB.Collection(ColCircles).Indexes().CreateOne(ctx, mongo.IndexModel{
		Keys:    map[string]int{"code": 1},
		Options: options.Index().SetUnique(true),
	})
	if err != nil {
		return err
	}
	_, err = s.DB.Collection(ColMembers).Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys:    map[string]int{"circleCode": 1, "stravaId": 1},
			Options: options.Index().SetUnique(true),
		},
		{Keys: map[string]int{"circleCode": 1}},
		{Keys: map[string]int{"stravaId": 1}},
	})
	if err != nil {
		return err
	}
	_, err = s.DB.Collection(ColMonthlyStats).Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys:    map[string]int{"stravaId": 1, "month": 1},
			Options: options.Index().SetUnique(true),
		},
		{Keys: map[string]int{"stravaId": 1}},
		{Keys: map[string]int{"month": 1}},
	})
	return err
}

func (s *Store) Close(ctx context.Context) error { return s.Client.Disconnect(ctx) }
