// endpoints.go: the rest of the Strava REST surface used by
// roastController.js — GET /athletes/{id}/stats and
// GET /athlete/activities (per_page). Same auth + timeout pattern as
// GetAthlete.
package strava

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"time"
)

// Activity mirrors the activity fields consumed by the roast analysis.
type Activity struct {
	Type               string  `json:"type"`
	SportType          string  `json:"sport_type"`
	Distance           float64 `json:"distance"`
	MovingTime         float64 `json:"moving_time"`
	StartDateLocal     string  `json:"start_date_local"`
	TotalElevationGain float64 `json:"total_elevation_gain"`
}

// GetAthleteStats calls GET /api/v3/athletes/{id}/stats with the given token.
// The payload is intentionally opaque (map) — the Node controller fetched it
// and never consumed it.
func GetAthleteStats(ctx context.Context, token string, athleteID int64) (map[string]any, error) {
	reqCtx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()

	endpoint := fmt.Sprintf("%s/athletes/%d/stats", APIBaseURL, athleteID)
	body, err := getJSON(reqCtx, endpoint, token)
	if err != nil {
		return nil, err
	}
	var out map[string]any
	if err := json.Unmarshal(body, &out); err != nil {
		return nil, err
	}
	return out, nil
}

// ListActivities calls GET /api/v3/athlete/activities with per_page (the Node
// code fetched the last 100).
func ListActivities(ctx context.Context, token string, perPage int) ([]*Activity, error) {
	reqCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()

	endpoint := fmt.Sprintf("%s/athlete/activities?per_page=%s", APIBaseURL, url.QueryEscape(strconv.Itoa(perPage)))
	body, err := getJSON(reqCtx, endpoint, token)
	if err != nil {
		return nil, err
	}
	var out []*Activity
	if err := json.Unmarshal(body, &out); err != nil {
		return nil, err
	}
	return out, nil
}

// getJSON performs the authenticated GET and returns the raw response bytes.
func getJSON(ctx context.Context, endpoint, token string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, &StatusError{Err: err}
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 2048))
		return nil, &StatusError{Code: resp.StatusCode, Body: string(body)}
	}
	return io.ReadAll(io.LimitReader(resp.Body, 4<<20))
}
