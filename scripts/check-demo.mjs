// Проверка демо вживую: листает до диалога, снимает кадры во время речи.
import { chromium } from "playwright-core";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const browser = await chromium.launch({ channel: process.env.BROWSER || "msedge", args: ["--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(pathToFileURL(path.join(root, "dist/index.html")).href + "#20");
await page.waitForFunction(() => window.__ready === true);
await page.waitForTimeout(2500);
await page.keyboard.press("ArrowRight");
for (const t of [1500, 2500, 5000]) {
  await page.waitForTimeout(t);
  await page.screenshot({ path: path.join(root, `export/demo-${t}.png`) });
}
console.log(errors.length ? errors.join("\n") : "без ошибок");
await browser.close();
