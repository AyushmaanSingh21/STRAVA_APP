/**
 * Strava OAuth in the browser.
 *
 * The client secret lives on the backend only. The browser gets a one-time
 * `code` from Strava and asks our backend to swap it for tokens:
 *   initiateStravaLogin() -> Strava -> /callback?code&state
 *   handleStravaCallback() -> POST /api/auth/strava/exchange
 *   expired token          -> POST /api/auth/strava/refresh
 */

const CLIENT_ID = import.meta.env.VITE_STRAVA_CLIENT_ID; // public by design
const REDIRECT_URI = import.meta.env.VITE_REDIRECT_URI;
const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";

const AUTH_URL = "https://www.strava.com/oauth/authorize";
// Least we need: basic profile + your activities (incl. private runs, so
// totals are right). No profile:read_all (weight, zones), no write access.
const SCOPES = "read,activity:read_all";

const STORAGE_KEY = "strava_auth";
const STATE_KEY = "strava_oauth_state";

const storeToken = (tokenData) => {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token,
      expires_at: tokenData.expires_at, // Unix timestamp (seconds)
      athlete: tokenData.athlete ?? null,
    })
  );
};

/**
 * Read auth tokens from localStorage
 * @returns {{ access_token: string, refresh_token: string, expires_at: number, athlete?: any } | null}
 */
export const getStoredToken = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (error) {
    console.error("Failed to parse stored Strava token", error);
    return null;
  }
};

/** Forget this athlete: token, nav name/photo, cached runs, old roast cache. */
export const logout = () => {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem("strava_profile");
  localStorage.removeItem("strava_roast_data");
  try {
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith("rw_cache:"))
      .forEach((k) => sessionStorage.removeItem(k));
  } catch {
    /* ignore */
  }
};

/** POST JSON to our backend. Throws on network failure; never throws on status. */
const post = async (path, payload) => {
  const response = await fetch(`${BACKEND_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
};

/** Send the user to Strava, remembering a one-time state to check on return. */
export const initiateStravaLogin = () => {
  const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0")
  ).join("");
  sessionStorage.setItem(STATE_KEY, state);
  const params = new URLSearchParams({
    client_id: String(CLIENT_ID ?? ""),
    response_type: "code",
    redirect_uri: String(REDIRECT_URI ?? ""),
    scope: SCOPES,
    approval_prompt: "auto",
    state,
  });
  window.location.assign(`${AUTH_URL}?${params.toString()}`);
};

const exchange = async (code, state) => {
  const expected = sessionStorage.getItem(STATE_KEY);
  sessionStorage.removeItem(STATE_KEY);
  // A callback this tab didn't start could sign the user into someone else's
  // account (login CSRF), so it is refused.
  if (!expected || expected !== state) {
    return { ok: false, error: "That login link expired. Please connect again." };
  }
  try {
    const { ok, status, data } = await post("/api/auth/strava/exchange", { code });
    if (!ok || !data.access_token) {
      return {
        ok: false,
        error:
          status === 401
            ? "Strava didn't accept that login. Please connect again."
            : "We couldn't reach Strava just now. Please try again in a minute.",
      };
    }
    storeToken(data);
    if (data.athlete) {
      // The nav and Hub read the signed-in name and photo from here.
      const { firstname, lastname, username, profile } = data.athlete;
      localStorage.setItem("strava_profile", JSON.stringify({ firstname, lastname, username, profile }));
      // Our server keeps only your Strava id and login dates.
      post("/api/users/track", { stravaId: data.athlete.id }).catch((err) => console.error("Failed to track user:", err));
    }
    return { ok: true };
  } catch (error) {
    console.error("Strava login failed", error);
    return { ok: false, error: "We couldn't reach our server. Check your connection and try again." };
  }
};

let pendingLogin = null;

/**
 * Finish the login. A code works once, so repeat calls for it share a result.
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
export const handleStravaCallback = (code, state) => {
  if (pendingLogin?.code !== code) pendingLogin = { code, result: exchange(code, state) };
  return pendingLogin.result;
};

const refresh = async () => {
  const token = getStoredToken();
  if (!token?.refresh_token) return null;
  try {
    const { ok, status, data } = await post("/api/auth/strava/refresh", {
      refreshToken: token.refresh_token,
    });
    if (ok && data.access_token) {
      storeToken({ ...data, refresh_token: data.refresh_token ?? token.refresh_token, athlete: token.athlete });
      return data.access_token;
    }
    // Only Strava rejecting this session signs the user out. An outage doesn't.
    if (status === 401) logout();
    console.error("Strava token refresh failed", status);
    return null;
  } catch (error) {
    console.error("Error refreshing Strava token", error);
    return null;
  }
};

let refreshing = null;

/** Strava rotates refresh tokens, so concurrent callers share one refresh. */
const refreshAccessToken = () => {
  refreshing ??= refresh().finally(() => {
    refreshing = null;
  });
  return refreshing;
};

/**
 * Get a valid access token, refreshing if necessary
 * @returns {Promise<string|null>}
 */
export const getValidAccessToken = async () => {
  const token = getStoredToken();
  if (!token?.access_token) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (token.expires_at > nowSec + 30) return token.access_token;
  return refreshAccessToken();
};

/** @returns {Promise<boolean>} true if a valid token is available */
export const isAuthenticated = async () => Boolean(await getValidAccessToken());

export default {
  initiateStravaLogin,
  handleStravaCallback,
  getStoredToken,
  isAuthenticated,
  logout,
  getValidAccessToken,
};
