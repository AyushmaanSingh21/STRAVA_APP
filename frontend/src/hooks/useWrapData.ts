import { useCallback, useEffect, useMemo, useState } from "react";
import { getAthleteProfile, getAllActivities } from "@/services/stravaAPI";
import { isMockMode, getMockProfile, getMockActivities } from "@/utils/mockData";
import { currentWrapYear } from "@/utils/wrapYear";
import { assignAnimal } from "@/utils/animalPersonality";
import { isRunActivity } from "@/utils/activityTypes";

// Shared by Race Mode (/wrap/race) and the card board (/wrap): one source of
// truth for which runs make up the wrap year and how they are summed.
// stravaAPI caches per session, so going race → board costs no new requests.

export const useWrapData = () => {
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [profile, setProfile] = useState<any>(null);
  const [activities, setActivities] = useState<any[]>([]);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setFailed(false);
      if (isMockMode()) {
        setProfile(getMockProfile());
        setActivities(getMockActivities().filter(isRunActivity));
        setLoading(false);
        return;
      }
      const prof = await getAthleteProfile();
      const runs = prof ? await getAllActivities(currentWrapYear()) : null;
      if (cancelled) return;
      if (!prof || !runs) setFailed(true);
      setProfile(prof);
      setActivities(runs || []);
      setLoading(false);
    };
    load();
    return () => { cancelled = true; };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { loading, failed, retry, profile, activities };
};

// Strava's start_date_local is local wall-clock time written with a "Z", so
// read it with UTC getters to get the runner's own date and month.
const localDay = (a: any) => String(a.start_date_local || a.start_date).slice(0, 10);
const localMonth = (a: any) => new Date(a.start_date_local || a.start_date).getUTCMonth();

export const useWrapStats = (activities: any[], profile: any) =>
  useMemo(() => {
    // Run-only: Walk/Ride/etc. must never inflate totals.
    const runs = activities.filter(isRunActivity);
    if (!runs.length) return null;

    const totalKm = runs.reduce((s, a) => s + (a.distance || 0), 0) / 1000;
    const totalMinutes = Math.floor(runs.reduce((s, a) => s + (a.moving_time || 0), 0) / 60);
    const calories = Math.round(runs.reduce((acc, c) => {
      if (c.calories) return acc + c.calories;
      if (c.kilojoules) return acc + c.kilojoules * 0.239;
      return acc + (c.distance || 0) / 1000 * 60;
    }, 0));
    const elevation = Math.round(runs.reduce((s, a) => s + (a.total_elevation_gain || 0), 0));

    // Pace only from runs with real distance and time; "fastest" needs at
    // least 1 km so a 200 m sprint to the bus can't take the crown.
    const timed = runs.filter((a) => (a.distance || 0) > 0 && (a.moving_time || 0) > 0);
    const paceOf = (a: any) => (a.moving_time / 60) / (a.distance / 1000);
    const fastPool = timed.filter((a) => a.distance >= 1000);
    const fastest = [...(fastPool.length ? fastPool : timed)]
      .sort((a, b) => (b.distance / b.moving_time) - (a.distance / a.moving_time))[0] ?? null;
    const topLongestRuns = [...runs].sort((a, b) => (b.distance || 0) - (a.distance || 0)).slice(0, 3);
    const firstRun = [...runs].sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime())[0];

    const monthMap: Record<number, number> = {};
    runs.forEach((a) => {
      const m = localMonth(a);
      monthMap[m] = (monthMap[m] || 0) + 1;
    });
    const bestMonthIdx = Object.entries(monthMap).sort((a, b) => (b[1] as number) - (a[1] as number))[0]?.[0];
    const bestMonthName = new Date(2000, Number(bestMonthIdx)).toLocaleString("en-US", { month: "long" });
    const bestMonthCount = monthMap[Number(bestMonthIdx)] || 0;

    const runDates = new Set(runs.map(localDay));

    // Longest streak of consecutive running days.
    let streak = 0, cur = 0, prev = 0;
    [...runDates].sort().forEach((d) => {
      const t = Date.parse(d + "T00:00:00Z");
      cur = prev && t - prev === 86400000 ? cur + 1 : 1;
      streak = Math.max(streak, cur);
      prev = t;
    });

    const dates = runs.map((a) => new Date(a.start_date).getTime());
    const weeks = Math.max(1, Math.ceil((Math.max(...dates) - Math.min(...dates)) / (1000 * 60 * 60 * 24 * 7)));
    const avgPace = timed.length ? timed.reduce((s, a) => s + paceOf(a), 0) / timed.length : 10;
    const animal = assignAnimal(avgPace, totalKm / weeks);

    // Estimates: no heart-rate strap → assume 150 bpm; cadence is per foot.
    let beats = 0, steps = 0;
    runs.forEach((a) => {
      const mins = (a.moving_time || 0) / 60;
      beats += (a.average_heartrate || 150) * mins;
      const cadence = a.average_cadence || 0;
      steps += (cadence < 100 ? (cadence || 80) * 2 : cadence) * mins;
    });

    return {
      runCount: runs.length,
      totalKm, totalMinutes, calories, elevation, fastest, topLongestRuns, firstRun,
      bestMonthName, bestMonthCount, runDates, streak, animal, weeks, avgPace,
      beats: Math.round(beats), steps: Math.round(steps),
    };
  }, [activities, profile]);

export type WrapStats = NonNullable<ReturnType<typeof useWrapStats>>;
