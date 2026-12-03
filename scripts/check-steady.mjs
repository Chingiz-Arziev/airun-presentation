// Насколько фигура держит форму: два кадра одного слайда с разницей 0,6 с,
// доля пикселей, сменивших «есть частица / нет частицы». Меньше — чётче.
import { chromium } from "playwright-core";
import { PNG } from "pngjs";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const b = await chromium.launch({ channel: "msedge", args: ["--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
const mask = (buf) => { const png = PNG.sync.read(buf); const m = new Uint8Array(png.width * png.height); for (let i = 0; i < m.length; i++) m[i] = png.data[i * 4 + 2] - png.data[i * 4] > 60 ? 1 : 0; return m; };
for (const [hash, name, clip] of [["#3.1", "тундук", { x: 640, y: 380, width: 640, height: 560 }], ["#5.1", "слово", { x: 420, y: 520, width: 1080, height: 240 }], ["#10", "иконки", { x: 100, y: 380, width: 1720, height: 360 }]]) {
  await p.goto(pathToFileURL(path.join(root, "dist/index.html")).href + hash);
  await p.reload();
  await p.waitForFunction(() => window.__ready === true);
  await p.waitForTimeout(5000);
  const a = mask(await p.screenshot({ clip }));
  await p.waitForTimeout(600);
  const c = mask(await p.screenshot({ clip }));
  let on = 0, diff = 0;
  for (let i = 0; i < a.length; i++) { on += a[i]; diff += a[i] !== c[i] ? 1 : 0; }
  console.log(`${name}: смена ${(100 * diff / Math.max(1, on)).toFixed(0)} % от площади фигуры`);
}
await b.close();
