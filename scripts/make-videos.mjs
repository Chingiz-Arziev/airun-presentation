/**
 * Видео по сценам: каждый клик презентации — отдельный ролик 1920×1080.
 * Ролики сняты одним непрерывным проходом, поэтому первый кадр каждого
 * совпадает с последним кадром предыдущего: при переключении роликов
 * анимация продолжается без скачка.
 *
 *   npm run build && npm run videos
 *   npm run videos -- --hold 12        длина ролика в секундах (по умолчанию 9)
 *   npm run videos -- --only 4-6       снять только ролики с 4-го по 6-й
 *   npm run videos -- --fps 60
 *   npm run videos -- --single --hold 5   одно видео целиком: airun-keynote.mp4,
 *                                         каждая сцена hold секунд, диалог полностью
 *
 * Время в странице идёт не по часам, а кадрами (?capture), так что ролик
 * получается ровным при любой скорости компьютера. Диалог снимается до
 * последней реплики, звук сводится из src/audio по моментам начала реплик.
 */
import { chromium } from "playwright-core";
import ffmpeg from "ffmpeg-static";
import { spawn } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.join(root, "export", "video");
await mkdir(out, { recursive: true });

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const FPS = Number(arg("fps", 30));
const HOLD = Number(arg("hold", 9));
const [onlyFrom, onlyTo] = String(arg("only", "1-999")).split("-").map(Number);
const SINGLE = process.argv.includes("--single");
const WHOLE = path.join(out, "airun-keynote.mp4");
const TAIL = 2.5; // пауза после последней реплики диалога, с

const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
  args: ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(pathToFileURL(path.join(root, "dist/index.html")).href + "?capture");
await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });

const deck = await page.evaluate(() => window.__slides);
const plan = deck.flatMap((s, i) => Array.from({ length: s.steps }, (_, k) => ({ i, k, id: s.id })));

