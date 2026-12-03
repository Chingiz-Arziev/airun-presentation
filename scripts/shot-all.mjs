// Контактный лист: все слайды и шаги мелкими кадрами на одном листе.
//   npm run build && node scripts/shot-all.mjs [от] [до]   (номера слайдов с 1)
import { chromium } from "playwright-core";
import { PNG } from "pngjs";
import fs from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const W = 800, H = 450, COLS = 3;
const b = await chromium.launch({ channel: "msedge", args: ["--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: W, height: H } });
const errors = [];
p.on("pageerror", (e) => errors.push(String(e)));
await p.goto(pathToFileURL(path.join(root, "dist/index.html")).href);
await p.waitForFunction(() => window.__ready === true);
const slides = await p.evaluate(() => window.__slides);
const from = Number(process.argv[2] || 1) - 1;
const to = Number(process.argv[3] || slides.length) - 1;
const shots = [];
for (let i = from; i <= to; i++)
  for (let k = 0; k < slides[i].steps; k++) {
    if (slides[i].id === "demo" && k > 0) continue;
    await p.evaluate(([i, k]) => window.__go(i, k), [i, k]);
    await p.waitForTimeout(4200);
    shots.push({ name: `${i + 1}${k ? "." + k : ""} ${slides[i].id}`, png: PNG.sync.read(await p.screenshot()) });
  }
const rows = Math.ceil(shots.length / COLS);
const sheet = new PNG({ width: W * COLS, height: H * rows });
sheet.data.fill(255);
shots.forEach((s, n) => PNG.bitblt(s.png, sheet, 0, 0, W, H, (n % COLS) * W, Math.floor(n / COLS) * H));
const out = path.join(root, "export", `sheet-${from + 1}-${to + 1}.png`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, PNG.sync.write(sheet));
console.log(shots.map((s) => s.name).join(" | "));
console.log(errors.length ? errors.join("\n") : "ошибок нет", "→", out);
await b.close();
