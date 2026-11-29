import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import Navigation from "@/components/Navigation";
import Starfield from "@/components/Starfield";
import ChatInterface from "@/components/ChatInterface";
import { Check, Flame, Sparkles, Download, Share2, MessageSquare } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { generateRoast, chatWithAI } from "../services/roastAPI";
import { getStoredToken } from "../services/stravaAuth";
import { isMockMode, getMockProfile, getMockActivities } from "@/utils/mockData";

type PageState = "pricing" | "analyzing" | "roast" | "chat" | "summary";

const MOCK_ROAST = `Ah, there you are — the human equivalent of a low-battery warning: impossible to ignore, mildly alarming, and somehow always at 4%.\n\nYou logged 12 runs this month, which sounds impressive until you notice most were 3 km "shakeouts" that shook absolutely nothing loose. Your longest was 21.1 km — brave, considering the last hour was powered purely by spite and a podcast.\n\nYour average pace of 5:47 /km is what scientists call "confident jogging." Your fastest split appeared only when a dog chased you for 400 glorious meters.\n\nConsistency score: 4/10. Your training plan has the structure of a dream about another dream. The only streak you've maintained is skipping strength work — 47 weeks and counting.\n\nVerdict: your shoes deserve an apology, and your sofa has never been prouder of its most loyal tenant. 🏃‍♂️💨`;

interface RoastStat {
  label: string;
  value: string;
  comment?: string;
}

const buildMockRoast = () => {
  const runs = getMockActivities();
  const dists = runs.map((a) => (a.distance || 0) / 1000);
  const totalKm = dists.reduce((s, d) => s + d, 0);
  const totalMin = runs.reduce((s, a) => s + (a.elapsed_time || a.moving_time || 0) / 60, 0);
  const avgPace = totalKm > 0 ? totalMin / totalKm : 0;
  const fmtPace = (min: number) =>
    `${Math.floor(min)}:${String(Math.round((min % 1) * 60)).padStart(2, "0")}`;
  const profile = getMockProfile();
  return {
    roastText: MOCK_ROAST,
    athlete: {
      name: `${profile.firstname} ${profile.lastname}`,
      location: profile.city,
      photo: profile.profile,
    },
    analysisStats: [
      { label: "Total distance", value: `${totalKm.toFixed(1)} km` },
      { label: "Runs logged", value: String(runs.length) },
      { label: "Avg pace", value: `${fmtPace(avgPace)} /km` },
      { label: "Longest run", value: `${Math.max(...dists).toFixed(1)} km` },
      { label: "Shortest run", value: `${Math.min(...dists).toFixed(1)} km` },
      { label: "Consistency", value: "4/10" },
    ] as RoastStat[],
    rawStats: {
      totalDistance: totalKm.toFixed(1),
      runs: runs.length,
      avgPace: fmtPace(avgPace),
      longestRun: Math.max(...dists).toFixed(1),
      shortestRun: Math.min(...dists).toFixed(1),
      consistencyScore: 4,
    },
  };
};

