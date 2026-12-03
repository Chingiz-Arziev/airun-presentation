// Читается ли живой QR из частиц. Пять кадров с интервалом в полсекунды,
// пока рой дышит. Каждый кадр обрабатывается как у камеры телефона:
// лёгкое размытие (оптика), порог по яркости, декодирование jsQR.
// Без размытия jsQR спотыкается о просветы между частицами внутри
// модулей, хотя все модули на месте (проверено сравнением с матрицей).
//   npm run build && node scripts/check-qr-live.mjs
import { chromium } from "playwright-core";
import { PNG } from "pngjs";
import jsQR from "jsqr";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const b = await chromium.launch({ channel: process.env.BROWSER || "msedge", args: ["--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto(pathToFileURL(path.join(root, "dist/index.html")).href + "#21.1");
await p.waitForFunction(() => window.__ready === true);
await p.waitForTimeout(9000); // перелив должен закончиться

function camera(png) {
  const { width: W, height: H, data } = png;
  const L = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) L[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  const R = 4;
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0;
      let c = 0;
      for (let dy = -R; dy <= R; dy++)
        for (let dx = -R; dx <= R; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          s += L[yy * W + xx];
          c++;
        }
      const v = s / c < 200 ? 0 : 255;
      out.fill(v, (y * W + x) * 4, (y * W + x) * 4 + 3);
      out[(y * W + x) * 4 + 3] = 255;
    }
  return out;
}

let ok = 0;
for (let k = 0; k < 5; k++) {
  const png = PNG.sync.read(await p.screenshot({ clip: { x: 1060, y: 160, width: 760, height: 760 } }));
  const r = jsQR(camera(png), png.width, png.height);
  console.log(`кадр ${k + 1}:`, r ? r.data : "не читается");
  if (r) ok++;
  await p.waitForTimeout(500);
}
console.log(`читается ${ok} из 5`);
process.exitCode = ok === 5 ? 0 : 1;
await b.close();
