import { isRunActivity } from "./activityTypes";

/** "2025-11" for a Date */
export const toMonthKey = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/** Local-midnight bounds of a month key, as unix seconds for the Strava API */
export const monthBounds = (monthKey: string): { after: number; before: number } => {
  const [y, m] = monthKey.split("-").map(Number);
  const after = new Date(y, m - 1, 1, 0, 0, 0).getTime() / 1000;
  const before = new Date(y, m, 0, 23, 59, 59).getTime() / 1000;
  return { after, before };
};

export const monthLabel = (monthKey: string): string => {
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleString("en-US", { month: "long", year: "numeric" });
};

export const shiftMonth = (monthKey: string, delta: number): string => {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return toMonthKey(d);
};

/** Keep only activities whose local start date falls inside the month. */
export const filterByMonth = (activities: any[], monthKey: string): any[] => {
  const [y, m] = monthKey.split("-").map(Number);
  return (activities || []).filter((a) => {
    const d = new Date(a?.start_date_local || a?.start_date);
    return d.getFullYear() === y && d.getMonth() === m - 1;
  });
};

/** Latest month key that contains at least one activity (null when empty). */
export const latestActiveMonth = (activities: any[]): string | null => {
  let best: string | null = null;
  for (const a of activities || []) {
    const d = new Date(a?.start_date_local || a?.start_date);
    if (isNaN(d.getTime())) continue;
    const k = toMonthKey(d);
    if (!best || k > best) best = k;
  }
  return best;
};

const dayKey = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export interface PeriodStats {
  runs: any[];
  count: number;
  totalKm: number;
  totalMinutes: number;
  calories: number;
  elevation: number;
  activeDays: number;
  streak: number;
  avgPace: number | null;
  fastest: any | null;
  longest: any | null;
  firstRun: any | null;
  topRuns: any[];
  runDaySet: Set<string>;
  beats: number;
}

/**
 * Run-only monthly stats. Born correct: everything derives from the
 * isRunActivity-filtered list, so Walk/Ride data can never leak into totals.
 */
export const computePeriodStats = (activities: any[]): PeriodStats | null => {
  const runs = (activities || []).filter(isRunActivity);
  if (!runs.length) return null;

  const totalKm = runs.reduce((s, a) => s + (a.distance || 0), 0) / 1000;
  const totalMinutes = Math.floor(runs.reduce((s, a) => s + (a.moving_time || 0), 0) / 60);
  const calories = Math.round(
    runs.reduce((acc, c) => {
      if (c.calories) return acc + c.calories;
      if (c.kilojoules) return acc + c.kilojoules * 0.239;
      return acc + ((c.distance || 0) / 1000) * 60;
    }, 0)
  );
  const elevation = Math.round(runs.reduce((s, a) => s + (a.total_elevation_gain || 0), 0));

  const paceOf = (a: any) => (a.moving_time / 60) / (a.distance / 1000);
  const validPace = runs.filter((a) => (a.distance || 0) > 0 && (a.moving_time || 0) > 0);
  const avgPace = validPace.length
    ? validPace.reduce((s, a) => s + paceOf(a), 0) / validPace.length
    : null;
  const fastest = [...validPace].sort((a, b) => (b.average_speed || 0) - (a.average_speed || 0))[0] ?? null;
  const topRuns = [...runs].sort((a, b) => (b.distance || 0) - (a.distance || 0)).slice(0, 3);
  const longest = topRuns[0] ?? null;
  const firstRun =
    [...runs].sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime())[0] ?? null;

  // Active days + best consecutive-day streak within the period.
  const days = [...new Set(runs.map((a) => dayKey(new Date(a.start_date_local || a.start_date))))].sort();
  let streak = 0;
  let cur = 0;
  let prev: string | null = null;
  for (const d of days) {
    if (prev) {
      const diff = Math.round((new Date(d).getTime() - new Date(prev).getTime()) / 86400000);
      cur = diff === 1 ? cur + 1 : 1;
    } else cur = 1;
    streak = Math.max(streak, cur);
    prev = d;
  }

  let beats = 0;
  runs.forEach((a) => {
    beats += (a.average_heartrate || 150) * ((a.moving_time || 0) / 60);
  });

  return {
    runs,
    count: runs.length,
    totalKm,
    totalMinutes,
    calories,
    elevation,
    activeDays: days.length,
    streak,
    avgPace,
    fastest,
    longest,
    firstRun,
    topRuns,
    runDaySet: new Set(days),
    beats: Math.round(beats),
  };
};
