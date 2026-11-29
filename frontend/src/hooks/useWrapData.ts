import { useEffect, useMemo, useState } from "react";
import { getAthleteProfile, getAllActivities, getAthleteClubs } from "@/services/stravaAPI";
import { isMockMode, getMockProfile, getMockActivities, getMockClubs } from "@/utils/mockData";
import { currentWrapYear } from "@/utils/wrapYear";
import { assignAnimal } from "@/utils/animalPersonality";
import { isRunActivity } from "@/utils/activityTypes";

// Shared by the card Wrap (/wrap) and Race Mode (/wrap/race): one source of
// truth for which activities make up the wrap year and how they are summed.

export const useWrapData = () => {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<any>(null);
  const [activities, setActivities] = useState<any[]>([]);
  const [clubs, setClubs] = useState<any[]>([]);

  useEffect(() => {
    const load = async () => {
      if (isMockMode()) {
        setProfile(getMockProfile());
        setActivities(getMockActivities());
        setClubs(getMockClubs());
        setLoading(false);
        return;
      }
      const prof = await getAthleteProfile();
      if (!prof) {
        setLoading(false);
        return;
      }
      setProfile(prof);
      setClubs((await getAthleteClubs()) || []);
      setActivities((await getAllActivities(currentWrapYear())) || []);
      setLoading(false);
    };
    load();
  }, []);

  return { loading, profile, activities, clubs };
};

export const useWrapStats = (activities: any[], profile: any) =>
  useMemo(() => {
    // Run-only: Walk/Ride/etc. must never inflate totals (see PHASE-2-PLAN §3).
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

    const paceOf = (a: any) => (a.moving_time / 60) / (a.distance / 1000);
    const fastest = [...runs].sort((a, b) => (b.average_speed || 0) - (a.average_speed || 0))[0];
    const topLongestRuns = [...runs].sort((a, b) => (b.distance || 0) - (a.distance || 0)).slice(0, 3);
    const firstRun = [...runs].sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime())[0];

    const monthMap: Record<number, number> = {};
    runs.forEach((a) => {
      const m = new Date(a.start_date_local).getMonth();
      monthMap[m] = (monthMap[m] || 0) + 1;
    });
    const bestMonthIdx = Object.entries(monthMap).sort((a, b) => (b[1] as number) - (a[1] as number))[0]?.[0];
    const bestMonthName = new Date(currentWrapYear(), Number(bestMonthIdx)).toLocaleString("en-US", { month: "long" });
    const bestMonthCount = monthMap[Number(bestMonthIdx)] || 0;

    const runDates = new Set(runs.map((a) => new Date(a.start_date_local).toISOString().split("T")[0]));

    const dates = runs.map((a) => new Date(a.start_date));
    const weeks = Math.max(1, Math.ceil(
      (Math.max(...dates.map((d) => d.getTime())) - Math.min(...dates.map((d) => d.getTime()))) / (1000 * 60 * 60 * 24 * 7)
    ));
    const avgPace = runs.length ? runs.reduce((s, a) => s + paceOf(a), 0) / runs.length : 10;
    const animal = assignAnimal(avgPace, totalKm / weeks);

    let beats = 0, steps = 0;
    runs.forEach((a) => {
      const mins = (a.moving_time || 0) / 60;
      beats += (a.average_heartrate || 150) * mins;
      const cadence = a.average_cadence || 0;
      steps += (cadence < 100 ? (cadence || 80) * 2 : cadence || 160) * mins;
    });

    return {
      runCount: runs.length,
      totalKm, totalMinutes, calories, elevation, fastest, topLongestRuns, firstRun,
      bestMonthName, bestMonthCount, runDates, animal, weeks,
      beats: Math.round(beats), steps: Math.round(steps),
      city: profile?.city || "YOUR CITY",
    };
  }, [activities, profile]);

export type WrapStats = NonNullable<ReturnType<typeof useWrapStats>>;
