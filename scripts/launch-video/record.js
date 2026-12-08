// Frame-stepped recorder: fake clock (JS timers, rAF, Date) + manually
// advanced CSS/Web animations, one screenshot per 1/30 s. Smooth output no
// matter how slow the machine renders.
// Usage: node rec2.js <outDir> [clip...]
const { chromium } = require("playwright-core");
const fs = require("fs");
const path = require("path");
const OUT = process.argv[2];
const ONLY = process.argv.slice(3);
const BASE = process.env.BASE || "http://localhost:5175";
const W = 1280, H = 720, DSF = Number(process.env.DSF || 1.5), FPS = 30, DT = 1000 / FPS;
setTimeout(() => { console.log("watchdog"); process.exit(1); }, 3600000);

const SETUP = `
(() => {
  const add = () => {
    if (document.getElementById("vcur")) return;
    const c = document.createElement("div");
    c.id = "vcur";
    c.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24"><path d="M4 2l16 9.5-7 1.6-3.6 6.4z" fill="#fff" stroke="#000" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    c.style.cssText = "position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transform:translate(-200px,-200px);filter:drop-shadow(0 2px 4px rgba(0,0,0,.5))";
    document.documentElement.appendChild(c);
    addEventListener("mousemove", (e) => { c.style.transform = "translate(" + (e.clientX - 3) + "px," + (e.clientY - 2) + "px)"; }, true);
    addEventListener("mousedown", () => { c.firstChild.style.transform = "scale(.78)"; }, true);
    addEventListener("mouseup", () => { c.firstChild.style.transform = ""; }, true);
    const s = document.createElement("style");
    s.textContent = "html{scrollbar-width:none} ::-webkit-scrollbar{display:none}" +
      "#vcap{position:fixed;left:56px;bottom:52px;z-index:2147483646;pointer-events:none;font-family:Anton,sans-serif;text-transform:uppercase;color:#fff;font-size:58px;line-height:.95;text-shadow:0 4px 30px rgba(0,0,0,.85),0 2px 4px rgba(0,0,0,.9);max-width:70%}" +
      "#vcap.top{left:50%;transform:translateX(-50%);top:62px;bottom:auto;text-align:center;font-size:50px;max-width:none;white-space:nowrap}" +
      "#vcap em{font-style:normal;color:#FFB84D}" +
      "#vcap .l{display:block;overflow:hidden;padding-bottom:4px}#vcap .l>span{display:inline-block;animation:vcin .6s cubic-bezier(.16,1,.3,1) both}" +
      "#vcap.off .l>span{animation:vcout .35s cubic-bezier(.7,0,.84,0) both}" +
      "#vcap small{display:block;margin-top:12px;font:600 15px/1.3 'JetBrains Mono',monospace;letter-spacing:.2em;color:rgba(255,255,255,.8);animation:vcfade .5s .3s both}" +
      "@keyframes vcin{from{transform:translateY(110%)}to{transform:none}}@keyframes vcout{to{transform:translateY(-115%)}}@keyframes vcfade{from{opacity:0}}";
    document.documentElement.appendChild(s);
  };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", add); else add();
})();`;

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

