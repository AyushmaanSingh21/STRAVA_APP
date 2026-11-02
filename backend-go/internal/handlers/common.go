package handlers

import (
	"context"
	"log/slog"
	"time"
)

// logger mirrors the console.error lines in each Node controller endpoint.
var logger = slog.Default()

// reqCtx is the per-request Mongo timeout, matching Mongo Atlas's default
// serverSelectionTimeoutMS of 10s used implicitly by the Node app.
func reqCtx() (context.Context, context.CancelFunc) {
	return context.WithTimeout(context.Background(), 10*time.Second)
}
