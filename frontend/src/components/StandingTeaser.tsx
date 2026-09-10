import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Trophy } from "lucide-react";
import { getMyCircles, getLeaderboard, getMyStravaId } from "@/services/circlesAPI";

/**
 * "You're #3 in Weekend Warriors this month." — the re-open driver.
 * Best rank across the athlete's circles for the given month (distance).
 * Renders nothing when signed out, circle-less, or on any failure.
 */
const StandingTeaser = ({ month }: { month: string }) => {
  const [line, setLine] = useState<{ code: string; name: string; rank: number; total: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const myId = getMyStravaId();
        if (!myId) return;
        const mine = await getMyCircles();
        if (cancelled || !mine.circles.length) return;
        const boards = await Promise.all(
          mine.circles.slice(0, 5).map((c) => getLeaderboard(c.code, month, "distance").catch(() => null))
        );
        if (cancelled) return;
        let best: { code: string; name: string; rank: number; total: number } | null = null;
        for (const b of boards) {
          if (!b) continue;
          const me = b.entries.find((e) => e.stravaId === myId && e.hasData);
          if (!me) continue;
          if (!best || me.rank < best.rank) {
            best = { code: b.circle.code, name: b.circle.name, rank: me.rank, total: b.entries.length };
          }
        }
        if (best) setLine(best);
      } catch {
        /* silent — teaser is decorative */
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [month]);

  if (!line) return null;

  return (
    <Link
      to={`/circle/${line.code}`}
      className="mx-auto mb-8 flex w-fit items-center gap-3 rounded-full border border-[#FFB84D]/40 bg-[#FFB84D]/10 px-5 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-[#FFB84D] transition-transform hover:scale-105"
    >
      <Trophy className="h-4 w-4" />
      You're #{line.rank} of {line.total} in {line.name}
    </Link>
  );
};

export default StandingTeaser;
