// roast.go ports routes/roast.js + controllers/roastController.js:
// POST /api/roast/generate (fetch athlete/stats/activities, analyze, roast
// via Gemini) and POST /api/roast/chat (coach chat about runner's data).
package handlers

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"os"
	"sort"
	"time"

	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/gemini"
	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/httpx"
	"github.com/AyushmaanSingh21/STRAVA_APP/backend-go/internal/strava"
)

func roastClient() *gemini.Client {
	key := os.Getenv("GEMINI_API_KEY")
	if key == "" {
		return nil
	}
	model := os.Getenv("GEMINI_MODEL")
	if model == "" {
		model = "gemini-2.5-flash"
	}
	return gemini.New(key, model)
}

// isRunActivity mirrors the run-only contract with the frontend
// utils/activityTypes.ts: Run/TrailRun/VirtualRun count, everything else
// (Walk/Ride/Hike/Swim) never does.
func isRun(a *strava.Activity) bool {
	t := a.Type
	if t == "" {
		t = a.SportType
	}
	return t == "Run" || t == "TrailRun" || t == "VirtualRun"
}

// analysis is the stats payload of /api/roast/generate. Node emits EVERY
// field (zeros included) when there are runs, and ONLY
// {totalActivities, message} when there are none — MarshalJSON reproduces
// both shapes exactly (no omitempty: a 0 must reach the frontend/Gemini as 0).
type analysis struct {
	TotalActivities  int      `json:"totalActivities"`
	Message          string   `json:"-"` // only emitted for the no-runs shape, see MarshalJSON
	TotalDistance    float64  `json:"totalDistance"`
	TotalTime        float64  `json:"totalTime"`
	AvgDistance      float64  `json:"avgDistance"`
	AvgPace          string   `json:"avgPace"`
	FastestPace      string   `json:"fastestPace"`
	SlowestPace      string   `json:"slowestPace"`
	PaceVariance     float64  `json:"paceVariance"`
	LongestRun       float64  `json:"longestRun"`
	ShortestRun      float64  `json:"shortestRun"`
	ShortRuns        int      `json:"shortRuns"`
	MediumRuns       int      `json:"mediumRuns"`
	LongRuns         int      `json:"longRuns"`
	LastWeekRuns     int      `json:"lastWeekRuns"`
	LastMonthRuns    int      `json:"lastMonthRuns"`
	MorningRuns      int      `json:"morningRuns"`
	EveningRuns      int      `json:"eveningRuns"`
	TotalElevation   int      `json:"totalElevation"`
	AvgElevation     int      `json:"avgElevation"`
	FlatRuns         int      `json:"flatRuns"`
	ConsistencyScore int      `json:"consistencyScore"`
	Insights         []string `json:"insights"`
}

func (a analysis) MarshalJSON() ([]byte, error) {
	if a.TotalActivities == 0 && a.Message != "" {
		return json.Marshal(struct {
			TotalActivities int    `json:"totalActivities"`
			Message         string `json:"message"`
		}{0, a.Message})
	}
	type plain analysis // drops the method set → no recursion
	return json.Marshal(plain(a))
}

