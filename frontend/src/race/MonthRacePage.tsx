import { useCallback, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import RaceView, { canRace } from "./RaceView";
import { buildMonthChapters } from "./chapters";
import { useMonthData } from "@/hooks/useMonthData";
import { useWrapStats, type WrapStats } from "@/hooks/useWrapData";
import { monthLabel, shiftMonth, toMonthKey } from "@/utils/periodStats";

/** The month race (/recap/race/:month?). Finishing offers the month's card. */
const MonthRacePage = () => {
  const { month = "__latest" } = useParams();
  const [supported] = useState(canRace);
  if (!supported) return <Navigate to={month === "__latest" ? "/recap" : `/recap/${month}`} replace />;
  // keyed by month: switching months starts a fresh race at the start line
  return <MonthRace key={month} monthParam={month} />;
};

const MonthRace = ({ monthParam }: { monthParam: string }) => {
  const { loading, failed, retry, profile, activities, month } = useMonthData(monthParam);
  const stats = useWrapStats(activities, profile);
  const label = monthLabel(month); // "June 2025"
  const name = label.split(" ")[0]; // "June"
  const build = useCallback((s: WrapStats) => buildMonthChapters(s, name, label), [name, label]);

  const prev = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  const hasNext = next <= toMonthKey(new Date());
  const short = (k: string) => monthLabel(k).split(" ")[0].slice(0, 3);
  const switcher = (
    <div className="flex items-center gap-5 font-mono text-[11px] uppercase tracking-[0.25em]">
      <Link to={`/recap/race/${prev}`} className="text-white/70 transition-colors hover:text-[#FFB84D]">← {short(prev)}</Link>
      <span className="text-[#FFB84D]">{label}</span>
      {hasNext ? (
        <Link to={`/recap/race/${next}`} className="text-white/70 transition-colors hover:text-[#FFB84D]">{short(next)} →</Link>
      ) : (
        <span className="text-white/25">{short(next)} →</span>
      )}
    </div>
  );

  return (
    <RaceView
      loading={loading}
      failed={failed}
      retry={retry}
      profile={profile}
      stats={stats}
      build={build}
      label={label}
      boardTitle={`${short(month).toUpperCase()} ${month.slice(0, 4)}`}
      bibNoun="month"
      finishNoun="month"
      skipTo={`/recap/${month}`}
      finishPrimary={{ to: `/cards/monthly/${month}`, text: "Get your month card →" }}
      finishLinks={[
        { to: `/recap/${month}`, text: "See it as cards" },
        { to: `/recap/race/${prev}`, text: `Race ${monthLabel(prev).split(" ")[0]}` },
      ]}
      emptyTitle={`No runs in ${label}`}
      emptyBack={{ to: "/dashboard", text: "Back to dashboard" }}
      introExtra={switcher}
    />
  );
};

export default MonthRacePage;
