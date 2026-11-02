// Parses, evaluates, and calls the REAL Node analysis functions, then writes
// golden JSON to backend-go/internal/handlers/testdata/ for the Go parity
// tests to consume.
//
// Usage: node extract-node-roast.js
const fs = require('fs');
const path = require('path');
const Module = require('module');
const vm = require('vm');

const controllerPath = path.join(__dirname, '..', '..', 'src', 'controllers', 'roastController.js');
const src = fs.readFileSync(controllerPath, 'utf8');

// Compile the controller the same way require() does: Module.wrap gives it a
// (exports, require, module, __filename, __dirname) head whose `require` and
// `__dirname` resolve relative to src/controllers, exactly like a real load.
const mod = new Module(controllerPath, module.parent);
mod.filename = controllerPath;
mod.paths = Module._nodeModulePaths(path.dirname(controllerPath));
mod.require = (name) => Module._load(name, mod, false);

const wrapped = `(function (exports, require, module, __filename, __dirname) { ${src}\n;global.__parity = { analyzeRunningData, calculateConsistencyScore, formatPace, generateInsights }; });`;
const init = eval(wrapped);
init(mod.exports, mod.require, mod, controllerPath, path.dirname(controllerPath));

const P = global.__parity;
if (!P || !P.analyzeRunningData) {
  console.error('FATAL: could not expose Node analysis functions');
  process.exit(1);
}

const outDir = path.join(__dirname, '..', '..', '..', 'backend-go', 'internal', 'handlers', 'testdata');
fs.mkdirSync(outDir, { recursive: true });

// ---- Fixture A: mixed run/rider activities over ~25 days ----
// dates are "N days ago" (POSITIVE number!) with the wall clock pinned to a
// local hour, so lastWeek/lastMonth counts AND morning/evening bins are
// deterministic on whichever machine runs the parity tests (same TZ rule).
// Offsets stay clear of the 7/30-day boundaries on purpose.
const fixtureA = [
  { type: 'Run',        distance: 5000,  moving_time: 1500, start_date_local: iso(2, 8),   total_elevation_gain: 120 },
  { type: 'TrailRun',   distance: 12000, moving_time: 3900, start_date_local: iso(2, 18),  total_elevation_gain: 480 },
  { type: 'Run',        distance: 10000, moving_time: 3300, start_date_local: iso(3, 8),   total_elevation_gain: 65 },
  { type: 'VirtualRun', distance: 8000,  moving_time: 2820, start_date_local: iso(3, 18),  total_elevation_gain: 40 },
  { type: 'Run',        distance: 3200,  moving_time: 960,  start_date_local: iso(5, 8),   total_elevation_gain: 15 },
  { type: 'Run',        distance: 21095, moving_time: 7560, start_date_local: iso(10, 8),  total_elevation_gain: 320 },
  { type: 'Run',        distance: 6000,  moving_time: 1980, start_date_local: iso(12, 18), total_elevation_gain: 90 },
  { type: 'Walk',       distance: 4000,  moving_time: 2400, start_date_local: iso(13, 8),  total_elevation_gain: 10 },
  { type: 'Run',        distance: 15000, moving_time: 5400, start_date_local: iso(15, 8),  total_elevation_gain: 210 },
  { type: 'Ride',       distance: 42000, moving_time: 6300, start_date_local: iso(18, 12), total_elevation_gain: 540 },
  { type: 'Run',        distance: 7000,  moving_time: 2340, start_date_local: iso(20, 8),  total_elevation_gain: 55 },
  { type: 'Run',        distance: 2500,  moving_time: 810,  start_date_local: iso(25, 8),  total_elevation_gain: 8 },
];

// ---- Fixture B: no runs at all (filter short-circuit) ----
const fixtureB = [
  { type: 'Walk', distance: 4000, moving_time: 2400, start_date_local: iso(1, 8),  total_elevation_gain: 10 },
  { type: 'Ride', distance: 30000, moving_time: 5400, start_date_local: iso(4, 8), total_elevation_gain: 300 },
];

function iso(daysAgo, hourLocal) {
  const d = new Date(Date.now() - daysAgo * 86400000);
  d.setHours(hourLocal, 15, 0, 0); // LOCAL wall clock, like real Strava data
  return d.toISOString();
}

const statsStub = {}; // Node's controller fetches stats but never uses it in analysis
const profileStub = { id: 1, firstname: 'Parity' };

fs.writeFileSync(path.join(outDir, 'activities-fixture.json'), JSON.stringify(fixtureA, null, 2));
fs.writeFileSync(path.join(outDir, 'expected-analysis-a.json'), JSON.stringify(P.analyzeRunningData(fixtureA, statsStub, profileStub), null, 2));
fs.writeFileSync(path.join(outDir, 'activities-fixture-b.json'), JSON.stringify(fixtureB, null, 2));
fs.writeFileSync(path.join(outDir, 'expected-analysis-b.json'), JSON.stringify(P.analyzeRunningData(fixtureB, statsStub, profileStub), null, 2));

// Direct unit goldens for the tricky numeric helpers.
fs.writeFileSync(path.join(outDir, 'expected-helpers.json'), JSON.stringify({
  // pace -> formatPace (4.985 → "4:59"; 6.4167 → "6:25"; 0 -> "0:00")
  paces: [
    { in: 4.985, out: P.formatPace(4.985) },
    { in: 6.4167, out: P.formatPace(6.4167) },
    { in: 0, out: P.formatPace(0) },
    { in: 12.87, out: P.formatPace(12.87) },
  ],
  // consistency: fixtureA dates → scored; single-run fixture < 5 runs → 3
  consistencyFixtureA: P.calculateConsistencyScore(fixtureA),
  consistencyShort: P.calculateConsistencyScore(fixtureA.slice(0, 4)),
}, null, 2));

console.log('Goldens written to', outDir);
for (const f of fs.readdirSync(outDir)) console.log('  -', f);
