import { useCallback, useEffect, useState } from "react";
import { getAthleteProfile, getActivitiesByRange } from "@/services/stravaAPI";
import { isMockMode, getMockProfile, getMockActivities } from "@/utils/mockData";
import { isDumpMode, getDumpData } from "@/services/dumpAPI";
import { filterByMonth, latestActiveMonth, monthBounds, toMonthKey } from "@/utils/periodStats";
import { isRunActivity } from "@/utils/activityTypes";

/**
 * One month of runs for the month race. "__latest" resolves to the current
 * month live, or the latest month with runs in mock/dump mode.
 */
export const useMonthData = (monthParam: string) => {
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [profile, setProfile] = useState<any>(null);
  const [activities, setActivities] = useState<any[]>([]);
  const [month, setMonth] = useState(monthParam === "__latest" ? toMonthKey(new Date()) : monthParam);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const pick = (all: any[]) => (monthParam === "__latest" ? latestActiveMonth(all) ?? toMonthKey(new Date()) : monthParam);
    const load = async () => {
      setLoading(true);
      setFailed(false);
      if (isDumpMode()) {
        const dump = await getDumpData();
        if (cancelled) return;
        const all = (dump?.activities ?? []).filter(isRunActivity);
        const target = pick(all);
        setProfile(dump?.profile ?? null);
        setMonth(target);
        setActivities(filterByMonth(all, target));
        setLoading(false);
        return;
      }
      if (isMockMode()) {
        const all = getMockActivities().filter(isRunActivity);
        const target = pick(all);
        setProfile(getMockProfile());
        setMonth(target);
        setActivities(filterByMonth(all, target));
        setLoading(false);
        return;
      }
      const target = monthParam === "__latest" ? toMonthKey(new Date()) : monthParam;
      const prof = await getAthleteProfile();
      const { after, before } = monthBounds(target);
      const runs = prof ? await getActivitiesByRange(after, before) : null;
      if (cancelled) return;
      if (!prof || !runs) setFailed(true);
      setProfile(prof);
      setMonth(target);
      setActivities(runs || []);
      setLoading(false);
    };
    load();
    return () => { cancelled = true; };
  }, [monthParam, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { loading, failed, retry, profile, activities, month };
};
