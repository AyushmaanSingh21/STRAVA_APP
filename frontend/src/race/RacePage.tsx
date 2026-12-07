import { useCallback, useState } from "react";
import { Navigate } from "react-router-dom";
import RaceView, { canRace } from "./RaceView";
import { buildChapters } from "./chapters";
import { useWrapData, useWrapStats, type WrapStats } from "@/hooks/useWrapData";
import { currentWrapYear } from "@/utils/wrapYear";

/** The year race (/wrap/race). Finishing opens the card board. */
const RacePage = () => {
  const [supported] = useState(canRace);
  return supported ? <YearRace /> : <Navigate to="/wrap" replace />;
};

const YearRace = () => {
  const { loading, failed, retry, profile, activities } = useWrapData();
  const stats = useWrapStats(activities, profile);
  const year = currentWrapYear();
  const build = useCallback((s: WrapStats) => buildChapters(s, year), [year]);

  return (
    <RaceView
      loading={loading}
      failed={failed}
      retry={retry}
      profile={profile}
      stats={stats}
      build={build}
      label={String(year)}
      boardTitle={String(year)}
      bibNoun="season"
      finishNoun="year"
      skipTo="/wrap"
      finishPrimary={{ to: "/wrap", text: "See all your cards →" }}
      emptyTitle={`No ${year} runs to race`}
      emptyBack={{ to: "/dashboard", text: "Back to dashboard" }}
    />
  );
};

export default RacePage;
