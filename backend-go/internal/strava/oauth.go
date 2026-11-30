package strava

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// OAuth holds the app credentials. The secret stays on the server: it must
// never reach a response body, a log line or the frontend bundle.
type OAuth struct {
	ClientID     string
	ClientSecret string
}

// Configured reports whether logins can work at all.
func (o OAuth) Configured() bool { return o.ClientID != "" && o.ClientSecret != "" }

// Token is Strava's token response. Athlete is only present on an exchange and
// is passed through untouched (its id is a JSON number).
type Token struct {
	AccessToken  string          `json:"access_token"`
	RefreshToken string          `json:"refresh_token"`
	ExpiresAt    int64           `json:"expires_at"`
	Athlete      json.RawMessage `json:"athlete,omitempty"`
}

var (
	// ErrGrantRejected: this user's code or refresh token is bad. Sign in again.
	ErrGrantRejected = errors.New("strava rejected the code or refresh token")
	// ErrAppRejected: Strava rejected OUR client id/secret. A server problem,
	// so callers must not treat it as the user being signed out.
	ErrAppRejected = errors.New("strava rejected the app credentials")
)

// Exchange swaps an authorization code for tokens.
func (o OAuth) Exchange(ctx context.Context, code string) (*Token, error) {
	return o.post(ctx, url.Values{"grant_type": {"authorization_code"}, "code": {code}})
}

// Refresh swaps a refresh token for a fresh access token.
func (o OAuth) Refresh(ctx context.Context, refreshToken string) (*Token, error) {
	return o.post(ctx, url.Values{"grant_type": {"refresh_token"}, "refresh_token": {refreshToken}})
}

func (o OAuth) post(ctx context.Context, form url.Values) (*Token, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	form.Set("client_id", o.ClientID)
	form.Set("client_secret", o.ClientSecret)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, APIBaseURL+"/oauth/token", strings.NewReader(form.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("strava token request: %w", err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, fmt.Errorf("strava token response: %w", err)
	}

	if resp.StatusCode == http.StatusBadRequest || resp.StatusCode == http.StatusUnauthorized {
		var e struct {
			Errors []struct {
				Resource string `json:"resource"`
			} `json:"errors"`
		}
		_ = json.Unmarshal(body, &e)
		for _, x := range e.Errors {
			if x.Resource == "Application" {
				return nil, ErrAppRejected
			}
		}
		return nil, ErrGrantRejected
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("strava token status %d", resp.StatusCode)
	}

	var t Token
	if err := json.Unmarshal(body, &t); err != nil {
		return nil, fmt.Errorf("strava token body: %w", err)
	}
	if t.AccessToken == "" || t.RefreshToken == "" {
		return nil, errors.New("strava token response without tokens")
	}
	return &t, nil
}
