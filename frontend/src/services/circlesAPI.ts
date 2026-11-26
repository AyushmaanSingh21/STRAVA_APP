import { getValidAccessToken, getStoredToken } from "./stravaAuth";

const API_URL =
  import.meta.env.VITE_API_URL || import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";

export type Metric = "distance" | "runs" | "time" | "days" | "streak";

export const METRIC_LABELS: Record<Metric, string> = {
  distance: "Distance",
  runs: "Runs",
  time: "Time",
  days: "Active days",
  streak: "Streak",
};

export const METRIC_UNITS: Record<Metric, string> = {
  distance: "km",
  runs: "",
  time: "min",
  days: "days",
  streak: "days",
};

async function authed(path: string, init: RequestInit = {}) {
  const token = await getValidAccessToken();
  if (!token) throw new Error("Not authenticated with Strava");
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(init.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

/** Current athlete id from the locally stored Strava token (for "you" highlighting). */
export const getMyStravaId = (): string | null => {
  try {
    const t = getStoredToken();
    const id = t?.athlete?.id;
    return id != null ? String(id) : null;
  } catch {
    return null;
  }
}

export interface MonthlyAggregate {
  month: string;
  distanceKm: number;
  runs: number;
  timeMin: number;
  elevationM: number;
  activeDays: number;
  streak: number;
}

/** Sync this month's aggregate. Resolves true on success, false on any failure. Never throws. */
export const syncMonthlyStat = async (agg: MonthlyAggregate): Promise<boolean> => {
  try {
    await authed("/stats/sync", { method: "POST", body: JSON.stringify(agg) });
    return true;
  } catch {
    return false; // best-effort: must never block render
  }
};

export const createCircle = (name: string) =>
  authed("/circles", { method: "POST", body: JSON.stringify({ name }) }) as Promise<{
    success: boolean; code: string; name: string; sharePath: string;
  }>;

export const joinCircle = (code: string) =>
  authed(`/circles/${encodeURIComponent(code)}/join`, { method: "POST", body: "{}" }) as Promise<{
    success: boolean; code: string; name: string; sharing: boolean;
  }>;

export interface LeaderboardEntry {
  stravaId: string;
  firstname: string;
  profile: string;
  value: number;
  hasData: boolean;
  updatedAt: string | null;
  rank: number;
}

export const getLeaderboard = (code: string, month?: string, metric?: Metric) => {
  const q = new URLSearchParams();
  if (month) q.set("month", month);
  if (metric) q.set("metric", metric);
  const qs = q.toString() ? `?${q.toString()}` : "";
  return fetch(`${API_URL}/circles/${encodeURIComponent(code)}/leaderboard${qs}`).then(async (res) => {
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
    return body as {
      success: boolean;
      circle: { code: string; name: string };
      month: string;
      metric: Metric;
      entries: LeaderboardEntry[];
    };
  });
};

export const getMyCircles = () =>
  authed("/circles/mine") as Promise<{
    success: boolean;
    circles: Array<{ code: string; name: string; members: number; sharing: boolean }>;
  }>;

export const updateMembership = (code: string, patch: { sharing: boolean } | { leave: true }) =>
  authed(`/circles/${encodeURIComponent(code)}/me`, { method: "PATCH", body: JSON.stringify(patch) });
