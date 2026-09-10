/**
 * Run-only regression tests (PHASE-2-PLAN §3).
 * No test runner dependency — bundle with esbuild, run with node:
 *   npx esbuild src/utils/__tests__/runFilter.test.ts --bundle --platform=node --format=cjs --outfile=$env:TEMP/runFilter.test.cjs
 *   node $env:TEMP/runFilter.test.cjs
 */
import assert from "node:assert";
import { RUN_TYPES, isRunActivity } from "../activityTypes";
import {
  calculateTotalDistance,
  calculateTotalTime,
  getAveragePace,
  findPersonalRecords,
  getMonthlyStats,
} from "../dataProcessor";
import { computePeriodStats, filterByMonth } from "../periodStats";

// 1 Ride (20 km) + 1 Walk (5 km) + 1 Run (10 km) — the plan's acceptance case.
const mixed = [
  { type: "Ride", distance: 20000, moving_time: 3600, total_elevation_gain: 100, start_date: "2025-11-01T10:00:00Z", start_date_local: "2025-11-01T15:30:00" },
  { type: "Walk", distance: 5000, moving_time: 3600, total_elevation_gain: 10, start_date: "2025-11-02T10:00:00Z", start_date_local: "2025-11-02T15:30:00" },
  { type: "Run", distance: 10000, moving_time: 3600, total_elevation_gain: 50, start_date: "2025-11-03T10:00:00Z", start_date_local: "2025-11-03T15:30:00", average_speed: 2.78 },
];

assert.deepEqual([...RUN_TYPES].sort(), ["Run", "TrailRun", "VirtualRun"]);
assert.equal(isRunActivity({ type: "Run" }), true);
assert.equal(isRunActivity({ type: "TrailRun" }), true);
assert.equal(isRunActivity({ type: "VirtualRun" }), true);
assert.equal(isRunActivity({ sport_type: "Run" }), true);
assert.equal(isRunActivity({ type: "Ride" }), false);
assert.equal(isRunActivity({ type: "Walk" }), false);
assert.equal(isRunActivity({ type: "Swim" }), false);
assert.equal(isRunActivity(null), false);

assert.equal(calculateTotalDistance(mixed), 10, "distance must be run-only (10 km)");
assert.equal(calculateTotalTime(mixed), 1, "time must be run-only (1 h)");
assert.equal(calculateTotalDistance(mixed, { includeAll: true }), 35, "escape hatch keeps all-sports");
assert.equal(getAveragePace(mixed), 6, "avg pace from the run only");

const prs = findPersonalRecords(mixed);
assert.equal(prs.longestRun?.type, "Run");

const monthly = getMonthlyStats(mixed);
assert.equal(monthly.length, 1);
assert.equal(monthly[0].totalKm, 10);
assert.equal(monthly[0].count, 1);

const stats = computePeriodStats(mixed)!;
assert.equal(stats.totalKm, 10);
assert.equal(stats.count, 1);
assert.equal(stats.activeDays, 1);
assert.equal(filterByMonth(mixed, "2025-11").length, 3, "month filter keeps all types; run filter applies in stats");

console.log("run-only tests: all passed");