// GenerateRoast is POST /api/roast/generate — public-by-token-body (same as
// Node: reads accessToken right out of the body).
func GenerateRoast(w http.ResponseWriter, r *http.Request) {
	var body struct {
		AccessToken string `json:"accessToken"`
	}
	if !httpx.DecodeBody(w, r, &body) {
		return
	}
	if body.AccessToken == "" {
		httpx.Error(w, http.StatusBadRequest, "Access token required")
		return
	}

	athlete, acts, err := fetchStravaBundle(r.Context(), body.AccessToken)
	if err != nil {
		logger.Error("[ROAST] Error generating roast", "err", err)
		httpx.JSON(w, http.StatusInternalServerError, map[string]any{
			"error": "Failed to generate roast", "message": err.Error(),
		})
		return
	}

	analysis := analyzeRunningData(acts)

	client := roastClient()
	if client == nil {
		logger.Error("[ROAST] GEMINI_API_KEY missing")
		httpx.JSON(w, http.StatusInternalServerError, map[string]any{
			"error": "Failed to generate roast", "message": "gemini key not configured",
		})
		return
	}

	// Prompt assembled exactly like Node: system prompt + analysis JSON.
	analysisJSON := prettyJSON(analysis)
	prompt := fmt.Sprintf(`%s

USER DATA TO ROAST:

Name: %s
%s

Generate a funny, witty roast based on this data. Remember: be honest but not mean, funny but constructive.`,
		gemini.ROAST_SYSTEM_PROMPT, athlete.Firstname, analysisJSON)

	logger.Info("[ROAST] Generating roast with Gemini...")
	roastText, err := client.Generate(r.Context(), prompt)
	if err != nil {
		logger.Error("[ROAST] Gemini failed", "err", err)
		httpx.JSON(w, http.StatusInternalServerError, map[string]any{
			"error": "Failed to generate roast", "message": err.Error(),
		})
		return
	}
	logger.Info("[ROAST] Roast text", "text", roastText)

	location := athlete.City
	if athlete.State != "" && location != "" {
		location += ", "
	}
	location += athlete.State

	httpx.JSON(w, http.StatusOK, map[string]any{
		"success": true,
		"roast":   roastText,
		"stats":   analysis,
		"athlete": map[string]any{
			"name":     athlete.Firstname + " " + athlete.Lastname,
			"photo":    athlete.Profile,
			"location": location,
		},
	})
}

// ChatWithAI is POST /api/roast/chat — coach chat over the user's stats.
func ChatWithAI(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Message             string `json:"message"`
		ConversationHistory []struct {
			Role    string `json:"role"`
			Content string `json:"content"`
		} `json:"conversationHistory"`
		UserData any `json:"userData"`
	}
	if !httpx.DecodeBody(w, r, &body) {
		return
	}
	if body.Message == "" {
		httpx.Error(w, http.StatusBadRequest, "Message required")
		return
	}
	client := roastClient()
	if client == nil {
		logger.Error("[CHAT] Gemini failed — key missing")
		httpx.JSON(w, http.StatusInternalServerError, map[string]any{
			"error": "Failed to process chat", "message": "gemini key not configured",
		})
		return
	}

	history := ""
	for i, m := range body.ConversationHistory {
		if i > 0 {
			history += "\n"
		}
		history += fmt.Sprintf("%s: %s", m.Role, m.Content)
	}

	prompt := fmt.Sprintf(`%s

USER'S RUNNING DATA:
%s

CONVERSATION HISTORY:
%s

USER'S CURRENT MESSAGE: %s

Respond helpfully, providing specific advice based on their data. Be encouraging but honest. Keep responses concise (2-3 paragraphs max). Use their actual stats when relevant.`,
		gemini.ChatSystemPrompt, prettyJSON(body.UserData), history, body.Message)

	response, err := client.Generate(r.Context(), prompt)
	if err != nil {
		logger.Error("[CHAT] Error", "err", err)
		httpx.JSON(w, http.StatusInternalServerError, map[string]any{
			"error": "Failed to process chat", "message": err.Error(),
		})
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"success": true, "response": response})
}

// fetchStravaBundle does the 3 sequential authorised Strava calls from
// generateRoast (athlete, /athletes/{id}/stats, /athlete/activities).
// The stats payload is fetched for parity but unused by the analysis, exactly
// like the Node controller (analyzeRunningData ignores it).
func fetchStravaBundle(ctx context.Context, token string) (*strava.Athlete, []*strava.Activity, error) {
	athlete, err := strava.GetAthlete(ctx, token)
	if err != nil {
		return nil, nil, err
	}

	stats, err := strava.GetAthleteStats(ctx, token, athlete.ID)
	if err != nil {
		return nil, nil, err
	}

	acts, err := strava.ListActivities(ctx, token, 100)
	if err != nil {
		return nil, nil, err
	}
	_ = stats
	return athlete, acts, nil
}

