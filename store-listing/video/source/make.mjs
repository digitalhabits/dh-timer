/**
 * Make the store video from video.html.
 *
 *   pnpm dev                                        # port 3476
 *   node store-listing/video/source/make.mjs        # writes ../timer-demo-1920x1080.mp4
 *   node store-listing/video/source/make.mjs sheet.png    # only a sheet of stills
 *
 * 1920 x 1080, 30 pictures a second, H.264, with a silent sound track: what
 * App Store Connect takes for a Mac app preview (15 to 30 seconds). Needs
 * ffmpeg, Chrome, and Playwright from DH Planner, as the store pictures do.
 */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(
  process.env.DH_PLANNER ?? path.resolve(here, "../../../../digital-habits-planner/package.json"),
);
const { chromium } = require("playwright");
const sheet = process.argv[2];
const FPS = 30;
const EVERY = sheet ? 20 : 1;

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on("pageerror", (e) => { throw e; });
await page.clock.install({ time: new Date("2026-01-05T09:00:00Z") });
await page.goto("http://localhost:3476/store-listing/video/source/video.html", { waitUntil: "networkidle" });
await page.clock.pauseAt(new Date("2026-01-05T09:01:00Z"));
await page.evaluate(() => Promise.all([document.fonts.ready, document.getElementById("app").contentDocument.fonts.ready]));
await page.evaluate(() => window.begin());
await page.clock.runFor(1000);

const input = ["-y", "-v", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-"];
const ffmpeg = spawn("ffmpeg", sheet
  ? [...input, "-vf", "scale=480:-1,tile=4x8:padding=6", "-frames:v", "1", sheet]
  : [...input, "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-shortest",
    "-vf", "scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p",
    "-c:v", "libx264", "-profile:v", "high", "-level", "4.0", "-preset", "slow", "-b:v", "10M", "-maxrate", "12M", "-bufsize", "20M",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
    "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", path.resolve(here, "../timer-demo-1920x1080.mp4")],
{ stdio: ["pipe", "inherit", "inherit"] });
const closed = once(ffmpeg, "close");

const count = Math.round((await page.evaluate(() => window.LENGTH)) * FPS);
let clock = 0;
for (let i = 0; i < count; i++) {
  const ms = Math.round((i * 1000) / FPS);
  if (ms > clock) await page.clock.runFor(ms - clock);
  clock = ms;
  await page.evaluate((t) => window.frame(t), i / FPS);
  if (i % EVERY) continue;
  const picture = await page.screenshot({ type: "jpeg", quality: 97 });
  if (!ffmpeg.stdin.write(picture)) await once(ffmpeg.stdin, "drain");
}
ffmpeg.stdin.end();
await closed;
await browser.close();
