import { useEffect, useState, useRef } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Download, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import html2canvas from "html2canvas";
import Navigation from "@/components/Navigation";
import Starfield from "@/components/Starfield";
import { getAthleteProfile, getAllActivities, getActivitiesByRange } from "../services/stravaAPI";
import { isDumpMode, getDumpData } from "@/services/dumpAPI";
import {
  computePeriodStats,
  filterByMonth,
  latestActiveMonth,
  monthBounds,
  monthLabel,
  toMonthKey,
} from "../utils/periodStats";
import { assignAnimal } from "../utils/animalPersonality";
import { isMockMode, getMockProfile, getMockActivities } from "@/utils/mockData";
import { currentWrapYear } from "@/utils/wrapYear";

// Stat numbers tick up once the card mounts (~0.9s, cubic ease-out).
const useCountUp = (end: number, on: boolean, duration = 900) => {
  const [val, setVal] = useState(0);
  useEffect(() => {
    if (!on || end === 0) { setVal(on ? end : 0); return; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / duration);
      setVal(Math.round(end * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [on, end, duration]);
  return val;
};

type Embedded = { profile: any; activities: any[] };

/**
 * The share card. As a page: /cards/monthly/:month. With `embedded`, just the
 * card + buttons for the middle of the year board, built from runs the board
 * already loaded (no extra Strava requests).
 */
const Cards = ({ monthly = false, embedded }: { monthly?: boolean; embedded?: Embedded }) => {
  const { month: monthParam } = useParams();
  const navigate = useNavigate();
  const cardRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [resolvedMonth, setResolvedMonth] = useState<string>("");
  const [cardData, setCardData] = useState<{
    name: string;
    username: string;
    profilePhoto?: string;
    originalProfilePhoto?: string;
    badge: string;
    totalDistance: number;
    totalRuns: number;
    totalTime: number;
    totalMinutes: number;
    avgPace: string;
    topGenre: string;
    calories: number;
    fastestPace: string;
    longestRun: number;
    animal: any;
  } | null>(null);
  
  // State to manage which image source to display
  const [displayImage, setDisplayImage] = useState<string | undefined>(undefined);

  // Card mount animation: everything pops/staggers in once data is ready.
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (loading || !cardData) return;
    const t = setTimeout(() => setOn(true), 80);
    return () => clearTimeout(t);
  }, [loading, cardData]);

  // Monthly card opened without a param: rewrite the URL to the resolved
  // month so refresh/share always lands on the same month.
  useEffect(() => {
    if (!monthly || (monthParam && monthParam !== "__latest") || !resolvedMonth) return;
    if (!loading) navigate(`/cards/monthly/${resolvedMonth}`, { replace: true });
  }, [monthly, monthParam, resolvedMonth, loading, navigate]);

  const runsCount = useCountUp(cardData?.totalRuns ?? 0, on);
  const distCount = useCountUp(cardData?.totalDistance ?? 0, on);
  const calsCount = useCountUp(cardData?.calories ?? 0, on);
  const minsCount = useCountUp(cardData?.totalMinutes ?? 0, on);

  // Helper function to get proxied image URL
  const getProxiedImageUrl = (url: string): string => {
    const backendUrl = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';
    // v=2: skip copies browsers cached before the proxy sent Vary: Origin (those
    // lacked CORS headers, so the crossOrigin <img> below refused them).
    return `${backendUrl}/api/proxy/image?url=${encodeURIComponent(url)}&v=2`;
  };

  // Effect to attempt upgrading to proxy image for better download quality
  useEffect(() => {
    const originalUrl = cardData?.originalProfilePhoto;
    // Athletes without a photo get Strava's relative placeholder path
    // ("avatar/athlete/large.png"): show their initial instead.
    if (!originalUrl || !/^https?:\/\//.test(originalUrl)) {
      setDisplayImage(undefined);
      return;
    }
    const proxyUrl = getProxiedImageUrl(originalUrl);

    // Initially set to original to ensure immediate display
    setDisplayImage(originalUrl);

    // Try to load the proxy version in the background, in the same CORS mode
    // as the <img> that will show it, so the cached copy is usable there.
    let live = true;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (!live) return;
      // If proxy loads successfully, switch to it (enables CORS-free download)
      setDisplayImage(proxyUrl);
    };
    img.onerror = () => {
      // If proxy fails (backend down), we just stay with the original
      // This prevents the broken image UI, though console might still show a network error
      console.warn("Backend proxy unreachable, using original profile image");
    };
    img.src = proxyUrl;
    return () => { live = false; };
  }, [cardData?.originalProfilePhoto]);

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        setError(null);

        // Shared builder — every stat flows through computePeriodStats so the
        // card is run-only by construction (Walk/Ride can never leak in).
        const buildStats = (
          acts: any[],
          person: { name: string; username: string; photo?: string },
          animalWeeklyKm: number,
          badge: string,
          emptyLabel: string
        ) => {
          const ps = computePeriodStats(acts);
          if (!ps) {
            throw new Error(`No runs found for ${emptyLabel}. Run more, come back!`);
          }
          const fastestPaceVal = ps.fastest ? (16.666666666667 / (ps.fastest.average_speed || 1)) : 0;
          const animal = assignAnimal(ps.avgPace ?? 10, animalWeeklyKm);
          return {
            name: person.name || "Runner",
            username: person.username || "athlete",
            profilePhoto: person.photo,
            originalProfilePhoto: person.photo,
            badge,
            totalDistance: Math.round(ps.totalKm),
            totalRuns: ps.count,
            totalTime: ps.totalMinutes,
            totalMinutes: ps.totalMinutes,
            avgPace: ps.avgPace ? formatPace(ps.avgPace) : "-",
            topGenre: "Runner",
            calories: ps.calories,
            fastestPace: fastestPaceVal ? formatPace(fastestPaceVal) : "-",
            longestRun: ps.longest ? parseFloat((ps.longest.distance / 1000).toFixed(1)) : 0,
            animal,
          };
        };

        if (monthly) {
          // ----- MONTHLY CARD: strictly one month of runs -----
          const param = monthParam ?? "__latest";
          let acts: any[] = [];
          let target = param;
          let person = { name: "Runner", username: "athlete", photo: undefined as string | undefined };

          if (isDumpMode()) {
            const dump = await getDumpData();
            const all = dump?.activities ?? [];
            target = param === "__latest" ? latestActiveMonth(all) ?? toMonthKey(new Date()) : param;
            acts = filterByMonth(all, target);
            if (dump?.profile) {
              person = {
                name: `${dump.profile.firstname ?? ""} ${dump.profile.lastname ?? ""}`.trim(),
                username: dump.profile.username || dump.profile.firstname || "athlete",
                photo: dump.profile.profile || dump.profile.profile_medium,
              };
            }
          } else if (isMockMode()) {
            const all = getMockActivities();
            target = param === "__latest" ? latestActiveMonth(all) ?? toMonthKey(new Date()) : param;
            acts = filterByMonth(all, target);
            const mp = getMockProfile();
            person = {
              name: `${mp.firstname} ${mp.lastname}`.trim(),
              username: mp.username,
              photo: undefined,
            };
          } else {
            target = param === "__latest" ? toMonthKey(new Date()) : param;
            const prof = await getAthleteProfile();
            if (!prof) throw new Error("Failed to load athlete profile. Please try logging in again.");
            person = {
              name: `${prof.firstname ?? ""} ${prof.lastname ?? ""}`.trim(),
              username: prof.username || prof.firstname || "athlete",
              photo: prof.profile || prof.profile_medium,
            };
            const { after, before } = monthBounds(target);
            acts = (await getActivitiesByRange(after, before)) || [];
          }

          setResolvedMonth(target);
          const [yy, mm] = target.split("-").map(Number);
          const daysInMonth = new Date(yy, mm, 0).getDate();
          const monthShort = new Date(yy, mm - 1, 1)
            .toLocaleString("en-US", { month: "short" })
            .toUpperCase();

          setCardData(buildStats(acts, person, acts.length ? (acts.reduce((s, a) => s + (a.distance || 0), 0) / 1000) / (daysInMonth / 7) : 0, `#${monthShort} ${yy}`, monthLabel(target)));
          return;
        }

        // ----- YEARLY CARD: the wrap year's story (same year + data as /wrap) -----
        const wrapYear = currentWrapYear();
        if (embedded) {
          const acts = embedded.activities;
          const p = embedded.profile || {};
          const dates = acts.map((a: any) => new Date(a.start_date).getTime());
          const weeks = dates.length ? Math.max(1, Math.ceil((Math.max(...dates) - Math.min(...dates)) / (7 * 86400000))) : 1;
          setCardData(buildStats(
            acts,
            {
              name: `${p.firstname ?? ""} ${p.lastname ?? ""}`.trim() || "Runner",
              username: p.username || (p.firstname ? String(p.firstname).toLowerCase() : "athlete"),
              photo: p.profile || p.profile_medium,
            },
            acts.reduce((s: number, a: any) => s + (a.distance || 0), 0) / 1000 / weeks,
            `#${wrapYear}`,
            String(wrapYear),
          ));
          return;
        }
        if (isMockMode()) {
          const mp = getMockProfile();
          const mockActs = getMockActivities();
          setCardData(buildStats(mockActs, { name: `${mp.firstname} ${mp.lastname}`.trim(), username: mp.username }, (() => {
            const dates = mockActs.map((a) => new Date(a.start_date).getTime());
            const weeks = Math.max(1, Math.ceil((Math.max(...dates) - Math.min(...dates)) / (7 * 86400000)));
            return mockActs.reduce((s, a) => s + (a.distance || 0), 0) / 1000 / weeks;
          })(), `#${wrapYear}`, String(wrapYear)));
          return;
        }

        const profile = await getAthleteProfile();
        // Was getActivities(1, 200): the latest 200 of ANY year, labelled
        // "#2025". Now exactly the wrap year, matching the /wrap story.
        const rawActivities = await getAllActivities(wrapYear);
        if (!profile || !rawActivities) throw new Error("Failed to fetch data");
        const activities = rawActivities;
        if (!activities.length) throw new Error(`No runs logged in ${wrapYear} yet. Go run, then come back for your card.`);

        const dates = activities.map((a: any) => new Date(a.start_date).getTime());
        const diffWeeks = Math.max(1, Math.ceil((Math.max(...dates) - Math.min(...dates)) / (7 * 86400000)));
        const weeklyKm = activities.reduce((s: number, a: any) => s + (a.distance || 0), 0) / 1000 / diffWeeks;

        setCardData(
          buildStats(
            activities,
            {
              name: `${profile.firstname ?? ""} ${profile.lastname ?? ""}`.trim(),
              username: profile.username || profile.firstname || "athlete",
              photo: profile.profile || profile.profile_medium,
            },
            weeklyKm,
            `#${wrapYear}`,
            String(wrapYear)
          )
        );
      } catch (e: any) {
        setError(e?.message || "Could not load stats");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [monthly, monthParam, embedded]);

  function formatPace(paceMinPerKm: number) {
    const minutes = Math.floor(paceMinPerKm);
    const seconds = Math.round((paceMinPerKm - minutes) * 60);
    return `${minutes}:${String(seconds).padStart(2, "0")}`;
  }

  const handleDownload = async () => {
    if (!cardRef.current || !cardData) return;
    try {
      const canvas = await html2canvas(cardRef.current, { 
        scale: 3, // Higher scale for crisp text on mobile
        backgroundColor: null, // Transparent to respect rounded corners
        logging: false,
        useCORS: true,
        allowTaint: true,
        scrollX: 0,
        scrollY: -window.scrollY, // Fix for mobile scroll issues
        onclone: (clonedDoc) => {
            // Ensure the cloned card maintains the ideal width for layout consistency
            const card = clonedDoc.getElementById('strava-card');
            if (card) {
                card.style.transform = 'none'; // Remove hover effects
                // Freeze infinite sparkle animations at their base (perfect) state
                card.querySelectorAll<HTMLElement>('*').forEach((el) => { el.style.animation = 'none'; });
            }
        }
      });
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `runwrapped-${monthly ? resolvedMonth : currentWrapYear()}-${(cardData.name || "runner").replace(/\s/g, "-")}.png`;
        a.click();
        URL.revokeObjectURL(url);
      }, "image/png");
    } catch (e) {
      console.error("Failed to download card", e);
    }
  };

  const handleShare = async () => {
    if (!cardRef.current) return;
    try {
      const canvas = await html2canvas(cardRef.current, {
        scale: 3,
        backgroundColor: null,
        logging: false,
        useCORS: true,
        allowTaint: true,
        scrollX: 0,
        scrollY: -window.scrollY,
        onclone: (clonedDoc) => {
            const card = clonedDoc.getElementById('strava-card');
            if (card) {
                card.style.transform = 'none';
                card.querySelectorAll<HTMLElement>('*').forEach((el) => { el.style.animation = 'none'; });
            }
        }
      });
      canvas.toBlob(async (blob) => {
        if (!blob) return;
        const file = new File([blob], "strava-wrapped.png", { type: "image/png" });
        if (navigator.share && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: "My Strava Wrapped",
            text: "Check out my running stats!"
          });
        } else {
          // Fallback to download
          handleDownload();
        }
      }, "image/png");
    } catch (e) {
      console.error("Failed to share", e);
    }
  };

  if (embedded && (loading || error || !cardData)) {
    return (
      <div className="flex aspect-[9/16] w-[360px] items-center justify-center rounded-[32px] bg-[#171B36] p-8 text-center font-mono text-xs uppercase tracking-[0.3em] text-white/60">
        {loading ? "printing your card…" : error || "No card yet"}
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#05040a]">
        <div className="text-center">
          <p className="font-mono text-xs uppercase tracking-[0.4em] text-white/40">/ dealing</p>
          <p className="mt-3 font-grotesk text-4xl uppercase text-white">
            Your card is <span className="font-condiment normal-case text-[#FFB84D]">printing…</span>
          </p>
        </div>
      </div>
    );
  }

  if (error || !cardData) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#05040a] px-6 text-center">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.4em] text-white/40">/ empty hand</p>
          <p className="mt-3 font-grotesk text-4xl uppercase text-white">{error || "Failed to load data"}</p>
        </div>
      </div>
    );
  }

  const cardBlock = (
    <>

            {/* The Card — wallet-card look, dark theme: deep navy shell, solid
                colour stat cards. NOTE for html2canvas: solid hexes + simple
                gradients only, no backdrop-blur or color-mix inside this tree. */}
            <div id="strava-card" ref={cardRef} className="relative flex aspect-[9/16] w-full flex-col overflow-hidden rounded-[32px] bg-[#171B36] p-4 text-[#F2EFE4]">

              {/* Galaxy scene backdrop + legibility wash */}
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  backgroundImage: "url(/card-bg.webp)",
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }}
              />
              <div
                className="pointer-events-none absolute inset-0"
                style={{ background: "linear-gradient(180deg, rgba(23,27,54,0.6) 0%, rgba(23,27,54,0.18) 42%, rgba(23,27,54,0.25) 62%, rgba(23,27,54,0.65) 100%)" }}
              />

              {/* Header */}
              <div className="relative z-10 flex items-start justify-between">
                <div className="rounded-full bg-[#FFC53D] px-3 py-1">
                  <span className="font-mono text-[10px] tracking-[0.2em] text-[#3A2A00]">{cardData.badge}</span>
                </div>
                <div className="font-grotesk text-lg uppercase tracking-tight text-[#F2EFE4]">
                  RUNWRAPPED<span className="text-[#FFC53D]">.ME</span>
                </div>
              </div>

              {/* Main Content — nudged up so the bottom art (kid + dog) breathes */}
              <div className="relative z-10 mt-2 flex flex-1 flex-col items-center justify-center text-center -translate-y-9">

                {/* Profile Image */}
                <div className="relative mb-2">
                  <div className="relative z-10 h-16 w-16 overflow-hidden rounded-full border-4 border-[#FFC53D] bg-[#2D3B8E] md:h-20 md:w-20">
                    {displayImage ? (
                      <img
                        src={displayImage}
                        alt={cardData.name}
                        className="h-full w-full object-cover"
                        crossOrigin={displayImage.includes('/api/proxy') ? "anonymous" : undefined}
                        onError={() =>
                          // proxy copy failed → original photo; original failed → initial
                          setDisplayImage((cur) =>
                            cur?.includes("/api/proxy") ? cardData.originalProfilePhoto : undefined
                          )
                        }
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center font-grotesk text-3xl text-[#F2EFE4]">
                        {cardData.name.charAt(0)}
                      </div>
                    )}
                  </div>
                  <div className="absolute -right-3 top-0 text-2xl" style={{ animation: "card-bob 2.8s ease-in-out infinite" }}>✨</div>
                  <div className="absolute -left-3 bottom-0 text-2xl" style={{ animation: "card-bob-b 3.2s ease-in-out infinite" }}>⚡</div>
                </div>

                {/* Name & Title */}
                <h2 className="font-grotesk text-xl uppercase leading-none tracking-tight text-[#F2EFE4] md:text-2xl">
                  @{cardData.username}
                </h2>
                <p className="mt-1 font-condiment text-xl text-[#FFC53D]">
                  you the besh! 💅
                </p>

                {/* Row 1: Runs & Distance — wallet cards */}
                <div className="mt-4 grid w-full grid-cols-2 gap-2">
                  {/* Total Runs — navy */}
                  <div
                    className={`flex flex-col items-center justify-center overflow-hidden rounded-[14px] border border-white/10 bg-[#3A4CAD] p-2 transition duration-500 ease-out ${
                      on ? "translate-y-0 scale-100 opacity-100" : "translate-y-4 scale-90 opacity-0"
                    }`}
                    style={{ transitionDelay: "0.25s", boxShadow: "inset 0 3px 0 rgba(255,255,255,0.18)" }}
                  >
                    <span className="mb-0.5 text-base">👟</span>
                    <span className="whitespace-nowrap font-grotesk text-2xl leading-none text-white">
                      {runsCount}
                    </span>
                    <span className="mt-0.5 whitespace-nowrap font-mono text-[8px] uppercase tracking-[0.2em] text-white/60">Total Runs</span>
                  </div>

                  {/* Total Distance — yellow */}
                  <div
                    className={`flex flex-col items-center justify-center overflow-hidden rounded-[14px] bg-[#FFC53D] p-2 transition duration-500 ease-out ${
                      on ? "translate-y-0 scale-100 opacity-100" : "translate-y-4 scale-90 opacity-0"
                    }`}
                    style={{ transitionDelay: "0.35s", boxShadow: "inset 0 3px 0 rgba(0,0,0,0.08)" }}
                  >
                    <span className="mb-0.5 text-base">📏</span>
                    <div className="flex items-baseline gap-1">
                        <span className="whitespace-nowrap font-grotesk text-2xl leading-none text-[#3A2A00]">
                        {distCount.toLocaleString()}
                        </span>
                        <span className="whitespace-nowrap font-mono text-[10px] text-[#3A2A00]/70">KM</span>
                    </div>
                    <span className="mt-0.5 whitespace-nowrap font-mono text-[8px] uppercase tracking-[0.2em] text-[#3A2A00]/60">Distance</span>
                  </div>
                </div>

                {/* Row 2: Calories, Mins, Regrets — wallet cards */}
                <div className="mt-2 grid w-full grid-cols-3 gap-1.5">
                  {/* Calories — green */}
                  <div
                    className={`flex flex-col items-center justify-center overflow-hidden rounded-[12px] bg-[#2EBD85] p-1.5 transition duration-500 ease-out ${
                      on ? "translate-y-0 scale-100 opacity-100" : "translate-y-4 scale-90 opacity-0"
                    }`}
                    style={{ transitionDelay: "0.5s", boxShadow: "inset 0 3px 0 rgba(255,255,255,0.16)" }}
                  >
                    <span className="mb-0.5 text-sm">🔥</span>
                    <span className="whitespace-nowrap font-grotesk text-lg leading-none text-white">
                      {(calsCount / 1000).toFixed(1)}k
                    </span>
                    <span className="mt-0.5 whitespace-nowrap font-mono text-[7px] uppercase tracking-[0.2em] text-white/70">Cals</span>
                  </div>

                  {/* Total Minutes — red */}
                  <div
                    className={`flex flex-col items-center justify-center overflow-hidden rounded-[12px] bg-[#EF4444] p-1.5 transition duration-500 ease-out ${
                      on ? "translate-y-0 scale-100 opacity-100" : "translate-y-4 scale-90 opacity-0"
                    }`}
                    style={{ transitionDelay: "0.6s", boxShadow: "inset 0 3px 0 rgba(255,255,255,0.16)" }}
                  >
                    <span className="mb-0.5 text-sm">⏱️</span>
                    <span className="whitespace-nowrap font-grotesk text-lg leading-none text-white">
                      {minsCount.toLocaleString()}
                    </span>
                    <span className="mt-0.5 whitespace-nowrap font-mono text-[7px] uppercase tracking-[0.2em] text-white/70">Mins</span>
                  </div>

                  {/* 0 Regrets — light blue */}
                  <div
                    className={`flex flex-col items-center justify-center overflow-hidden rounded-[12px] bg-[#BEE1FF] p-1.5 transition duration-500 ease-out ${
                      on ? "translate-y-0 scale-100 opacity-100" : "translate-y-4 scale-90 opacity-0"
                    }`}
                    style={{ transitionDelay: "0.7s", boxShadow: "inset 0 3px 0 rgba(255,255,255,0.5)" }}
                  >
                    <span className="mb-0.5 text-sm">😎</span>
                    <span className="whitespace-nowrap font-grotesk text-lg leading-none text-[#0E2338]">
                      0
                    </span>
                    <span className="mt-0.5 whitespace-nowrap font-mono text-[7px] uppercase tracking-[0.2em] text-[#0E2338]/70">Regrets</span>
                  </div>
                </div>

                {/* Running Soul - Footer */}
                {cardData.animal && (
                  <div className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-2.5">
                    <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#FFC53D] bg-[#2D3B8E]">
                        <img
                           src={cardData.animal.image}
                           alt={cardData.animal.animal}
                           className="relative z-10 h-full w-full object-contain p-1.5"
                           crossOrigin="anonymous"
                        />
                    </div>
                    <div className="text-left leading-none">
                      <p className="mb-1 font-mono text-[9px] uppercase tracking-[0.2em] text-[#FFC53D]">Running Soul</p>
                      <p className="font-grotesk text-xl uppercase tracking-tight text-[#F2EFE4]">{cardData.animal.name}</p>
                    </div>
                  </div>
                )}

              </div>

            </div>

            {/* Action Buttons: on the board the card is scaled, so saving
                happens on the full-size card page instead */}
            {embedded ? (
              <Link
                to="/cards"
                className="flex w-full items-center justify-center gap-2 rounded-full bg-[#FFB84D] py-4 font-grotesk text-xl uppercase tracking-wide text-black transition-transform hover:scale-[1.02] active:scale-[0.97]"
              >
                <Download className="h-5 w-5" /> Save &amp; share
              </Link>
            ) : (
              <div className="flex w-full gap-4">
                <Button
                  onClick={handleDownload}
                  className="flex flex-1 items-center justify-center gap-2 rounded-full bg-[#FFB84D] py-6 font-grotesk text-xl uppercase tracking-wide text-black transition-transform hover:scale-[1.02]"
                >
                  <Download className="h-5 w-5" /> Download
                </Button>
                <Button
                  onClick={handleShare}
                  className="flex flex-1 items-center justify-center gap-2 rounded-full border border-white/20 bg-white/[0.05] py-6 font-grotesk text-xl uppercase tracking-wide text-white transition-colors hover:border-[#FFB84D] hover:text-[#FFB84D]"
                >
                  <Share2 className="h-5 w-5" /> Share
                </Button>
              </div>
            )}
    </>
  );

  if (embedded) {
    return (
      <div
        className={`flex w-[360px] flex-col items-center gap-5 transition duration-700 ease-out ${on ? "opacity-100" : "opacity-0"}`}
      >
        {cardBlock}
      </div>
    );
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#05040a]">
      {/* Deep-space backdrop, same system as Wrap / Recap */}
      <Starfield className="pointer-events-none absolute inset-0 h-full w-full" density={2.4} />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(142,123,232,0.12),transparent_60%)]" />

      {/* Navbar */}
      <Navigation />

      {/* Main Content */}
      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-sm flex-col items-center justify-center px-4 pb-10 pt-24">

        {/* Header */}
        <div className="mb-6 max-w-2xl text-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-[#FFB84D]">{monthly ? "/ monthly card" : "/ my card"}</p>
          <h1 className="mt-3 font-grotesk text-4xl uppercase leading-[0.9] text-white md:text-5xl">
            Your <span className="ml-[0.12em] mr-[0.4em] font-condiment normal-case tracking-normal text-[#FFB84D]">wrapped</span> card
          </h1>
        </div>

        {/* Card Container — sized by viewport height so the whole card is
            always on screen; width follows the 9/16 ratio. */}
        <div
          className={`flex flex-col items-center gap-6 transition duration-700 ease-out ${
            on ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0"
          }`}
          style={{ width: "min(100%, max(320px, calc(min(72vh, 620px) * 9 / 16)))" }}
        >
          {cardBlock}

            {/* Navigation Links - Minimal */}
            <div className="flex gap-6 pt-4">
              <Link to={monthly ? "/recap" : "/wrap"} className="font-mono text-xs uppercase tracking-[0.25em] text-white/60 transition-colors hover:text-white">
                ← Back to {monthly ? "your recap" : "your cards"}
              </Link>
            </div>
        </div>
      </div>
    </div>
  );
};

export default Cards;
