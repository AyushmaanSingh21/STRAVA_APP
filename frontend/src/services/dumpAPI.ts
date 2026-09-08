/**
 * Dump mode for local UI development against real Strava-shaped data.
 * Activate with ?dump (e.g. http://localhost:8080/recap?dump).
 * Served by the backend dev endpoint GET /api/dev/dump (non-production only).
 * Like ?mock, the flag persists in sessionStorage across in-app navigation.
 * Use ?dump=off to clear it. Never writes anything — read-only by design.
 */

const API_URL = import.meta.env.VITE_API_URL || import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";

export const isDumpMode = (): boolean => {
  if (typeof window === "undefined") return false;
  const param = new URLSearchParams(window.location.search).get("dump");
  if (param !== null) {
    if (param === "off") {
      sessionStorage.removeItem("dump_mode");
      return false;
    }
    sessionStorage.setItem("dump_mode", "1");
    return true;
  }
  return sessionStorage.getItem("dump_mode") === "1";
};

export interface DumpData {
  profile: any;
  activities: any[];
}

export const getDumpData = async (): Promise<DumpData | null> => {
  try {
    const res = await fetch(`${API_URL}/api/dev/dump`);
    if (!res.ok) return null;
    const data = await res.json();
    return { profile: data.profile ?? null, activities: data.activities ?? [] };
  } catch {
    return null;
  }
};
