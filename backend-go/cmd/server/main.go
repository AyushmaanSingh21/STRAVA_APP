package main

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/config"
	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/handlers"
	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/httpx"
	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/store"
	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/strava"
)

func main() {
	logger := slog.Default()
	cfg := config.Load()

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	st, err := store.Connect(ctx, cfg.MongoURI)
	if err != nil {
		// Same stance as server.js: log loudly but keep serving.
		logger.Error("MongoDB connection error", "err", err)
	} else {
		logger.Info("Connected to MongoDB", "db", st.DBName())
		if err := st.EnsureIndexes(ctx); err != nil {
			logger.Error("index setup failed", "err", err)
		}
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		json.NewEncoder(w).Encode(map[string]any{"ok": true})
	})

	oauth := strava.OAuth{ClientID: cfg.StravaClientID, ClientSecret: cfg.StravaClientSecret}
	if !oauth.Configured() {
		logger.Error("STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET not set: Strava login will not work")
	}
	mux.HandleFunc("POST /api/auth/strava/exchange", handlers.ExchangeToken(oauth, st))
	mux.HandleFunc("POST /api/auth/strava/refresh", handlers.RefreshToken(oauth))
	mux.HandleFunc("GET /api/users/count", handlers.CountUsers(st))
	mux.HandleFunc("GET /api/proxy/image", handlers.ProxyImage)
	if cfg.WebhookVerifyToken != "" {
		mux.HandleFunc("GET /api/strava/webhook", handlers.WebhookVerify(cfg.WebhookVerifyToken))
		mux.HandleFunc("POST /api/strava/webhook", handlers.WebhookEvent(st, cfg.WebhookSubscriptionID))
	} else {
		logger.Warn("STRAVA_WEBHOOK_VERIFY_TOKEN not set: deauthorize webhook is off")
	}

	// DEV DUMP (local dev only): real Strava-shaped data from
	// strava-data-dump.json for the frontend's `?dump` mode.
	if cfg.DevMode() {
		mux.HandleFunc("GET /api/dev/dump", func(w http.ResponseWriter, _ *http.Request) {
			raw, err := os.ReadFile(filepath.Join(".", "strava-data-dump.json"))
			if err != nil {
				logger.Error("Error serving dev dump", "err", err)
				httpx.Error(w, http.StatusInternalServerError, "Failed to load dev dump")
				return
			}
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.Header().Set("Cache-Control", "no-store")
			_, _ = w.Write(raw)
		})
	}

	var root http.Handler = mux
	root = httpx.RateLimit(root)
	root = httpx.CORS(cfg.AllowedOrigins, root)
	root = httpx.SecurityHeaders(root)
	root = httpx.RequestLogger(logger, root)
	root = httpx.Recover(logger, root)

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           root,
		ReadHeaderTimeout: 5 * time.Second,
	}

	go func() {
		logger.Info("Server listening on port " + cfg.Port)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("listen failed", "err", err)
			os.Exit(1)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	<-stop
	logger.Info("shutting down")

	shutCtx, shutCancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer shutCancel()
	if err := srv.Shutdown(shutCtx); err != nil {
		logger.Error("shutdown error", "err", err)
	}
	if st != nil {
		st.Close(shutCtx)
	}
}