function encoder(file) {
  const p = spawn(ffmpeg, [
    "-y", "-loglevel", "error",
    "-f", "image2pipe", "-framerate", String(FPS), "-i", "-",
    "-c:v", "libx264", "-preset", "slow", "-crf", "19", "-pix_fmt", "yuv420p",
    "-r", String(FPS), "-movflags", "+faststart", file,
  ], { stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise((res, rej) => p.on("close", (c) => (c ? rej(new Error("ffmpeg " + c)) : res())));
  return { write: (buf) => new Promise((r) => (p.stdin.write(buf) ? r() : p.stdin.once("drain", r))), end: () => (p.stdin.end(), done) };
}

const run = (args) =>
  new Promise((res, rej) =>
    spawn(ffmpeg, args, { stdio: "inherit" }).on("close", (c) => (c ? rej(new Error("ffmpeg " + c)) : res())),
  );

// Кадр: если браузер не отдал снимок вовремя, просим ещё раз — время
// страницы стоит, пока не вызван __frame, так что повтор ничего не сдвигает.
async function shot() {
  for (let attempt = 1; ; attempt++) {
    try {
      return await page.screenshot({ type: "jpeg", quality: 96, timeout: 20000 });
    } catch (e) {
      if (attempt >= 5) throw e;
      console.log("  ↻ кадр не снят, повтор " + attempt);
    }
  }
}

const t0 = Date.now();
const whole = SINGLE ? encoder(WHOLE + ".silent.mp4") : null;
const marks = [];
let total = 0;
for (let n = 0; n < plan.length; n++) {
  const { i, k, id } = plan[n];
  const num = n + 1;
  const record = num >= onlyFrom && num <= onlyTo;
  const dialog = id === "demo" && k === 1;
  const name = `${String(num).padStart(2, "0")}-${id}${k ? "-" + (k + 1) : ""}.mp4`;
  const file = path.join(out, name);
  if (n > 0) await page.evaluate(([i, k]) => window.__go(i, k), [i, k]);
  // Ролики до нужного не снимаем, но проматываем: сцена должна прийти
  // в то же состояние, что и при полном проходе.
  if (num > onlyTo) break;
  const start = await page.evaluate(() => window.__vt());
  const enc = whole ?? (record ? encoder(dialog ? file + ".silent.mp4" : file) : null);
  marks.push({ name, at: total / FPS });
  let frames = 0;
  let tail = -1;
  for (;;) {
    await page.evaluate((dt) => window.__frame(dt), 1 / FPS);
    if (enc) await enc.write(await shot());
    frames++;
    if (!dialog) {
      if (frames >= HOLD * FPS) break;
    } else {
      // диалог: до конца последней реплики и ещё немного тишины
      if (tail < 0 && (await page.evaluate(() => window.__demo.finished))) tail = frames + TAIL * FPS;
      if (tail > 0 && frames >= tail) break;
      if (frames > 300 * FPS) throw new Error("диалог не закончился за 5 минут");
    }
  }
  total += frames;
  if (whole) {
    console.log(`· ${name}  с ${marks.at(-1).at.toFixed(1)} с`);
    continue;
  }
  if (!enc) continue;
  await enc.end();
  if (dialog) {
    // звук: каждая реплика со своей задержкой и той же громкостью, что в браузере
    const cues = await page.evaluate(() => window.__cues);
    const inputs = cues.flatMap((c) => ["-i", path.join(root, "src", "audio", String(c.line).padStart(2, "0") + ".mp3")]);
    const filters = cues.map((c, j) => {
      const ms = Math.round((c.at - start) * 1000);
      return `[${j + 1}:a]aresample=48000,volume=${c.gain.toFixed(4)},adelay=${ms}:all=1[a${j}]`;
    });
    const mix = cues.map((_, j) => `[a${j}]`).join("") + `amix=inputs=${cues.length}:normalize=0,alimiter=limit=0.98,apad[a]`;
    await run([
      "-y", "-loglevel", "error", "-i", file + ".silent.mp4", ...inputs,
      "-filter_complex", [...filters, mix].join(";"),
      "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", file,
    ]);
    await rm(file + ".silent.mp4");
  }
  const sec = ((Date.now() - t0) / 1000).toFixed(0);
  console.log(`✓ ${name}  ${(frames / FPS).toFixed(1)} с  (прошло ${sec} с)`);
}

if (whole) {
  await whole.end();
  // звук диалога встаёт на своё место в общем видео; вне диалога — тишина
  const cues = await page.evaluate(() => window.__cues);
  const inputs = cues.flatMap((c) => ["-i", path.join(root, "src", "audio", String(c.line).padStart(2, "0") + ".mp3")]);
  const filters = cues.map((c, j) => `[${j + 1}:a]aresample=48000,volume=${c.gain.toFixed(4)},adelay=${Math.round(c.at * 1000)}:all=1[a${j}]`);
  const mix = cues.map((_, j) => `[a${j}]`).join("") + `amix=inputs=${cues.length}:normalize=0,alimiter=limit=0.98,apad[a]`;
  await run([
    "-y", "-loglevel", "error", "-i", WHOLE + ".silent.mp4", ...inputs,
    "-filter_complex", [...filters, mix].join(";"),
    "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", WHOLE,
  ]);
  await rm(WHOLE + ".silent.mp4");
  await writeFile(
    path.join(out, "airun-keynote.txt"),
    marks.map((m) => `${String(Math.floor(m.at / 60)).padStart(2, "0")}:${(m.at % 60).toFixed(1).padStart(4, "0")}  ${m.name.replace(".mp4", "")}`).join(String.fromCharCode(10)) + String.fromCharCode(10),
  );
  console.log(`✓ airun-keynote.mp4  ${(total / FPS).toFixed(1)} с`);
}
await browser.close();
console.log(errors.length ? errors.join("\n") : "ошибок страницы нет", "→", out);
