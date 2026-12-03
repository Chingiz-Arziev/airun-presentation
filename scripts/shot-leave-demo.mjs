// Уход со слайда демо: шары должны перетекать в следующую форму,
// а не терять вид в первый же кадр. Пять кадров перехода на одном листе.
//   npm run build && node scripts/shot-leave-demo.mjs
import { chromium } from "playwright-core";
import { PNG } from "pngjs";
import fs from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const W = 800, H = 450;
const b = await chromium.launch({ channel: "msedge", args: ["--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"] });
const p = await b.newPage({ viewport: { width: W, height: H } });
await p.goto(pathToFileURL(path.join(root, "dist/index.html")).href);
await p.waitForFunction(() => window.__ready === true);
const demo = await p.evaluate(() => window.__slides.findIndex((s) => s.id === "demo"));
await p.evaluate((i) => window.__go(i, 1), demo);
await p.waitForTimeout(6000); // диалог идёт
const shots = [PNG.sync.read(await p.screenshot())];
await p.evaluate((i) => window.__go(i + 1, 0), demo);
for (const ms of [120, 500, 900, 1500, 3200]) {
  await p.waitForTimeout(ms - (shots.length > 1 ? [120, 500, 900, 1500, 3200][shots.length - 2] : 0));
  shots.push(PNG.sync.read(await p.screenshot()));
}
const sheet = new PNG({ width: W * 3, height: H * 2 });
sheet.data.fill(255);
shots.forEach((s, n) => PNG.bitblt(s, sheet, 0, 0, W, H, (n % 3) * W, Math.floor(n / 3) * H));
fs.writeFileSync(path.join(root, "export", "sheet-leave-demo.png"), PNG.sync.write(sheet));
await b.close();
