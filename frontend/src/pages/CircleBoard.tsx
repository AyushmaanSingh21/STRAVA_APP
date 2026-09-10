import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ChevronLeft, ChevronRight, Copy, Check, EyeOff, LogOut } from "lucide-react";
import Navigation from "@/components/Navigation";
import Starfield from "@/components/Starfield";
import { shiftMonth, toMonthKey } from "@/utils/periodStats";
import {
  METRIC_LABELS, METRIC_UNITS, getLeaderboard, getMyStravaId,
  joinCircle, updateMembership, type LeaderboardEntry, type Metric,
} from "@/services/circlesAPI";

const METRICS: Metric[] = ["distance", "runs", "time", "days", "streak"];

const MEDALS = ["🥇", "🥈", "🥉"];

const CircleBoard = () => {
  const { code = "" } = useParams();
  const circleCode = code.toUpperCase();
  const [month, setMonth] = useState(() => toMonthKey(new Date()));
  const [metric, setMetric] = useState<Metric>("distance");
  const [name, setName] = useState(circleCode);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const myId = getMyStravaId();
  // Auto-scan runs once on mount: an empty current month shouldn't be the
  // first thing a new member sees when older months have miles.
  const scannedRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const b = await getLeaderboard(circleCode, month, metric);
      setName(b.circle.name);
      setEntries(b.entries);
    } catch (err: any) {
      setError(err?.message || "Could not load leaderboard");
    } finally {
      setLoading(false);
    }
  }, [circleCode, month, metric]);

  useEffect(() => {
    load();
  }, [load]);

  // If the default month has zero synced miles anywhere, walk back up to
  // 12 months to the latest month with data instead of showing a 0 km board.
  useEffect(() => {
    if (scannedRef.current || loading || error || entries.length === 0) return;
    if (entries.some((e) => e.hasData)) {
      scannedRef.current = true;
      return;
    }
    scannedRef.current = true;
    (async () => {
      for (let i = 1; i <= 12; i++) {
        const m = shiftMonth(month, -i);
        try {
          const b = await getLeaderboard(circleCode, m, metric);
          if (b.entries.some((e) => e.hasData)) {
            setMonth(m);
            setNotice(`No miles synced for ${month} yet — showing ${m}, the latest month with runs.`);
            return;
          }
        } catch {
          return;
        }
      }
      setNotice(
        "Nobody has synced miles yet — each member visits their Recap once (signed in with Strava), then the board fills."
      );
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, error, entries]);

  const onJoin = async () => {
    setNotice(null);
    try {
      await joinCircle(circleCode);
      setNotice("You're in — visit your Recap so this month's miles show up here.");
      load();
    } catch (err: any) {
      setNotice(err?.message || "Could not join. Sign in with Strava first.");
    }
  };

  const onToggleSharing = async (sharing: boolean) => {
    setNotice(null);
    try {
      await updateMembership(circleCode, { sharing });
      setNotice(sharing ? "You're visible on the board again." : "Paused — you're hidden from this board.");
      load();
    } catch (err: any) {
      setNotice(err?.message || "Could not update. Sign in with Strava first.");
    }
  };

  const onLeave = async () => {
    if (!window.confirm(`Leave ${name}? You can rejoin anytime with the code.`)) return;
    setNotice(null);
    try {
      await updateMembership(circleCode, { leave: true });
      setNotice("Left. The door's open if you change your mind.");
      load();
    } catch (err: any) {
      setNotice(err?.message || "Could not leave.");
    }
  };

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/circle/${circleCode}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setNotice("Copy failed — the link is in your address bar.");
    }
  };

  const me = entries.find((e) => e.stravaId === myId);

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#05040a] text-white">
      <Starfield className="pointer-events-none absolute inset-0 h-full w-full" density={2.4} />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(142,123,232,0.12),transparent_60%)]" />
      <Navigation />

      <div className="relative z-10 mx-auto max-w-3xl px-6 pb-24 pt-32 md:pt-36">
        <div className="flex items-center justify-between">
          <Link
            to="/circles"
            className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.3em] text-white/60 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Circles
          </Link>
          <button
            onClick={copyInvite}
            className="flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 font-mono text-[11px] uppercase tracking-[0.2em] text-white/70 transition-colors hover:border-[#FFB84D] hover:text-[#FFB84D]"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Invite"}
          </button>
        </div>

        <p className="mt-6 font-mono text-[11px] uppercase tracking-[0.35em] text-[#FFB84D]">
          / {circleCode}
        </p>
        <h1 className="mt-4 font-grotesk text-5xl uppercase leading-[0.9] tracking-tight md:text-7xl">
          {name}
        </h1>

        {/* month + metric controls */}
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-2 py-1.5">
            <button
              onClick={() => setMonth(shiftMonth(month, -1))}
              aria-label="Previous month"
              className="flex h-8 w-8 items-center justify-center rounded-full text-white/60 transition-colors hover:text-[#FFB84D]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[6.5rem] text-center font-mono text-xs uppercase tracking-[0.15em] text-white/85">
              {month}
            </span>
            <button
              onClick={() => setMonth(shiftMonth(month, 1))}
              aria-label="Next month"
              className="flex h-8 w-8 items-center justify-center rounded-full text-white/60 transition-colors hover:text-[#FFB84D]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {METRICS.map((m) => (
              <button
                key={m}
                onClick={() => setMetric(m)}
                className={`rounded-full px-4 py-2 font-mono text-[11px] uppercase tracking-[0.15em] transition-all ${
                  metric === m
                    ? "bg-[#FFB84D] text-black"
                    : "border border-white/10 bg-white/[0.04] text-white/60 hover:border-white/30 hover:text-white"
                }`}
              >
                {METRIC_LABELS[m]}
              </button>
            ))}
          </div>
        </div>

        {notice && (
          <div className="mt-6 rounded-[16px] border border-[#FFB84D]/30 bg-[#FFB84D]/10 p-4 font-mono text-sm text-[#FFB84D]">
            {notice}
          </div>
        )}

        {loading ? (
          <div className="mt-10 space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-[76px] animate-pulse rounded-[20px] bg-white/[0.04]" />
            ))}
          </div>
        ) : error ? (
          <div className="mt-10 rounded-[24px] border border-white/[0.07] bg-[#141317] p-10 text-center">
            <p className="font-grotesk text-4xl uppercase">{error === "Circle not found" ? "No such circle" : "Board's down"}</p>
            <p className="mt-3 font-mono text-sm text-white/55">
              {error === "Circle not found"
                ? "Check the code — it looks like RUN-XXXX."
                : error}
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <button
                onClick={onJoin}
                className="rounded-full bg-[#FFB84D] px-6 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-black"
              >
                Try joining
              </button>
              <Link
                to="/circles"
                className="rounded-full border border-white/15 px-6 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-white/70"
              >
                All circles
              </Link>
            </div>
          </div>
        ) : entries.length === 0 ? (
          <div className="mt-10 rounded-[24px] border border-white/[0.07] bg-[#141317] p-10 text-center">
            <p className="font-grotesk text-4xl uppercase">Quiet in here</p>
            <p className="mt-3 font-mono text-sm text-white/55">
              Nobody's racing yet — share the invite link and be the first.
            </p>
            <button
              onClick={onJoin}
              className="mt-6 rounded-full bg-[#FFB84D] px-6 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-black"
            >
              Join {name}
            </button>
          </div>
        ) : (
          <>
            {me && me.hasData && (
              <div className="mt-8 flex items-center gap-4 rounded-[20px] border border-[#FFB84D]/40 bg-[#FFB84D]/10 p-5">
                <span className="font-grotesk text-4xl text-[#FFB84D]">#{me.rank}</span>
                <p className="font-mono text-sm text-white/75">
                  You're #{me.rank} of {entries.length} in {name} this month
                </p>
              </div>
            )}
            {me && !me.hasData && (
              <div className="mt-8 flex items-center gap-4 rounded-[20px] border border-white/10 bg-white/[0.03] p-5">
                <span className="font-grotesk text-4xl text-white/40">–</span>
                <p className="font-mono text-sm text-white/60">
                  Your miles aren't synced for {month} yet — open your{" "}
                  <Link to={`/recap/${month}`} className="text-[#FFB84D] underline underline-offset-4">
                    Recap
                  </Link>{" "}
                  (signed in with Strava) and they'll land here.
                </p>
              </div>
            )}
            <ol className="mt-6 space-y-3">
              {entries.map((e) => {
                const isMe = e.stravaId === myId;
                return (
                  <li
                    key={e.stravaId}
                    className={`flex items-center gap-4 rounded-[20px] border p-4 transition-all md:p-5 ${
                      isMe
                        ? "border-[#FFB84D]/50 bg-[#FFB84D]/[0.07]"
                        : "border-white/[0.07] bg-white/[0.02]"
                    } ${e.hasData ? "" : "opacity-45"}`}
                  >
                    <span className="w-10 shrink-0 text-center font-grotesk text-2xl">
                      {e.rank <= 3 ? MEDALS[e.rank - 1] : <span className="text-white/40">{e.rank}</span>}
                    </span>
                    {e.profile ? (
                      <img
                        src={e.profile}
                        alt={e.firstname}
                        className="h-11 w-11 shrink-0 rounded-full border border-white/15 object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 font-grotesk text-xl">
                        {(e.firstname || "R").charAt(0).toUpperCase()}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-grotesk text-xl uppercase md:text-2xl">
                        {e.firstname}
                        {isMe && <span className="ml-2 font-mono text-[10px] tracking-[0.2em] text-[#FFB84D]">you</span>}
                      </span>
                      {!e.hasData && (
                        <span className="block font-mono text-[10px] uppercase tracking-[0.2em] text-white/35">
                          no runs synced yet
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-grotesk text-2xl leading-none md:text-3xl">
                        {e.value.toLocaleString("en-US", { maximumFractionDigits: 1 })}
                      </span>
                      <span className="mt-1 block font-mono text-[10px] uppercase tracking-[0.2em] text-white/40">
                        {METRIC_UNITS[metric] || METRIC_LABELS[metric]}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ol>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                onClick={onJoin}
                className="rounded-full border border-white/15 px-5 py-2.5 font-mono text-[11px] uppercase tracking-[0.2em] text-white/70 transition-colors hover:border-white/40 hover:text-white"
              >
                Join / re-sync
              </button>
              <button
                onClick={() => onToggleSharing(true)}
                className="flex items-center gap-2 rounded-full border border-white/15 px-5 py-2.5 font-mono text-[11px] uppercase tracking-[0.2em] text-white/70 transition-colors hover:border-white/40 hover:text-white"
              >
                Show me
              </button>
              <button
                onClick={() => onToggleSharing(false)}
                className="flex items-center gap-2 rounded-full border border-white/15 px-5 py-2.5 font-mono text-[11px] uppercase tracking-[0.2em] text-white/70 transition-colors hover:border-white/40 hover:text-white"
              >
                <EyeOff className="h-3.5 w-3.5" /> Pause
              </button>
              <button
                onClick={onLeave}
                className="flex items-center gap-2 rounded-full border border-red-400/25 px-5 py-2.5 font-mono text-[11px] uppercase tracking-[0.2em] text-red-300/80 transition-colors hover:border-red-400/60 hover:text-red-300"
              >
                <LogOut className="h-3.5 w-3.5" /> Leave
              </button>
            </div>
            <p className="mt-6 font-mono text-[11px] leading-relaxed text-white/35">
              Boards read cached monthly totals — never anyone's private activities. Only runs count.
            </p>
          </>
        )}
      </div>
    </main>
  );
};

export default CircleBoard;
