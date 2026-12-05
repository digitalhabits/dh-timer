// Makes the Mac App Store and Microsoft Store pictures from shots.html, with headless Chrome.
// `pnpm dev` must be running (port 3476). See the head of shots.html.
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

const chrome =
  process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const names = ["01-keep-time", "02-set-a-time", "03-count-up", "04-gentle-end"];

for (const os of ["mac", "win"]) {
const out = path.resolve(here, os === "mac" ? "../mac/en" : "../windows/en");
mkdirSync(out, { recursive: true });
names.forEach((name, i) => {
  const file = path.join(out, `${name}.png`);
  execFileSync(chrome, [
    "--headless=new",
    "--hide-scrollbars",
    "--window-size=1440,900",
    "--force-device-scale-factor=2",
    "--virtual-time-budget=15000",
    "--run-all-compositor-stages-before-draw",
    `--screenshot=${file}`,
    `http://localhost:3476/store-listing/screenshots/source/shots.html?shot=${i + 1}&os=${os}`,
  ]);
  console.log(file);
});
}