// analyzeRunningData ports the exact math from roastController.
func analyzeRunningData(acts []*strava.Activity) analysis {
	return analyzeRunningDataAt(acts, time.Now())
}

// analyzeRunningDataAt is analyzeRunningData with an injected clock, so the
// "last 7/30 days" counts are deterministic in tests.
func analyzeRunningDataAt(acts []*strava.Activity, now time.Time) analysis {
	var runs []*strava.Activity
	for _, a := range acts {
		if isRun(a) {
			runs = append(runs, a)
		}
	}
	if len(runs) == 0 {
		return analysis{TotalActivities: 0, Message: "No running data found. Go run first!"}
	}

	totalDistance := 0.0 // km
	totalTime := 0.0     // hours
	for _, ru := range runs {
		totalDistance += ru.Distance / 1000
		totalTime += ru.MovingTime / 3600
	}
	avgDistance := totalDistance / float64(len(runs))

	// Pace analysis: min/km, sane window (0,20).
	paces := []float64{}
	for _, ru := range runs {
		min := ru.MovingTime / 60
		km := ru.Distance / 1000
		if km > 0 {
			p := min / km
			if p > 0 && p < 20 {
				paces = append(paces, p)
			}
		}
	}
	avgPace := mean(paces)
	minPace, maxPace := minMax(paces)
	paceVariance := maxPace - minPace

	// Distance buckets.
	distances := make([]float64, len(runs))
	for i, ru := range runs {
		distances[i] = ru.Distance / 1000
	}
	longestRun := maxF(distances)
	shortestRun := minF(distances)
	shortRuns, mediumRuns, longRuns := 0, 0, 0
	for _, d := range distances {
		if d < 5 {
			shortRuns++
		} else if d < 10 {
			mediumRuns++
		} else {
			longRuns++
		}
	}

	// Frequency analysis.
	lastWeekRuns, lastMonthRuns := 0, 0
	for _, ru := range runs {
		t, err := time.Parse(time.RFC3339, ru.StartDateLocal)
		if err != nil {
			continue
		}
		days := now.Sub(t).Seconds() / 86400
		if days <= 7 {
			lastWeekRuns++
		}
		if days <= 30 {
			lastMonthRuns++
		}
	}

	// Time-of-day bins on local wall-clock hours.
	morningRuns, eveningRuns := 0, 0
	for _, ru := range runs {
		t, err := parseJSDate(ru.StartDateLocal)
		if err != nil {
			continue
		}
		h := t.Hour()
		if h >= 5 && h < 12 {
			morningRuns++
		}
		if h >= 17 && h < 22 {
			eveningRuns++
		}
	}

	// Elevation.
	totalElevation, flatRuns := 0.0, 0
	for _, ru := range runs {
		totalElevation += ru.TotalElevationGain
		if ru.TotalElevationGain < 50 {
			flatRuns++
		}
	}
	avgElevation := totalElevation / float64(len(runs))

	consistencyScore := calculateConsistencyScore(runs)

	return analysis{
		TotalActivities:  len(runs),
		TotalDistance:    round10(totalDistance),
		TotalTime:        round10(totalTime),
		AvgDistance:      round10(avgDistance),
		AvgPace:          formatPace(avgPace),
		FastestPace:      formatPace(minPace),
		SlowestPace:      formatPace(maxPace),
		PaceVariance:     round10(paceVariance),
		LongestRun:       round10(longestRun),
		ShortestRun:      round10(shortestRun),
		ShortRuns:        shortRuns,
		MediumRuns:       mediumRuns,
		LongRuns:         longRuns,
		LastWeekRuns:     lastWeekRuns,
		LastMonthRuns:    lastMonthRuns,
		MorningRuns:      morningRuns,
		EveningRuns:      eveningRuns,
		TotalElevation:   int(math.Round(totalElevation)),
		AvgElevation:     int(math.Round(avgElevation)),
		FlatRuns:         flatRuns,
		ConsistencyScore: consistencyScore,
		Insights:         generateInsights(avgDistance, paceVariance, consistencyScore),
	}
}

