import type { WrapStats } from "@/hooks/useWrapData";
import { BOLD_THEMES, fmtPace, pickDistanceAnalogy } from "@/components/wrapCards";

/** One stage of the race: a gantry over the track + a billboard beside it. */
export type Chapter = {
  id: string;
  /** Position along the course, 0..1 (also = share of the scroll). */
  u: number;
  /** Big headline on the gantry spanning the track. */
  gantry: string;
  /** Which side of the track the billboard stands on. */
  side: 1 | -1;
  /** Billboard content. */
  kicker: string;
  title: string;
  big: string;
  unit?: string;
  note: string;
  /** Card palette from the Wrap's BOLD_THEMES, so race cards match the site. */
  theme: keyof typeof BOLD_THEMES;
};

const fmtHours = (min: number) => {
  const h = Math.floor(min / 60);
  return h >= 1 ? `${h}h ${Math.round(min % 60)}m` : `${Math.round(min)}m`;
};

export const buildChapters = (s: WrapStats, year: number): Chapter[] => {
  const analogy = pickDistanceAnalogy(s.totalKm);
  const longestKm = s.topLongestRuns[0] ? s.topLongestRuns[0].distance / 1000 : 0;
  const fastestPace = s.fastest?.average_speed ? 1000 / (s.fastest.average_speed * 60) : 0;
  const activeDays = s.runDates?.size ?? 0;

  return [
    {
      id: "start", theme: "navy", u: 0.035, gantry: "START", side: -1,
      kicker: `${year} · the season`, title: "Your year, start to finish.",
      big: String(activeDays), unit: "days you showed up",
      note: "Every one of them is on this course. Let's run it back.",
    },
    {
      id: "distance", theme: "china", u: 0.16, gantry: "THE LONG WAY", side: 1,
      kicker: "Total distance", title: `${analogy.emoji} ${analogy.label}`,
      big: s.totalKm.toFixed(1), unit: "km",
      note: `${Math.round(analogy.pct)}% of the way — ${analogy.blurb}.`,
    },
    {
      id: "time", theme: "dream", u: 0.29, gantry: "TIME ON FEET", side: -1,
      kicker: "Moving time", title: "Clock never lies.",
      big: fmtHours(s.totalMinutes), note: `${s.calories.toLocaleString()} calories burned on the way.`,
    },
    {
      id: "longest", theme: "alps", u: 0.42, gantry: "THE BIG ONE", side: 1,
      kicker: "Longest run", title: s.topLongestRuns[0]?.name || "Your longest day out",
      big: longestKm.toFixed(1), unit: "km",
      note: "The day you kept going when stopping was an option.",
    },
    {
      id: "fastest", theme: "savanna", u: 0.55, gantry: "QUICKEST LEGS", side: -1,
      kicker: "Fastest pace", title: s.fastest?.name || "Your fastest run",
      big: fmtPace(fastestPace), unit: "min/km",
      note: "Somebody had somewhere to be.",
    },
    {
      id: "month", theme: "peach", u: 0.68, gantry: `HELLO, ${s.bestMonthName.toUpperCase()}`, side: 1,
      kicker: "Best month", title: `${s.bestMonthName} was your month.`,
      big: String(s.bestMonthCount), unit: "runs",
      note: `${s.elevation.toLocaleString()} m climbed across the year, too.`,
    },
    {
      id: "soul", theme: "jungle", u: 0.81, gantry: "RUNNING SOUL", side: -1,
      kicker: "Your running animal", title: s.animal.name,
      big: s.animal.animal.toUpperCase(), note: s.animal.desc,
    },
    {
      id: "finish", theme: "lavender", u: 0.965, gantry: "FINISH", side: 1,
      kicker: `${year} · finished`, title: "That's a wrap.",
      big: s.totalKm.toFixed(0), unit: "km in the bank",
      note: "Grab your finisher card and flex it.",
    },
  ];
};

/** Index of the chapter the runner is currently in (the last one passed). */
export const chapterIndexAt = (chapters: Chapter[], u: number) => {
  let idx = 0;
  chapters.forEach((c, i) => {
    if (u >= c.u - 0.06) idx = i;
  });
  return idx;
};
