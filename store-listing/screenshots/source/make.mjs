/**
 * Make the Mac App Store and Microsoft Store pictures from shots.html.
 *
 *   pnpm dev                                          # port 3476
 *   node store-listing/screenshots/source/make.mjs
 *
 * writes store-listing/screenshots/{mac,windows}/en/*.png, 2880 x 1800.
 *
 * Playwright comes from DH Planner (../digital-habits-planner), as for the
 * Phone-Free 2FA pictures. Set DH_PLANNER to the package.json of another copy.
 * It opens the installed Chrome. Run on a Mac, for Georgia.
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(
  process.env.DH_PLANNER ?? path.resolve(here, "../../../../digital-habits-planner/package.json"),
);
const { chromium } = require("playwright");

const names = ["01-stays-in-sight", "02-set-a-time", "03-pick-your-colour", "04-who-makes-it"];
const browser = await chromium.launch({ channel: "chrome" });
const jobs = ["mac", "win"].map(async (os) => {
  // Its own storage: each picture sets the timer's color and time.
  const out = path.resolve(here, os === "mac" ? "../mac/en" : "../windows/en");
  mkdirSync(out, { recursive: true });
  for (const [i, name] of names.entries()) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    page.on("pageerror", (e) => { throw e; });
    await page.goto(`http://localhost:3476/store-listing/screenshots/source/shots.html?shot=${i + 1}&os=${os}`);
    await page.waitForSelector('body[data-ready="1"]', { timeout: 30_000 });
    const file = path.join(out, `${name}.png`);
    await page.screenshot({ path: file });
    await context.close();
    console.log(path.relative(process.cwd(), file));
  }
});
await Promise.all(jobs);
await browser.close();
