/**
 * PDF для организаторов (они просят PPTX или PDF) и снимки слайдов.
 * Открывает собранный dist/index.html в системном Edge/Chrome, ставит
 * каждый слайд на последний шаг и снимает 1920×1080; из снимков
 * собирается PDF 16:9.
 *
 *   npm run build && npm run pdf
 *   npm run pdf -- --shots-only   — только PNG (для проверки)
 */
import { chromium } from "playwright-core";
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.join(root, "export");
await mkdir(out, { recursive: true });

const channel = process.env.BROWSER || "msedge";
const browser = await chromium.launch({
  channel,
  args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--use-angle=swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

const url = pathToFileURL(path.join(root, "dist/index.html")).href + "?export";
await page.goto(url);
await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 });

// Слайды и их шаги берём у самой презентации: в PDF идёт последний шаг
// каждого слайда (у демо — первый: дальше звук), с --all-steps — все шаги.
const deck = await page.evaluate(() => window.__slides);
const plan = deck.flatMap((s, i) => {
  const last = s.id === "demo" ? 0 : s.steps - 1;
  return process.argv.includes("--all-steps") ? Array.from({ length: last + 1 }, (_, k) => [i, k]) : [[i, last]];
});

const shots = [];
for (const [i, k] of plan) {
  await page.evaluate(([i, k]) => window.__go(i, k), [i, k]);
  await page.waitForTimeout(1600);
  const file = path.join(out, `slide-${String(i + 1).padStart(2, "0")}${k ? "-" + k : ""}.png`);
  await page.screenshot({ path: file });
  shots.push(file);
  console.log("✓", path.basename(file));
}

if (!process.argv.includes("--shots-only")) {
  const html = `<!doctype html><style>@page{size:1920px 1080px;margin:0}body{margin:0}img{display:block;width:1920px;height:1080px;page-break-after:always}</style>${shots
    .map((f) => `<img src="${pathToFileURL(f).href}">`)
    .join("")}`;
  const tmp = path.join(out, "pdf.html");
  await writeFile(tmp, html);
  const pdfPage = await browser.newPage();
  await pdfPage.goto(pathToFileURL(tmp).href);
  await pdfPage.pdf({ path: path.join(out, "AIRUN-2.0-MUUN-2026.pdf"), width: "1920px", height: "1080px", printBackground: true });
  console.log("✓ export/AIRUN-2.0-MUUN-2026.pdf");
}

if (errors.length) console.log("Ошибки страницы:\n" + errors.join("\n"));
await browser.close();
