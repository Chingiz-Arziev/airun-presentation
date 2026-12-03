/**
 * Озвучка диалога live-демо через Airun TTS.
 *
 * Звук генерируется заранее и вшивается в презентацию: на сцене интернет
 * может пропасть, а диалог обязан прозвучать. Ключ читается из
 * `.env.local` (AIRUN_TTS_API_KEY) и в сборку не попадает.
 *
 *   npm run audio            — озвучить недостающее
 *   npm run audio -- --force — переозвучить всё (после правки текста)
 *
 * Параметры API, проверенные 27.11.2026: input, voice, language,
 * response_format, speed (меньше 1 — медленнее), pitch; style — только
 * у aizat (angry, happy, motivational, neutral, publicistic, sad).
 * Иногда сервер отвечает 200 с пустым mp3 (~0,4 КБ тишины), поэтому
 * каждый файл проверяется по размеру и при необходимости запрашивается
 * заново.
 */
import { readFile, writeFile, mkdir, access, readdir, unlink } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const force = process.argv.includes("--force");
const MIN_BYTES = 4096;

async function env() {
  if (process.env.AIRUN_TTS_API_KEY) return process.env.AIRUN_TTS_API_KEY;
  const text = await readFile(path.join(root, ".env.local"), "utf8").catch(() => "");
  const m = text.match(/^AIRUN_TTS_API_KEY=(.+)$/m);
  if (!m) throw new Error("Нет AIRUN_TTS_API_KEY в .env.local");
  return m[1].trim();
}

const key = await env();
const url = (process.env.AIRUN_API_URL || "https://api.airun.kg") + "/v1/airun-tts/speech";
const dialog = JSON.parse(await readFile(path.join(root, "src/dialog.json"), "utf8"));
const out = path.join(root, "src/audio");
await mkdir(out, { recursive: true });

const jobs = [
  ...dialog.lines.map((line, i) => ({
    file: `${String(i).padStart(2, "0")}.mp3`,
    voice: dialog.voices[line.side].id,
    speed: dialog.voices[line.side].speed,
    // темп после синтеза (меньше 1 — медленнее, высота голоса та же):
    // у aizat сервер параметр speed не слушает, проверено 28.11.2026
    tempo: dialog.voices[line.side].tempo,
    // эмоция — у реплики, иначе у голоса
    style: line.style ?? dialog.voices[line.side].style,
    text: line.say ?? line.ky,
  })),
];

// Старые файлы, которых больше нет в сценарии, удаляются: иначе они
// попадут в сборку и собьют порядок реплик.
const wanted = new Set(jobs.map((j) => j.file));
for (const f of await readdir(out)) if (f.endsWith(".mp3") && !wanted.has(f)) await unlink(path.join(out, f));

/** Замедлить или ускорить запись без смены высоты голоса (ffmpeg atempo). */
async function retime(buf, tempo) {
  const { default: ffmpeg } = await import("ffmpeg-static");
  const { spawn } = await import("node:child_process");
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, ["-loglevel", "error", "-i", "-", "-af", `atempo=${tempo}`, "-b:a", "128k", "-f", "mp3", "-"]);
    const chunks = [];
    p.stdout.on("data", (c) => chunks.push(c));
    p.on("close", (code) => (code ? reject(new Error("ffmpeg " + code)) : resolve(Buffer.concat(chunks))));
    p.stdin.end(buf);
  });
}

async function synth(job) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        input: job.text,
        voice: job.voice,
        language: "ky",
        response_format: "mp3",
        ...(job.speed ? { speed: job.speed } : {}),
        ...(job.style ? { style: job.style } : {}),
      }),
    });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length >= MIN_BYTES) return buf;
    console.log(`  ↻ ${job.file}: пустой ответ (${buf.length} Б), попытка ${attempt + 1}`);
    await new Promise((r) => setTimeout(r, 800));
  }
  throw new Error("сервер четыре раза вернул пустой звук");
}

for (const job of jobs) {
  const file = path.join(out, job.file);
  if (!force && (await access(file).then(() => true, () => false))) {
    console.log(`= ${job.file} уже есть`);
    continue;
  }
  const t0 = Date.now();
  try {
    let buf = await synth(job);
    if (job.tempo && job.tempo !== 1) buf = await retime(buf, job.tempo);
    await writeFile(file, buf);
    console.log(`✓ ${job.file} ${job.voice} ${(buf.length / 1024).toFixed(0)} КБ за ${Date.now() - t0} мс`);
  } catch (e) {
    console.error(`✗ ${job.file}: ${e.message}`);
    process.exitCode = 1;
  }
}
