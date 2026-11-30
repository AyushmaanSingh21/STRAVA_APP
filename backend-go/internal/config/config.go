package config

import (
	"os"
	"strings"
)

// Config is the single source of runtime settings. Every value maps 1:1 to
// what the Node backend read from process.env — names are kept where possible
// (PORT, MONGODB_URI, GEMINI_API_KEY) so deploys can share env vars.
type Config struct {
	Port           string
	MongoURI       string
	GeminiAPIKey   string
	GeminiModel    string
	AllowedOrigins []string
	StravaClientID string
	// StravaClientSecret is server-only: never log it or send it to a client.
	StravaClientSecret string
	AppEnv             string // production keeps the dev dump disabled, like NODE_ENV in Node
}

func Load() *Config {
	cfg := &Config{
		Port:               getenv("PORT", "5000"),
		MongoURI:           getenv("MONGODB_URI", ""),
		GeminiAPIKey:       getenv("GEMINI_API_KEY", ""),
		GeminiModel:        getenv("GEMINI_MODEL", "gemini-2.5-flash"),
		StravaClientID:     getenv("STRAVA_CLIENT_ID", ""),
		StravaClientSecret: getenv("STRAVA_CLIENT_SECRET", ""),
		AppEnv:             getenv("APP_ENV", getenv("NODE_ENV", "development")),
	}

	// Comma-separated allowlist, e.g. https://runwrapped.me,http://localhost:8080
	// Empty means "allow all" — matching the old app.use(cors()) wide-open
	// behavior until every deploy sets ALLOWED_ORIGINS.
	for _, o := range strings.Split(getenv("ALLOWED_ORIGINS", ""), ",") {
		o = strings.TrimSpace(o)
		if o != "" {
			cfg.AllowedOrigins = append(cfg.AllowedOrigins, o)
		}
	}
	return cfg
}

// DevMode mirrors `process.env.NODE_ENV !== 'production'` in server.js.
func (c *Config) DevMode() bool { return c.AppEnv != "production" }

func getenv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
