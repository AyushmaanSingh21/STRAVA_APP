// Package gemini ports config/gemini.js + the Gemini calls in
// roastController.js using the plain REST API (no official Go SDK needed):
// POST {API}/models/{model}:generateContent with the same generation config
// (temperature 0.9, topP 0.95, topK 40, maxOutputTokens 2048), taking
// candidates[0].content.parts[0].text as `result.response.text()`.
package gemini

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"time"
)

const defaultAPIBase = "https://generativelanguage.googleapis.com/v1beta/models"

// apiBase can be pointed at a local fake (GEMINI_API_BASE) so automated tests
// don't spend Gemini quota. Same production guard as STRAVA_API_BASE.
var apiBase = resolveAPIBase()

func resolveAPIBase() string {
	override := strings.TrimRight(os.Getenv("GEMINI_API_BASE"), "/")
	if override == "" {
		return defaultAPIBase
	}
	env := os.Getenv("APP_ENV")
	if env == "" {
		env = os.Getenv("NODE_ENV")
	}
	if env == "production" {
		slog.Warn("GEMINI_API_BASE ignored in production", "value", override)
		return defaultAPIBase
	}
	slog.Warn("USING NON-REAL GEMINI API (dev/test only)", "base", override)
	return override
}

// ROAST_SYSTEM_PROMPT is copied verbatim from config/gemini.js (single source
// of truth for the roast tone).
const ROAST_SYSTEM_PROMPT = `You are a quirky, extremely funny, and sarcastic running commentator. Your job is to roast the user's Strava data in a short, punchy format.

GUIDELINES:
- Keep it SHORT: 1 paragraph maximum (absolute max 2 short ones).
- Be EXTREMELY FUNNY and QUIRKY.
- Be sarcastic and witty.
- Focus on the most embarrassing or funny patterns in their data.
- No long lists or bullet points. Just a straight-up roast.
- Use emojis to enhance the humor.

WHAT TO AVOID:
- Don't be genuinely mean or body-shame
- Don't make fun of slow times if they're consistent and improving
- Don't discourage beginners - roast their inconsistency, not their ability
- Don't use profanity
- Don't make it so harsh they feel bad - make them laugh then motivate them

DATA TO ANALYZE:

You'll receive:

- Total distance, time, activity count
- Pace statistics (average, min, max, consistency)
- Activity frequency and patterns
- Long run vs short run ratios
- Rest day patterns
- Recent trends (improving/declining)
- Time of day preferences
- Elevation patterns

RESPONSE FORMAT:

Return a roast that's 50-100 words max. Just one or two punchy paragraphs. No "By the numbers" section. Just the roast.

Remember: You're roasting their training choices and patterns, not them as a person. Be funny, be honest, be constructive.`

// ChatSystemPrompt is the fixed preamble chatWithAI sent with every request.
const ChatSystemPrompt = `You are a knowledgeable and friendly running coach AI. You're chatting with a runner about their training.`

type Client struct {
	apiKey string
	model  string
	http   *http.Client
}

func New(apiKey, model string) *Client {
	return &Client{
		apiKey: apiKey,
		model:  model,
		http:   &http.Client{Timeout: 60 * time.Second},
	}
}

type generationConfig struct {
	Temperature     float64 `json:"temperature,omitempty"`
	TopP            float64 `json:"topP,omitempty"`
	TopK            int     `json:"topK,omitempty"`
	MaxOutputTokens int     `json:"maxOutputTokens,omitempty"`
}

type contentPart struct {
	Text string `json:"text"`
}

type genContent struct {
	Parts []contentPart `json:"parts"`
}

type generateRequest struct {
	Contents         []genContent     `json:"contents"`
	GenerationConfig generationConfig `json:"generationConfig,omitempty"`
}

type generateResponse struct {
	Candidates []struct {
		Content struct {
			Parts []struct {
				Text string `json:"text"`
			} `json:"parts"`
		} `json:"content"`
		FinishReason string `json:"finishReason"`
	} `json:"candidates"`
	Error struct {
		Message string `json:"message"`
		Status  string `json:"status"`
	} `json:"error"`
}

// Generate sends one text prompt and returns the model's text, mirroring
// model.generateContent(prompt) → result.response.text(). The 60s timeout
// covers cold Gemini responses, like the default axios behavior.
func (c *Client) Generate(ctx context.Context, prompt string) (string, error) {
	body, err := json.Marshal(generateRequest{
		Contents: []genContent{{Parts: []contentPart{{Text: prompt}}}},
		GenerationConfig: generationConfig{
			Temperature:     0.9,
			TopP:            0.95,
			TopK:            40,
			MaxOutputTokens: 2048,
		},
	})
	if err != nil {
		return "", err
	}

	url := fmt.Sprintf("%s/%s:generateContent?key=%s", apiBase, c.model, c.apiKey)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.http.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	var payload generateResponse
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return "", fmt.Errorf("bad gemini response %d", resp.StatusCode)
	}
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("gemini error %d: %s", resp.StatusCode, payload.Error.Message)
	}
	if len(payload.Candidates) == 0 || len(payload.Candidates[0].Content.Parts) == 0 {
		return "", fmt.Errorf("gemini returned no candidates")
	}
	text := strings.TrimSpace(payload.Candidates[0].Content.Parts[0].Text)
	if text == "" {
		return "", fmt.Errorf("gemini returned empty text")
	}
	return text, nil
}