async function clip(browser, name, fn) {
  if (ONLY.length && !ONLY.includes(name)) return;
  const dir = path.join(OUT, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DSF });
  await ctx.addInitScript(SETUP);
  await ctx.addInitScript(() => { sessionStorage.setItem("mock_mode", "1"); localStorage.setItem("strava_profile", JSON.stringify({ firstname: "Alex", username: "alex.runs" })); });
  await ctx.route(/\/assets\/.*\.js/, async (route) => {
    const r = await route.fetch();
    route.fulfill({ response: r, body: (await r.text()).replace(/Ayushmaan/g, "Alex").replace(/mock_runner/g, "alex.runs") });
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (x) => errs.push(x.message));
  await p.clock.install();
  let n = 0, paused = false;
  const mouse = { x: -100, y: -100 };

  const R = {
    p,
    /** real-time wait (page loading etc.), clock running naturally */
    async load(url, ready) {
      if (paused) { await p.clock.resume(); paused = false; }
      await p.goto(BASE + url, { waitUntil: "domcontentloaded" });
      if (ready) await ready();
      await p.waitForTimeout(1500);
      await p.evaluate(() => document.fonts.ready);
      await R.freeze();
    },
    async freeze() {
      const now = await p.evaluate(() => Date.now());
      await p.clock.pauseAt(now + 1500);
      paused = true;
    },
    async frame() {
      await p.clock.runFor(DT);
      await p.evaluate((dt) => {
        for (const a of document.getAnimations()) {
          if (!a.__vs) { a.__vs = 1; a.pause(); }
          else a.currentTime = (a.currentTime || 0) + dt;
        }
      }, DT);
      await p.screenshot({ path: path.join(dir, `f${String(n++).padStart(5, "0")}.jpg`), type: "jpeg", quality: 92 });
    },
    async hold(sec, each) {
      const k = Math.round(sec * FPS);
      for (let i = 0; i < k; i++) { if (each) await each(i / k, i); await R.frame(); }
    },
    async move(x, y) { mouse.x = x; mouse.y = y; await p.mouse.move(x, y); },
    async glide(to, sec, drag) {
      const from = [mouse.x, mouse.y];
      if (drag) await p.mouse.down();
      await R.hold(sec, async (t) => { const e = ease(Math.min(1, t + 1 / (sec * FPS))); await R.move(from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e); });
      if (drag) await p.mouse.up();
    },
    async click() {
      await p.mouse.down(); await R.frame(); await R.frame(); await p.mouse.up();
    },
    async center(loc) { const b = await loc.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; },
    async caption(lines, sub, pos) {
      await p.evaluate(({ lines, sub, pos }) => {
        document.getElementById("vcap")?.remove();
        const d = document.createElement("div");
        d.id = "vcap";
        if (pos) d.className = pos;
        d.innerHTML = lines.map((l, i) => `<span class="l"><span style="animation-delay:${i * 0.09}s">${l}</span></span>`).join("") + (sub ? `<small>${sub}</small>` : "");
        document.documentElement.appendChild(d);
      }, { lines, sub, pos });
    },
    async uncaption() {
      await p.evaluate(() => document.getElementById("vcap")?.classList.add("off"));
    },
    async clearCaption() { await p.evaluate(() => document.getElementById("vcap")?.remove()); },
  };
  const t0 = Date.now();
  await fn(R);
  console.log(name, "frames", n, `(${(n / FPS).toFixed(1)}s) in ${((Date.now() - t0) / 1000).toFixed(0)}s`, errs.length ? "ERR " + errs.slice(0, 2) : "");
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });

  await clip(browser, "titles", async (R) => {
    await R.load("/");
    const html = fs.readFileSync(path.join(__dirname, "titles.html"), "utf8");
    await R.p.evaluate((h) => { document.getElementById("vcur").style.display = "none"; const d = document.createElement("div"); d.innerHTML = h; document.documentElement.appendChild(d); document.body.style.display = "none"; }, html);
    await R.hold(Number(process.env.TITLES || 9.6));
  });

  await clip(browser, "outro", async (R) => {
    await R.load("/");
    const html = fs.readFileSync(path.join(__dirname, "outro.html"), "utf8");
    await R.p.evaluate((h) => { document.getElementById("vcur").style.display = "none"; const d = document.createElement("div"); d.innerHTML = h; document.documentElement.appendChild(d); document.body.style.display = "none"; }, html);
    await R.hold(5);
  });

  await clip(browser, "hub", async (R) => {
    await R.load("/dashboard");
    await R.move(980, 660);
    await R.hold(0.3);
    await R.caption(["Connect Strava.", "Hit <em>start.</em>"]);
    const btn = R.p.getByRole("link", { name: /start your .* race/i });
    await R.hold(0.5);
    await R.glide(await R.center(btn), 0.9);
    await R.hold(0.25);
    await R.click();
    await R.hold(0.4);
  });

  await clip(browser, "race", async (R) => {
    await R.load("/wrap/race", () => R.p.getByRole("button", { name: /start the run/i }).waitFor({ timeout: 90000 }));
    await R.move(860, 660);
    await R.hold(0.4);
    await R.caption(["Your year.", "Now it's a <em>race.</em>"]);
    await R.hold(1.6);
    const start = R.p.getByRole("button", { name: /start the run/i });
    await R.glide(await R.center(start), 0.8);
    await R.uncaption();
    await R.hold(0.2);
    await R.click();
    await start.evaluate((b) => b.click());
    await R.hold(0.9);
    await R.move(-50, -50);
    const total = await R.p.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    const secs = Number(process.env.RUN || 18);
    const cues = [[1.2, () => R.caption(["Every stat is a <em>pit stop.</em>"], "real numbers from your strava runs", "top")],
      [6, () => R.uncaption()], [8.5, () => R.caption(["Accurate. Slightly <em>rude.</em>"], null, "top")], [13, () => R.uncaption()]];
    await R.hold(secs, async (t) => {
      const el = t * secs;
      await R.p.evaluate((y) => window.scrollTo(0, y), total * Math.min(1, t * 1.02));
      while (cues.length && el >= cues[0][0]) await cues.shift()[1]();
    });
    await R.clearCaption();
    // run on until the finish panel is up
    const go = R.p.getByRole("link", { name: /see all your cards/i });
    for (let i = 0; i < 30 * 30 && !(await go.isVisible()); i++) await R.frame();
    await R.hold(2.2);
    await R.move(560, 640);
    await R.glide(await R.center(go), 0.8);
    await R.hold(0.15);
    await R.click();
  });

  await clip(browser, "board", async (R) => {
    await R.load("/wrap", () => R.p.locator(".rw-board").waitFor({ timeout: 90000 }));
    // the entrance already ran in real time while loading; restart it
    await R.p.evaluate(() => document.getAnimations().forEach((a) => { a.currentTime = 0; }));
    await R.move(1000, 520);
    await R.hold(1.3);
    await R.caption(["Every card.", "One <em>endless</em> board."]);
    await R.hold(0.5);
    await R.glide([430, 300], 1.3, true);
    await R.hold(0.7);
    await R.glide([800, 560], 1.0, true);
    await R.hold(0.4);
    await R.uncaption();
    const out = R.p.getByRole("button", { name: "Zoom out" });
    await R.glide(await R.center(out), 0.7);
    for (let i = 0; i < 3; i++) { await R.click(); await out.evaluate((b) => b.click()); await R.hold(0.3); }
    await R.caption(["Zoom out.", "See your <em>whole year.</em>"]);
    await R.hold(2.4);
    await R.uncaption();
    const btns = R.p.locator(".rw-board button[aria-label='Open card']");
    const k = await btns.count();
    for (let i = 0; i < k; i++) {
      const b = await btns.nth(i).boundingBox();
      const cx = b && b.x + b.width / 2, cy = b && b.y + b.height / 2;
      if (b && cx > 200 && cx < W - 200 && cy > 140 && cy < H - 140 && Math.abs(cx - W / 2) > 150 && (await btns.nth(i).evaluate((x) => x.closest("[style*=visible]") !== null))) {
        await R.glide([b.x + b.width / 2, b.y + b.height / 2], 0.8);
        await R.click();
        await btns.nth(i).evaluate((x) => x.click());
        break;
      }
    }
    await R.caption(["Tap one.", "<em>Flex</em> it."]);
    await R.hold(2.2);
  });

  await clip(browser, "month", async (R) => {
    await R.load("/recap/race", () => R.p.getByRole("button", { name: /start the run/i }).waitFor({ timeout: 90000 }));
    await R.move(900, 620);
    await R.caption(["And every", "month, <em>too.</em>"], "come back each month for a new race");
    await R.hold(1.0);
    const prev = R.p.getByRole("link", { name: /← / }).first();
    await R.glide(await R.center(prev), 0.8);
    await R.click();
    await R.hold(1.6);
  });

  await browser.close();
  process.exit(0);
})().catch((x) => { console.log("FAIL", x.message); process.exit(1); });
