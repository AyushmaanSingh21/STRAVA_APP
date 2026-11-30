import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ChevronLeft, ChevronRight, Copy, Check, EyeOff, LogOut, Crown } from "lucide-react";
import Navigation from "@/components/Navigation";
import Starfield from "@/components/Starfield";
import { shiftMonth, toMonthKey } from "@/utils/periodStats";

/** "2026-11" -> "Nov 2026" for people; the raw key stays in URLs and the API. */
const shortMonth = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleString("en-US", { month: "short", year: "numeric" });
};
import { isMockMode, getMockLeaderboard, getMockMyStravaId } from "@/utils/mockData";
import {
  METRIC_LABELS, METRIC_UNITS, getLeaderboard, getMyStravaId,
  joinCircle, updateMembership, type LeaderboardEntry, type Metric,
} from "@/services/circlesAPI";

const METRICS: Metric[] = ["distance", "runs", "time", "days", "streak"];

const MEDALS = ["🥇", "🥈", "🥉"];

// ---------- animated board pieces ----------

// Avatar with a graceful letter fallback (mock data has no photos).
const Avatar = ({ e, size = "h-11 w-11" }: { e: LeaderboardEntry; size?: string }) =>
  e.profile ? (
    <img
      src={e.profile}
      alt={e.firstname}
      className={`${size} shrink-0 rounded-full border border-white/15 object-cover`}
      loading="lazy"
    />
  ) : (
    <span className={`${size} flex shrink-0 items-center justify-center rounded-full bg-white/10 font-grotesk text-xl`}>
      {(e.firstname || "R").charAt(0).toUpperCase()}
    </span>
  );

