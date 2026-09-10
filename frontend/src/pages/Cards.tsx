import { useEffect, useState, useRef } from "react";
import { Download, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import html2canvas from "html2canvas";
import Navigation from "@/components/Navigation";
import Starfield from "@/components/Starfield";
import { getAthleteProfile, getActivities } from "../services/stravaAPI";
import { 
  calculateTotalDistance, 
  calculateTotalTime, 
  getAveragePace,
  findPersonalRecords 
} from "../utils/dataProcessor";
import { assignAnimal } from "../utils/animalPersonality";
import { isRunActivity } from "../utils/activityTypes";
import { isMockMode, getMockProfile, getMockActivities } from "@/utils/mockData";

const Cards = () => {
  const cardRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [cardData, setCardData] = useState<{
    name: string;
    username: string;
    profilePhoto?: string;
    originalProfilePhoto?: string;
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

  // Helper function to get proxied image URL
  const getProxiedImageUrl = (url: string): string => {
    const backendUrl = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';
    return `${backendUrl}/api/proxy/image?url=${encodeURIComponent(url)}`;
  };

  // Effect to attempt upgrading to proxy image for better download quality
  useEffect(() => {
    if (!cardData?.originalProfilePhoto) return;

    const originalUrl = cardData.originalProfilePhoto;
    const proxyUrl = getProxiedImageUrl(originalUrl);

    // Initially set to original to ensure immediate display
    setDisplayImage(originalUrl);

    // Try to load the proxy version in the background
    const img = new Image();
    img.src = proxyUrl;
    img.onload = () => {
      // If proxy loads successfully, switch to it (enables CORS-free download)
      setDisplayImage(proxyUrl);
    };
    img.onerror = () => {
      // If proxy fails (backend down), we just stay with the original
      // This prevents the broken image UI, though console might still show a network error
      console.warn("Backend proxy unreachable, using original profile image");
    };
  }, [cardData?.originalProfilePhoto]);

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        setError(null);

        if (isMockMode()) {
          const mockProfile = getMockProfile();
          // Run-only: card stats must exclude Walk/Ride/etc. (PHASE-2-PLAN §3).
          const mockActs = getMockActivities().filter(isRunActivity);
          const totalDistance = calculateTotalDistance(mockActs);
          const avgPaceNum = getAveragePace(mockActs);
          const totalMinutes = Math.round(mockActs.reduce((acc, c) => acc + c.moving_time, 0) / 60);
          const fastest = [...mockActs].sort((a, b) => b.average_speed - a.average_speed)[0];
          const longest = Math.max(...mockActs.map((a) => a.distance)) / 1000;
          const morningRuns = mockActs.filter((a) => new Date(a.start_date_local).getHours() >= 5 && new Date(a.start_date_local).getHours() < 11).length;
          const eveningRuns = mockActs.filter((a) => new Date(a.start_date_local).getHours() >= 17 && new Date(a.start_date_local).getHours() < 22).length;

          setCardData({
            name: `${mockProfile.firstname} ${mockProfile.lastname}`.trim(),
            username: mockProfile.username,
            profilePhoto: "",
            originalProfilePhoto: "",
            totalDistance: Math.round(totalDistance),
            totalRuns: mockActs.length,
            totalTime: Math.round(calculateTotalTime(mockActs)),
            totalMinutes,
            avgPace: formatPace(avgPaceNum),
            topGenre: morningRuns > eveningRuns ? "Morning Runner" : "Evening Warrior",
            calories: Math.round(mockActs.reduce((acc, c) => acc + c.calories, 0)),
            fastestPace: fastest ? formatPace(16.666666666667 / fastest.average_speed) : "-",
            longestRun: parseFloat(longest.toFixed(1)),
            animal: null,
          });
          setLoading(false);
          return;
        }

        const profile = await getAthleteProfile();
        const rawActivities = await getActivities(1, 200);
        if (!profile || !rawActivities) throw new Error("Failed to fetch data");
        const activities = rawActivities.filter(isRunActivity);
        if (!activities.length) throw new Error("No runs found. Log a run on Strava and come back!");

        const totalDistance = calculateTotalDistance(activities);
        const totalTime = calculateTotalTime(activities);
        const avgPaceNum = getAveragePace(activities);

        // Calculate total minutes directly
        const totalTimeSeconds = activities.reduce((acc: number, curr: any) => acc + (curr.moving_time || 0), 0);
        const totalMinutes = Math.round(totalTimeSeconds / 60);

        // Calculate additional stats
        // Calories
        const totalCalories = activities.reduce((acc: number, curr: any) => {
            if (curr.calories) return acc + curr.calories;
            if (curr.kilojoules) return acc + (curr.kilojoules * 0.239);
            return acc + ((curr.distance || 0) / 1000 * 60);
        }, 0);

        // Fastest Run
        const fastestRunObj = [...activities]
            .filter((a: any) => a.type === "Run")
            .sort((a: any, b: any) => (b.average_speed || 0) - (a.average_speed || 0))[0];
        const fastestPaceVal = fastestRunObj ? (16.666666666667 / (fastestRunObj.average_speed || 1)) : 0;

        // Longest Run
        const longestRunObj = [...activities]
            .filter((a: any) => a.type === "Run")
            .sort((a: any, b: any) => (b.distance || 0) - (a.distance || 0))[0];
        const longestRunDist = longestRunObj ? (longestRunObj.distance / 1000) : 0;

        // Determine top genre based on time of day
        const morningRuns = activities.filter((a: any) => {
          const hour = new Date(a.start_date_local).getHours();
          return hour >= 5 && hour < 11;
        }).length;
        const eveningRuns = activities.filter((a: any) => {
          const hour = new Date(a.start_date_local).getHours();
          return hour >= 17 && hour < 22;
        }).length;
        
        let topGenre = "Consistent Runner";
        if (morningRuns > eveningRuns && morningRuns > activities.length * 0.4) topGenre = "Morning Runner";
        else if (eveningRuns > activities.length * 0.4) topGenre = "Evening Warrior";

        // Calculate Animal Personality
        let animal = null;
        if (activities.length > 0) {
            const dates = activities.map((a: any) => new Date(a.start_date));
            const minDate = new Date(Math.min(...dates.map((d: any) => d.getTime())));
            const maxDate = new Date(Math.max(...dates.map((d: any) => d.getTime())));
            const diffTime = Math.abs(maxDate.getTime() - minDate.getTime());
            const diffWeeks = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24 * 7)));
            const weeklyDist = totalDistance / diffWeeks;
            animal = assignAnimal(avgPaceNum || 10, weeklyDist);
        }

        // Get proxied profile photo URL
        // Prefer high-res profile image, fallback to medium
        const photoUrl = profile.profile || profile.profile_medium;
        // We don't set the proxy URL immediately anymore, we let the effect handle the upgrade
        
        const stats = {
          name: `${profile.firstname ?? ""} ${profile.lastname ?? ""}`.trim() || "Runner",
          username: profile.username || profile.firstname || "athlete",
          profilePhoto: photoUrl, // Default to original
          originalProfilePhoto: photoUrl,
          totalDistance: Math.round(totalDistance),
          totalRuns: activities.length,
          totalTime: Math.round(totalTime),
          totalMinutes,
          avgPace: avgPaceNum ? formatPace(avgPaceNum) : "-",
          topGenre,
          calories: Math.round(totalCalories),
          fastestPace: fastestPaceVal ? formatPace(fastestPaceVal) : "-",
          longestRun: parseFloat(longestRunDist.toFixed(1)),
          animal
        };

        setCardData(stats);
      } catch (e: any) {
        setError(e?.message || "Could not load stats");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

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
            }
        }
      });
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `strava-wrapped-${(cardData.name || "runner").replace(/\s/g, "-")}.png`;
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

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#05040a]">
      {/* Deep-space backdrop, same system as Wrap / Recap */}
      <Starfield className="pointer-events-none absolute inset-0 h-full w-full" density={2.4} />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(142,123,232,0.12),transparent_60%)]" />

      {/* Navbar */}
      <Navigation />

      {/* Main Content */}
      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-sm flex-col items-center justify-center px-4 pb-16 pt-28">

        {/* Header */}
        <div className="mb-10 max-w-2xl text-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-[#FFB84D]">/ my card</p>
          <h1 className="mt-4 font-grotesk text-5xl uppercase leading-[0.9] text-white md:text-6xl">
            Your <span className="font-condiment normal-case tracking-normal text-[#FFB84D]">wrapped</span> card
          </h1>
          <p className="mt-4 font-mono text-sm text-white/55">
            Ready to share your 2025 story?
          </p>
        </div>

        {/* Card Container */}
        <div className="flex w-full flex-col items-center gap-8">

            {/* The Card — pastel butter, same Option B family as the Wrap cards.
                NOTE for html2canvas: solid hexes + simple gradients only, no
                backdrop-blur or color-mix inside this tree. */}
            <div id="strava-card" ref={cardRef} className="relative flex aspect-[9/16] w-full flex-col overflow-hidden rounded-[32px] bg-[#FFE9A8] p-5 text-[#332800]">

              {/* Paper sheen + dot texture */}
              <div className="pointer-events-none absolute inset-0 opacity-50"
                   style={{ background: 'radial-gradient(ellipse 90% 55% at 50% -10%, rgba(255,255,255,0.7), transparent 60%)' }}>
              </div>
              <div className="pointer-events-none absolute inset-0 opacity-[0.08]"
                   style={{ backgroundImage: 'radial-gradient(rgba(0,0,0,0.55) 1px, transparent 1px)', backgroundSize: '20px 20px' }}>
              </div>

              {/* Header */}
              <div className="relative z-10 mb-2 flex items-start justify-between">
                <div className="rounded-full bg-[#332800] px-3 py-1">
                  <span className="font-mono text-xs tracking-[0.2em] text-[#FFE9A8]">#2025</span>
                </div>
                <div className="font-grotesk text-xl uppercase tracking-tight text-[#332800]">
                  RUNWRAPPED<span className="text-[#6E5510]">.ME</span>
                </div>
              </div>

              {/* Main Content */}
              <div className="relative z-10 mt-1 flex flex-1 flex-col items-center text-center">

                {/* Profile Image */}
                <div className="relative mb-4">
                  <div className="relative z-10 h-32 w-32 overflow-hidden rounded-full border-4 border-[#332800] bg-white">
                    {displayImage ? (
                      <img
                        src={displayImage}
                        alt={cardData.name}
                        className="h-full w-full object-cover"
                        crossOrigin={displayImage.includes('/api/proxy') ? "anonymous" : undefined}
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-[#332800] font-grotesk text-5xl text-[#FFE9A8]">
                        {cardData.name.charAt(0)}
                      </div>
                    )}
                  </div>
                  <div className="absolute -right-4 top-0 text-4xl">✨</div>
                  <div className="absolute -left-4 bottom-0 text-4xl">⚡</div>
                </div>

                {/* Name & Title */}
                <h2 className="mb-1 font-grotesk text-3xl uppercase leading-none tracking-tight text-[#332800]">
                  @{cardData.username}
                </h2>
                <div className="mb-6 flex flex-col items-center">
                  <p className="font-condiment text-3xl text-[#6E5510]">
                    you the besh! 💅
                  </p>
                </div>

                {/* Row 1: Runs & Distance */}
                <div className="mb-3 grid w-full grid-cols-2 gap-3">
                  {/* Total Runs */}
                  <div className="flex flex-col items-center justify-center rounded-[16px] bg-[#1C2A72] p-3">
                    <span className="mb-1 text-xl">👟</span>
                    <span className="whitespace-nowrap font-grotesk text-3xl leading-none text-white">
                      {cardData.totalRuns}
                    </span>
                    <span className="whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.2em] text-white/60">Total Runs</span>
                  </div>

                  {/* Total Distance */}
                  <div className="relative flex flex-col items-center justify-center overflow-hidden rounded-[16px] bg-[#332800] p-3">
                    <div className="absolute left-0 top-0 h-1 w-full bg-[#F5C518]"></div>
                    <span className="mb-1 text-xl">📏</span>
                    <div className="flex items-baseline gap-1">
                        <span className="whitespace-nowrap font-grotesk text-3xl leading-none text-white">
                        {Math.round(cardData.totalDistance).toLocaleString()}
                        </span>
                        <span className="whitespace-nowrap font-mono text-xs text-[#F5C518]">KM</span>
                    </div>
                    <span className="whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.2em] text-white/60">Distance</span>
                  </div>
                </div>

                {/* Row 2: Calories, Mins, Regrets */}
                <div className="grid w-full grid-cols-3 gap-2">
                  {/* Calories */}
                  <div className="flex flex-col items-center justify-center rounded-[16px] bg-[#FFD3B6] p-2">
                    <span className="mb-1 text-lg">🔥</span>
                    <span className="whitespace-nowrap font-grotesk text-xl leading-none text-[#3A1A0E]">
                      {(cardData.calories / 1000).toFixed(1)}k
                    </span>
                    <span className="whitespace-nowrap font-mono text-[8px] uppercase tracking-[0.2em] text-[#3A1A0E]/70">Cals</span>
                  </div>

                  {/* Total Minutes */}
                  <div className="flex flex-col items-center justify-center rounded-[16px] bg-[#5E1B2E] p-2">
                    <span className="mb-1 text-lg">⏱️</span>
                    <span className="whitespace-nowrap font-grotesk text-xl leading-none text-white">
                      {cardData.totalMinutes.toLocaleString()}
                    </span>
                    <span className="whitespace-nowrap font-mono text-[8px] uppercase tracking-[0.2em] text-white/60">Mins</span>
                  </div>

                  {/* 0 Regrets */}
                  <div className="flex flex-col items-center justify-center rounded-[16px] bg-[#BEE1FF] p-2">
                    <span className="mb-1 text-lg">😎</span>
                    <span className="whitespace-nowrap font-grotesk text-xl leading-none text-[#0E2338]">
                      0
                    </span>
                    <span className="whitespace-nowrap font-mono text-[8px] uppercase tracking-[0.2em] text-[#0E2338]/70">Regrets</span>
                  </div>
                </div>

                {/* Running Soul - Footer */}
                {cardData.animal && (
                  <div className="mt-4 flex w-full items-center gap-4 rounded-2xl border border-black/10 bg-black/[0.05] p-3">
                    <div className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#332800] bg-white">
                        <img
                           src={cardData.animal.image}
                           alt={cardData.animal.animal}
                           className="relative z-10 h-full w-full object-contain p-1.5"
                           crossOrigin="anonymous"
                        />
                    </div>
                    <div className="text-left leading-none">
                      <p className="mb-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[#6E5510]">Running Soul</p>
                      <p className="font-grotesk text-2xl uppercase tracking-tight text-[#332800]">{cardData.animal.name}</p>
                    </div>
                  </div>
                )}

              </div>

            </div>

            {/* Action Buttons */}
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

            {/* Navigation Links - Minimal */}
            <div className="flex gap-6 pt-4">
              <a href="/dashboard" className="font-mono text-xs uppercase tracking-[0.25em] text-white/60 transition-colors hover:text-white">
                ← Back to Hub
              </a>
            </div>
        </div>
      </div>
    </div>
  );
};

export default Cards;
