// Renders each <section class="art"> in .github/readme/diagrams.html to
// .github/readme/img/<id>.png (2x). GitHub strips CSS from READMEs, so the
// diagrams ship as images. The #og section becomes the site's link preview,
// frontend/public/og-image.png, at exactly 1200x630.
//
//   npm i -D playwright-core   (any folder)   then:
//   node scripts/readme/render.cjs            (uses installed Edge or Chrome)
const path = require("path");
const fs = require("fs");
const { chromium } = require("playwright-core");

const root = path.resolve(__dirname, "../..");
const src = path.join(root, ".github/readme/diagrams.html");
const out = path.join(root, ".github/readme/img");

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const channel = process.env.BROWSER || "msedge";
  const browser = await chromium.launch({ channel, headless: true });
  const page = await browser.newPage({ viewport: { width: 1300, height: 900 }, deviceScaleFactor: 2 });
  await page.goto("file:///" + src.replace(/\\/g, "/"));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  for (const el of await page.$$("section.art")) {
    const id = await el.getAttribute("id");
    if (id === "og") {
      await el.screenshot({ path: path.join(root, "frontend/public/og-image.png"), scale: "css" });
      console.log("wrote frontend/public/og-image.png");
      continue;
    }
    await el.screenshot({ path: path.join(out, `${id}.png`), omitBackground: true });
    console.log("wrote", `.github/readme/img/${id}.png`);
  }
  await browser.close();
})();