// Tiny mount-driven count-up for the podium bars (no scroll observer needed —
// the board is one screen; it ticks when the board animates in).
const TickUp = ({ end, on, decimals = 0 }: { end: number; on: boolean; decimals?: number }) => {
  const [val, setVal] = useState(0);
  useEffect(() => {
    if (!on) {
      setVal(0);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const dur = 900;
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / dur);
      setVal(end * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [on, end]);
  return (
    <span>{val.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}</span>
  );
};

// Podium: 2nd / 1st / 3rd bars that grow out of the floor with staggered
// delays (centre first), avatars + crowns popping in above, values ticking up.
const PODIUM_SLOTS = [
  { place: 1, target: 68, delay: 0.55, crown: "#C9D2E0" },  // 2nd — silver
  { place: 0, target: 100, delay: 0.3, crown: "#FFC53D" },  // 1st — gold, tallest
  { place: 2, target: 48, delay: 0.8, crown: "#E29A5A" },   // 3rd — bronze
];

const Podium = ({ top, on, metric }: { top: LeaderboardEntry[]; on: boolean; metric: Metric }) => {
  const slots = PODIUM_SLOTS.filter((s) => top[s.place]);
  return (
        <div className="mt-8 flex items-end justify-center gap-4 md:gap-8">
          {slots.map((s) => {
            const e = top[s.place];
            return (
              <div key={e.stravaId} className={`flex flex-col items-center ${s.place === 0 ? "w-32 md:w-44" : "w-24 md:w-36"}`}>
                <div
                  className={`mb-3 flex flex-col items-center transition duration-500 ease-out ${
                    on ? "translate-y-0 scale-100 opacity-100" : "translate-y-3 scale-75 opacity-0"
                  }`}
                  style={{ transitionDelay: `${s.delay + 0.55}s` }}
                >
                  <div className="relative">
                    <Avatar e={e} size={s.place === 0 ? "h-16 w-16 md:h-20 md:w-20" : "h-14 w-14 md:h-16 md:w-16"} />
                    <Crown
                      className={s.place === 0 ? "absolute -right-3 -top-3 h-8 w-8" : "absolute -right-2 -top-2 h-5 w-5"}
                      style={{ color: s.crown }}
                      fill={s.crown}
                      strokeWidth={0}
                    />
                  </div>
                  <span className="mt-2 max-w-full truncate font-mono text-[10px] uppercase tracking-[0.15em] text-[#EAF0FF]/75 md:text-[11px]">
                    {e.firstname}
                  </span>
                </div>
                <div className="flex h-44 w-full items-end md:h-60">
                  <div
                    className="relative flex w-full flex-col items-center justify-end overflow-hidden rounded-t-2xl pb-3 transition duration-700 ease-out md:pb-4"
                    style={{
                      height: on ? `${s.target}%` : "0%",
                      transitionDelay: `${s.delay}s`,
                      background: s.crown,
                      border: `1px solid ${s.crown}`,
                      borderBottom: "none",
                      boxShadow: s.place === 0
                        ? "0 0 32px rgba(255,197,61,0.35), inset 0 1px 0 rgba(255,255,255,0.35)"
                        : `0 0 20px ${s.crown}44, inset 0 1px 0 rgba(255,255,255,0.3)`,
                    }}
                  >
                    {/* wrap-card weave + top light on every bar */}
                    <div
                      className="pointer-events-none absolute inset-0 opacity-[0.10]"
                      style={{ backgroundImage: "repeating-linear-gradient(45deg, rgba(0,0,0,0.7) 0 2px, transparent 2px 14px)" }}
                    />
                    <div
                      className="pointer-events-none absolute inset-x-0 top-0 h-1/2"
                      style={{ background: `radial-gradient(ellipse 100% 80% at 50% -20%, ${s.crown}26, transparent 70%)` }}
                    />
                    <span className={`relative font-grotesk text-3xl leading-none text-[#131C4E] transition-opacity duration-500 md:text-5xl ${on ? "opacity-100" : "opacity-0"}`} style={{ transitionDelay: `${s.delay + 0.6}s` }}>
                      <TickUp end={e.value} on={on} decimals={metric === "distance" ? 1 : 0} />
                    </span>
                    <span className={`relative mt-1.5 font-mono text-[9px] uppercase tracking-[0.2em] text-[#131C4E]/70 transition-opacity duration-500 md:text-[10px] ${on ? "opacity-100" : "opacity-0"}`} style={{ transitionDelay: `${s.delay + 0.7}s` }}>
                      {METRIC_UNITS[metric] || METRIC_LABELS[metric]}
                    </span>
                  </div>
                </div>
                <span className={`mt-3 font-grotesk text-2xl leading-none transition-colors duration-500 md:text-3xl ${on ? "text-[#EAF0FF]/85" : "text-[#EAF0FF]/0"}`} style={{ transitionDelay: `${s.delay + 0.6}s` }}>
                  {MEDALS[s.place]}
                </span>
              </div>
            );
          })}
        </div>
  );
};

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
  const isMock = isMockMode();
  const myId = isMock ? getMockMyStravaId() : getMyStravaId();
  // Auto-scan runs once on mount: an empty current month shouldn't be the
  // first thing a new member sees when older months have miles.
  const scannedRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    // Mock mode: no backend, no tokens — pure UI reference data.
    if (isMock) {
      const b = getMockLeaderboard(metric);
      setName(b.circle.name);
      setEntries(b.entries);
      setLoading(false);
      return;
    }
    try {
      const b = await getLeaderboard(circleCode, month, metric);
      setName(b.circle.name);
      setEntries(b.entries);
    } catch (err: any) {
      setError(err?.message || "Could not load leaderboard");
    } finally {
      setLoading(false);
    }
  }, [circleCode, month, metric, isMock]);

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
            setNotice(`No miles synced for ${shortMonth(month)} yet — showing ${shortMonth(m)}, the latest month with runs.`);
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
    if (isMock) {
      setNotice("Mock mode — you're already on the board.");
      return;
    }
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
    if (isMock) {
      setNotice(sharing ? "Mock mode — you're visible." : "Mock mode — you're paused.");
      return;
    }
    try {
      await updateMembership(circleCode, { sharing });
      setNotice(sharing ? "You're visible on the board again." : "Paused — you're hidden from this board.");
      load();
    } catch (err: any) {
      setNotice(err?.message || "Could not update. Sign in with Strava first.");
    }
  };

  const onLeave = async () => {
    if (isMock) {
      setNotice("Mock mode — leaving is disabled.");
      return;
    }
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

  // Board mount animation: whenever the month/metric changes and fresh
  // entries land, everything replays (podium regrows, rows re-stagger).
  const boardKey = `${month}|${metric}|${entries.length}`;
  const [boardOn, setBoardOn] = useState(false);
  useEffect(() => {
    setBoardOn(false);
    if (loading || entries.length === 0) return;
    const t = setTimeout(() => setBoardOn(true), 80);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardKey, loading]);

  // Podium takes the top three WITH data; everyone else flows into the list.
  const withData = entries.filter((e) => e.hasData);
  const podium = withData.length >= 2 ? withData.slice(0, 3) : [];
  const podiumIds = new Set(podium.map((e) => e.stravaId));
  const rest = entries.filter((e) => !podiumIds.has(e.stravaId));

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#05040a] text-white">
      <Starfield className="pointer-events-none absolute inset-0 h-full w-full" density={2.4} />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(142,123,232,0.12),transparent_60%)]" />
      <Navigation />

      <div className="relative z-10 mx-auto max-w-3xl px-6 pb-24 pt-24 md:pt-28">
        <div className="flex items-center justify-between">
          <Link
            to="/circles"
            className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.3em] text-white/60 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Circles
          </Link>
          <button
            onClick={copyInvite}
            className="flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 font-mono text-[11px] uppercase tracking-[0.2em] text-white/70 transition hover:border-[#FFB84D] hover:text-[#FFB84D] active:scale-[0.97]"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Invite"}
          </button>
        </div>

        <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.35em] text-[#FFB84D]">
          / {circleCode}
        </p>
        <h1 className="mt-2 font-grotesk text-5xl uppercase leading-[0.9] tracking-tight md:text-7xl">
          {name}
        </h1>

        {/* month + metric controls */}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-2 py-1.5">
            <button
              onClick={() => setMonth(shiftMonth(month, -1))}
              aria-label="Previous month"
              className="flex h-8 w-8 items-center justify-center rounded-full text-white/60 transition hover:text-[#FFB84D] active:scale-[0.97]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[6.5rem] text-center font-mono text-xs uppercase tracking-[0.15em] text-white/85">
              {shortMonth(month)}
            </span>
            <button
              onClick={() => setMonth(shiftMonth(month, 1))}
              aria-label="Next month"
              className="flex h-8 w-8 items-center justify-center rounded-full text-white/60 transition hover:text-[#FFB84D] active:scale-[0.97]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {METRICS.map((m) => (
              <button
                key={m}
                onClick={() => setMetric(m)}
                className={`rounded-full px-4 py-2 font-mono text-[11px] uppercase tracking-[0.15em] transition ${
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
                className="rounded-full bg-[#FFB84D] px-6 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-black transition active:scale-[0.97]"
              >
                Try joining
              </button>
              <Link
                to="/circles"
                className="rounded-full border border-white/15 px-6 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-white/70 transition active:scale-[0.97]"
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
              className="mt-6 rounded-full bg-[#FFB84D] px-6 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-black transition active:scale-[0.97]"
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
                  Your miles aren't synced for {shortMonth(month)} yet — open your{" "}
                  <Link to={`/recap/${month}`} className="text-[#FFB84D] underline underline-offset-4">
                    Recap
                  </Link>{" "}
                  (signed in with Strava) and they'll land here.
                </p>
              </div>
            )}
            <div
              className="relative mt-8 overflow-hidden rounded-[24px] border border-white/[0.07] p-5 md:p-8"
              style={{ background: "linear-gradient(180deg, #1C2A72 0%, #131C4E 100%)" }}
            >
              {/* wrap-card texture: top light, dot grid, faint diagonal weave */}
              <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(ellipse 90% 55% at 50% -10%, rgba(255,255,255,0.12), transparent 60%)" }} />
              <div className="pointer-events-none absolute inset-0 dot-grid opacity-[0.05]" />
              <div className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{ backgroundImage: "repeating-linear-gradient(45deg, rgba(0,0,0,0.7) 0 2px, transparent 2px 14px)" }} />
              {podium.length > 0 && <Podium top={podium} on={boardOn} metric={metric} />}
              <ol className="relative mt-6 space-y-3">
              {rest.map((e, idx) => {
                const isMe = e.stravaId === myId;
                return (
                  <li
                    key={e.stravaId}
                    style={{ transitionDelay: `${1.15 + idx * 0.08}s` }}
                    className={`flex items-center gap-4 rounded-[20px] border p-4 transition duration-500 ease-out md:p-5 ${
                      isMe
                        ? "border-[#FFB84D]/50 bg-[#FFB84D]/[0.07]"
                        : "border-white/[0.08] bg-white/[0.03]"
                    } ${e.hasData ? "" : "opacity-45"} ${
                      boardOn ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
                    }`}
                  >
                    <span className="w-10 shrink-0 text-center font-grotesk text-2xl">
                      {e.rank <= 3 ? MEDALS[e.rank - 1] : <span className="text-white/40">{e.rank}</span>}
                    </span>
                    <Avatar e={e} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-grotesk text-xl uppercase text-[#EAF0FF] md:text-2xl">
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
                      <span className="block font-grotesk text-2xl leading-none text-[#EAF0FF] md:text-3xl">
                        {e.value.toLocaleString("en-US", { maximumFractionDigits: 1 })}
                      </span>
                      <span className="mt-1 block font-mono text-[10px] uppercase tracking-[0.2em] text-[#A9B6E8]/60">
                        {METRIC_UNITS[metric] || METRIC_LABELS[metric]}
                      </span>
                    </span>
                  </li>
                );
              })}
              </ol>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                onClick={onJoin}
                className="rounded-full border border-white/15 px-5 py-2.5 font-mono text-[11px] uppercase tracking-[0.2em] text-white/70 transition hover:border-white/40 hover:text-white active:scale-[0.97]"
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
                className="flex items-center gap-2 rounded-full border border-red-400/25 px-5 py-2.5 font-mono text-[11px] uppercase tracking-[0.2em] text-red-300/80 transition hover:border-red-400/60 hover:text-red-300 active:scale-[0.97]"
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
