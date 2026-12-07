/**
 * Strava API client. Runs only: every activity list is filtered to runs and
 * trimmed to the few fields the cards use before anything else sees it. No
 * GPS routes, no rides/walks/swims, no private notes.
 *
 * Results are cached in sessionStorage for 30 minutes (gone when the tab
 * closes) so Race Mode → card board → recap doesn't re-spend Strava's
 * per-app daily request limit.
 */

import { getValidAccessToken } from "./stravaAuth";
import { isRunActivity } from "../utils/activityTypes";

const BASE_URL = "https://www.strava.com/api/v3";
const CACHE_PREFIX = "rw_cache:";
const CACHE_MS = 30 * 60 * 1000;

/** The only activity fields the app reads. Everything else is dropped. */
const RUN_FIELDS = [
  "id", "name", "type", "sport_type", "distance", "moving_time",
  "total_elevation_gain", "average_speed", "average_heartrate",
  "average_cadence", "calories", "kilojoules", "start_date", "start_date_local",
];

const trimRun = (a) => {
  const out = {};
  for (const k of RUN_FIELDS) if (a[k] !== undefined) out[k] = a[k];
  return out;
};

const cacheGet = (key) => {
  try {
    const raw = sessionStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return undefined;
    const { t, v } = JSON.parse(raw);
    return Date.now() - t < CACHE_MS ? v : undefined;
  } catch {
    return undefined;
  }
};

const cacheSet = (key, v) => {
  try {
    sessionStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ t: Date.now(), v }));
  } catch {
    /* storage full or blocked: just don't cache */
  }
};

/** Drop every cached Strava response (called on logout). */
export const clearStravaCache = () => {
  try {
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith(CACHE_PREFIX))
      .forEach((k) => sessionStorage.removeItem(k));
  } catch {
    /* ignore */
  }
};

/** Authenticated GET. Returns JSON, or null on any failure. */
const authGet = async (path) => {
  try {
    const token = await getValidAccessToken();
    if (!token) return null;
    const response = await fetch(`${BASE_URL}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      console.error("Strava API error", response.status);
      return null;
    }
    return await response.json();
  } catch (error) {
    console.error("Strava API request failed", error);
    return null;
  }
};

/** The signed-in athlete: name, username, photo. Nothing else is kept. */
export const getAthleteProfile = async () => {
  const hit = cacheGet("athlete");
  if (hit) return hit;
  const a = await authGet("/athlete");
  if (!a) return null;
  const prof = {
    id: a.id,
    firstname: a.firstname,
    lastname: a.lastname,
    username: a.username,
    profile: a.profile,
    profile_medium: a.profile_medium,
  };
  cacheSet("athlete", prof);
  return prof;
};

/**
 * Runs inside a time window, all pages. Returns null if any page fails, so a
 * Strava hiccup can never show up as smaller totals than the truth.
 * @param {number} afterSec unix seconds
 * @param {number} beforeSec unix seconds
 */
export const getActivitiesByRange = async (afterSec, beforeSec) => {
  const after = Math.floor(afterSec);
  const before = Math.ceil(beforeSec);
  const key = `runs:${after}:${before}`;
  const hit = cacheGet(key);
  if (hit) return hit;

  const perPage = 200; // Strava's max
  let runs = [];
  for (let page = 1; page <= 20; page++) {
    const params = new URLSearchParams({
      after: String(after),
      before: String(before),
      page: String(page),
      per_page: String(perPage),
    });
    const batch = await authGet(`/athlete/activities?${params.toString()}`);
    if (!Array.isArray(batch)) return null;
    runs = runs.concat(batch.filter(isRunActivity).map(trimRun));
    if (batch.length < perPage) break;
  }
  cacheSet(key, runs);
  return runs;
};

/** All runs in a calendar year. */
export const getAllActivities = async (year) => {
  const start = Date.UTC(year, 0, 1) / 1000;
  const end = Date.UTC(year, 11, 31, 23, 59, 59) / 1000;
  return getActivitiesByRange(start, end);
};