const Roast = () => {
  const [pageState, setPageState] = useState<PageState>("pricing");
  const [loadingMessage, setLoadingMessage] = useState("");
  const [progress, setProgress] = useState(0);
  const [roastText, setRoastText] = useState<string>("");
  const [analysisStats, setAnalysisStats] = useState<any>(null);
  const [rawStats, setRawStats] = useState<any>(null);
  const [athlete, setAthlete] = useState<any>(null);
  const [messageCount, setMessageCount] = useState(0);
  const { toast } = useToast();
  const navigate = useNavigate();

  const loadingMessages = [
    "Analyzing 247.3 km of data...",
    "Calculating pace inconsistencies...",
    "Detecting lazy Sundays...",
    "Finding excuses in your calendar...",
    "Preparing roast... 🔥",
  ];

  // Check for stored roast on mount
  useEffect(() => {
    if (isMockMode()) return; // mock sessions always regenerate fresh
    const storedRoast = localStorage.getItem("strava_roast_data");
    if (storedRoast) {
      try {
        const parsed = JSON.parse(storedRoast);
        if (parsed.roastText && parsed.athlete) {
          setRoastText(parsed.roastText);
          setRawStats(parsed.rawStats);
          setAnalysisStats(parsed.analysisStats);
          setAthlete(parsed.athlete);
          setPageState("roast");
        }
      } catch (e) {
        console.error("Failed to parse stored roast", e);
        localStorage.removeItem("strava_roast_data");
      }
    }
  }, []);

  useEffect(() => {
    if (pageState !== "analyzing") return;
    let messageIndex = 0;
    let progressValue = 0;

    const messageInterval = setInterval(() => {
      if (messageIndex < loadingMessages.length) {
        setLoadingMessage(loadingMessages[messageIndex]);
        messageIndex++;
      }
    }, 1200);

    const progressInterval = setInterval(() => {
      progressValue = Math.min(progressValue + 2, 95); // cap until data lands
      setProgress(progressValue);
    }, 100);

    const finishRoast = (
      roastContent: string,
      statsData: any,
      athleteData: any,
      statsList: RoastStat[]
    ) => {
      setRoastText(roastContent);
      setRawStats(statsData);
      setAthlete(athleteData);
      setAnalysisStats(statsList);
      setProgress(100);
      if (!isMockMode()) {
        localStorage.setItem(
          "strava_roast_data",
          JSON.stringify({
            roastText: roastContent,
            rawStats: statsData,
            analysisStats: statsList,
            athlete: athleteData,
          })
        );
      }
      setTimeout(() => setPageState("roast"), 300);
    };

    // Kick off backend roast generation
    (async () => {
      try {
        // Mock session: no backend / LLM key needed — screens preview only
        if (isMockMode()) {
          const mock = buildMockRoast();
          setTimeout(() => finishRoast(mock.roastText, mock.rawStats, mock.athlete, mock.analysisStats), 3800);
          return;
        }
        const token = getStoredToken();
        if (!token?.access_token) {
          throw new Error("Please login with Strava first");
        }
        const result = await generateRoast(token.access_token);

        const roastContent = result.roast || "No roast generated";
        const statsData = result.stats || null;

        // Build simple stats list for display
        const s = result.stats || {};
        const statsList = [
          s.longestRun ? { label: "Longest run", value: `${s.longestRun} km` } : null,
          s.shortestRun ? { label: "Shortest run", value: `${s.shortestRun} km` } : null,
          s.avgPace ? { label: "Avg pace", value: `${s.avgPace} /km` } : null,
          s.totalDistance ? { label: "Total distance", value: `${s.totalDistance} km` } : null,
          s.consistencyScore ? { label: "Consistency score", value: `${s.consistencyScore}/10` } : null,
        ].filter(Boolean) as RoastStat[];

        finishRoast(roastContent, statsData, result.athlete, statsList);
      } catch (e: any) {
        console.error("Roast generation error:", e);
        clearInterval(progressInterval);
        clearInterval(messageInterval);
        toast({ title: "Roast failed", description: e?.response?.data?.error || e?.message || "Try again later", variant: "destructive" });
        setPageState("pricing");
      }
    })();

    return () => {
      clearInterval(messageInterval);
      clearInterval(progressInterval);
    };
  }, [pageState, toast]);

  const handleStartRoast = () => {
    setPageState("analyzing");
  };

  const handleDownload = () => {
    const blob = new Blob([roastText || "No roast generated."], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "runwrapped-roast.txt";
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Downloaded!", description: "Your roast report is saved 📄" });
  };

  const handleShare = () => {
    navigator.clipboard
      .writeText(roastText || "")
      .then(() => toast({ title: "Copied!", description: "Roast copied to clipboard 🔥" }))
      .catch(() => toast({ title: "Copy failed", variant: "destructive" }));
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#05040a] text-white">
      <Starfield className="pointer-events-none absolute inset-0 h-full w-full" density={2.4} />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(142,123,232,0.12),transparent_60%)]" />
      <Navigation />

      <div className="container relative z-10 mx-auto px-4 pb-12 pt-28 md:pt-32">
        <div className="grid min-h-[80vh] items-start gap-12 lg:grid-cols-2">
          {/* Left Column: Content */}
          <div className="space-y-8 lg:sticky lg:top-28">
            <div className="space-y-4">
              <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-[#FFB84D]">/ roast</p>
              <h1 className="font-grotesk text-6xl uppercase leading-[0.9] tracking-tight md:text-8xl">
                Get <span className="font-condiment normal-case tracking-normal text-[#FFB84D]">roasted</span> 🔥
              </h1>
              <p className="max-w-xl font-mono text-sm leading-relaxed text-white/60 md:text-base">
                AI reads your runs and says the quiet part out loud. Can you handle it?
              </p>
            </div>

            <div className="space-y-4 pt-4">
              {[
                "Full AI roast of your training data",
                "Personalized insights & analysis",
                "Brutally honest feedback",
              ].map((line) => (
                <div key={line} className="flex items-center gap-3 text-white/80">
                  <div className="rounded-full bg-[#FFB84D]/10 p-2 text-[#FFB84D]">
                    <Check className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-sm md:text-base">{line}</span>
                </div>
              ))}

              {/* Generate Button Moved Here */}
              <div className="pt-8">
                <Button
                  onClick={handleStartRoast}
                  className="w-full rounded-full bg-[#FFB84D] px-12 py-7 font-grotesk text-2xl uppercase tracking-wide text-black transition-transform hover:scale-105 hover:bg-[#FFC86B] md:w-auto"
                >
                  Generate roast 🔥
                </Button>
              </div>
            </div>
          </div>

          {/* Right Column: Dynamic Content */}
          <div className="flex w-full justify-center lg:justify-end">
            {pageState === "pricing" && (
              <div className="relative w-full max-w-[500px] overflow-hidden rounded-[28px] bg-[#FFD3B6] p-8 text-[#3A1A0E]">
                <div className="pointer-events-none absolute inset-0 opacity-50"
                  style={{ background: "radial-gradient(ellipse 90% 55% at 50% -10%, rgba(255,255,255,0.7), transparent 60%)" }} />

                <div className="relative z-10 flex min-h-[400px] flex-col items-center justify-center space-y-8 py-12 text-center">
                  <div className="flex h-32 w-32 items-center justify-center rounded-full border-2 border-[#3A1A0E]/20 bg-black/[0.05]">
                    <Flame className="h-14 w-14 text-[#7A3A22]" />
                  </div>

                  <div className="space-y-4">
                    <h3 className="font-grotesk text-4xl uppercase tracking-tight">
                      Your roast awaits
                    </h3>
                    <p className="mx-auto max-w-xs font-mono text-sm leading-relaxed text-[#3A1A0E]/70">
                      Hit generate and let the AI say what your legs already know.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {pageState === "analyzing" && (
              <div className="w-full max-w-[500px] rounded-[28px] border border-white/10 bg-white/[0.03] p-12">
                <div className="space-y-8 py-8 text-center">
                  <div className="relative mx-auto h-24 w-24">
                    <div className="absolute inset-0 animate-ping rounded-full bg-[#FFB84D]/20" />
                    <div className="relative flex h-full w-full items-center justify-center rounded-full border-2 border-[#FFB84D]/50 bg-black">
                      <Flame className="h-10 w-10 animate-pulse text-[#FFB84D]" />
                    </div>
                  </div>

                  <div className="space-y-4">
                    <h3 className="animate-pulse font-mono text-sm uppercase tracking-[0.2em] text-white/80">
                      {loadingMessage}
                    </h3>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full bg-[#FFB84D] transition-[width,background-color] duration-300 ease-out"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    <p className="font-mono text-xs text-white/40">
                      {progress}% Complete
                    </p>
                  </div>
                </div>
              </div>
            )}

            {pageState === "roast" && (
              <div className="w-full max-w-[600px]">
                <div className="relative overflow-hidden rounded-[28px] bg-[#FFD3B6] p-8 text-[#3A1A0E]">
                  <div className="pointer-events-none absolute inset-0 opacity-50"
                    style={{ background: "radial-gradient(ellipse 90% 55% at 50% -10%, rgba(255,255,255,0.7), transparent 60%)" }} />

                  {/* Content */}
                  <div className="relative z-10 mb-8">
                    <div className="mb-4 flex items-center gap-2">
                      <Flame className="h-5 w-5 text-[#7A3A22]" />
                      <span className="font-mono text-[11px] uppercase tracking-[0.3em] text-[#7A3A22]">AI roast generated</span>
                    </div>
                    <p className="whitespace-pre-wrap font-mono text-base leading-relaxed text-[#3A1A0E] md:text-lg">
                      {roastText || "No roast generated. Please try again."}
                    </p>

                    {analysisStats && analysisStats.length > 0 && (
                      <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {analysisStats.map((s: RoastStat) => (
                          <div key={s.label} className="rounded-xl border border-black/10 bg-black/[0.04] px-3 py-2 text-left">
                            <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#3A1A0E]/60">{s.label}</p>
                            <p className="mt-0.5 font-grotesk text-lg uppercase leading-none text-[#3A1A0E]">{s.value}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Footer */}
                  <div className="relative z-10 flex items-center justify-between border-t border-black/10 pt-6">
                    <div className="flex items-center gap-4">
                      {athlete?.photo && (
                        <img
                          src={athlete.photo}
                          alt={athlete.name}
                          className="h-14 w-14 rounded-full border-2 border-[#3A1A0E]/20 object-cover"
                        />
                      )}
                      <div>
                        <p className="font-grotesk text-xl uppercase leading-none tracking-tight">{athlete?.name || "Athlete"}</p>
                        {athlete?.location && (
                          <p className="mt-1 font-mono text-xs uppercase tracking-[0.2em] text-[#7A3A22]">{athlete.location}</p>
                        )}
                      </div>
                    </div>
                    <div className="rounded-full border border-black/10 bg-black/[0.05] px-3 py-1">
                      <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#3A1A0E]/60">Gemini AI</span>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-6 grid grid-cols-3 gap-3 md:gap-4">
                  <Button
                    onClick={handleDownload}
                    className="rounded-2xl bg-[#FFB84D] py-6 font-grotesk text-base uppercase tracking-wide text-black transition-transform hover:scale-[1.02] hover:bg-[#FFC86B] md:text-lg"
                  >
                    <Download className="mr-2 h-5 w-5" />
                    Save
                  </Button>
                  <Button
                    onClick={() => setPageState("chat")}
                    className="rounded-2xl border border-white/15 bg-white/[0.04] py-6 font-grotesk text-base uppercase tracking-wide text-white transition-colors hover:border-[#FFB84D] hover:text-[#FFB84D] md:text-lg"
                  >
                    <MessageSquare className="mr-2 h-5 w-5" />
                    Chat
                  </Button>
                  <Button
                    onClick={handleShare}
                    className="rounded-2xl border border-white/15 bg-white/[0.04] py-6 font-grotesk text-base uppercase tracking-wide text-white transition-colors hover:border-[#FFB84D] hover:text-[#FFB84D] md:text-lg"
                  >
                    <Share2 className="mr-2 h-5 w-5" />
                    Share
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {pageState === "chat" && (
        <div className="fixed inset-0 z-50 animate-in bg-[#05040a] duration-300 slide-in-from-bottom">
          <ChatInterface
            roastText={roastText}
            userData={rawStats}
            onEndSession={(count) => {
              if (count) setMessageCount(count);
              setPageState("summary");
            }}
          />
        </div>
      )}

      {pageState === "summary" && (
        <div className="fixed inset-0 z-50 flex animate-in items-center justify-center bg-black/80 px-6 backdrop-blur-sm duration-300 fade-in">
          <Card className="w-full max-w-xl rounded-[28px] border-white/10 bg-[#141317] p-12 text-center">
            <div className="mx-auto mb-8 flex h-20 w-20 items-center justify-center rounded-full bg-[#FFB84D]/10">
              <Sparkles className="h-10 w-10 text-[#FFB84D]" />
            </div>
            <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-[#FFB84D]">/ debrief</p>
            <h2 className="mb-4 mt-3 font-grotesk text-4xl uppercase tracking-tight text-white">
              Session Complete
            </h2>
            <p className="mb-8 font-mono text-sm text-white/60">
              You exchanged {messageCount} message{messageCount === 1 ? "" : "s"} with your AI coach
            </p>
            <div className="space-y-4">
              <Button
                onClick={handleDownload}
                className="w-full rounded-xl bg-[#FFB84D] py-6 font-grotesk text-lg uppercase tracking-wide text-black hover:bg-[#e6a63d]"
              >
                Download Report
              </Button>
              <Button
                onClick={() => navigate("/dashboard")}
                className="w-full rounded-xl border border-white/20 bg-transparent py-6 font-grotesk text-lg uppercase tracking-wide text-white hover:bg-white/10 hover:text-white"
              >
                Back to Dashboard
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
};

export default Roast;