func calculateConsistencyScore(runs []*strava.Activity) int {
	if len(runs) < 5 {
		return 3
	}
	dates := make([]time.Time, 0, len(runs))
	for _, ru := range runs {
		t, err := parseJSDate(ru.StartDateLocal)
		if err != nil {
			continue
		}
		dates = append(dates, t)
	}
	sort.Slice(dates, func(i, j int) bool { return dates[i].Before(dates[j]) })
	gaps := make([]float64, 0, len(dates)-1)
	for i := 1; i < len(dates); i++ {
		gaps = append(gaps, dates[i].Sub(dates[i-1]).Seconds()/86400)
	}
	avgGap := mean(gaps)
	variance := 0.0
	for _, g := range gaps {
		variance += (g - avgGap) * (g - avgGap)
	}
	variance = math.Sqrt(variance / float64(len(gaps))) // JS population stddev
	score := 10 - math.Min(variance/2, 7)
	return int(math.Round(clamp(score, 1, 10)))
}

func generateInsights(avgDistance, paceVariance float64, consistencyScore int) []string {
	insights := []string{}
	if avgDistance < 5 {
		insights = append(insights, "Prefers short runs")
	}
	if avgDistance > 15 {
		insights = append(insights, "Distance enthusiast")
	}
	if paceVariance > 2 {
		insights = append(insights, "Inconsistent pacing")
	}
	if consistencyScore < 5 {
		insights = append(insights, "Sporadic training schedule")
	}
	if consistencyScore > 8 {
		insights = append(insights, "Very consistent runner")
	}
	return insights
}

func formatPace(pace float64) string {
	minutes := int(pace)
	seconds := int(math.Round((pace - float64(minutes)) * 60))
	if seconds >= 60 { // JS Math.round can wrap; Node had the same int caveat
		minutes++
		seconds -= 60
	}
	return fmt.Sprintf("%d:%02d", minutes, seconds)
}

// ---- small helpers ----

func mean(v []float64) float64 {
	if len(v) == 0 {
		return 0
	}
	s := 0.0
	for _, x := range v {
		s += x
	}
	return s / float64(len(v))
}

func minMax(v []float64) (float64, float64) {
	if len(v) == 0 {
		return 0, 0
	}
	lo, hi := v[0], v[0]
	for _, x := range v[1:] {
		if x < lo {
			lo = x
		}
		if x > hi {
			hi = x
		}
	}
	return lo, hi
}

func minF(v []float64) float64 { lo, _ := minMax(v); return lo }
func maxF(v []float64) float64 { _, hi := minMax(v); return hi }

func round10(v float64) float64 { return math.Round(v*10) / 10 }

func clamp(v, lo, hi float64) float64 {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

func parseJSDate(s string) (time.Time, error) {
	// JS new Date(iso) treats the instant identically, and .getHours() reads
	// the LOCAL hour of that instant. time.Parse keeps the ISO string's own
	// zone (UTC for "Z"-suffixed Strava strings), so convert to the machine's
	// local zone here — making t.Hour() equivalent to getHours() for every
	// caller (time bins) while instant math (gaps, weekly filters) stays
	// zone-independent.
	layout := "2006-01-02T15:04:05Z07:00"
	parsed, err := time.Parse(layout, s)
	if err != nil {
		return time.Time{}, err
	}
	return parsed.Local(), nil
}

func prettyJSON(v any) string {
	b, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return "{}"
	}
	return string(b)
}

func orDefault(v, fallback string) string {
	if v != "" {
		return v
	}
	return fallback
}
