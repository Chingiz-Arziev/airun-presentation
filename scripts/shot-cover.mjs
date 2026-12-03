// Кадры обложки: рой, марка AIRUN 2.0.
//   npm run build && node scripts/shot-cover.mjs
import { chromium } from "playwright-core";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = process.argv[2] || path.join(root, "export");
const b = await chromium.launch({ channel: "msedge", args: ["--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
p.on("pageerror", (e) => errors.push(String(e)));
await p.goto(pathToFileURL(path.join(root, "dist/index.html")).href);
await p.waitForFunction(() => window.__ready === true);
await p.waitForTimeout(5000);
await p.screenshot({ path: path.join(out, "cover-a.png") });
await p.waitForTimeout(6000);
await p.screenshot({ path: path.join(out, "cover-b.png") });
await p.keyboard.press("PageDown");
await p.waitForTimeout(2500);
await p.screenshot({ path: path.join(out, "cover-next.png") });
console.log(errors.length ? errors.join("\n") : "ошибок нет");
await b.close();
