import "./style.css";
import { gsap } from "gsap";
import { SplitText } from "gsap/SplitText";
import { CustomEase } from "gsap/CustomEase";

import logoSvg from "./logo.svg?raw";

import QRCode from "qrcode";
import dialog from "./dialog.json";
import { KG_OUTLINE } from "./kg-outline";
import {
  chain,
  constellation,
  dust,
  growth,
  network,
  orbs,
  outlineDraw,
  outlinePoint,
  professionDraw,
  px,
  qr,
  rectDraw,
  silhouettes,
  spark,
  sphere,
  spheres,
  storyDraw,
  svgDraw,
  textDraw,
  wave,
  withBeacon,
  GLYPH_FONT,
  UNIT,
  type Shape,
} from "./shapes";
import { Swarm } from "./swarm";
import { Voice, synthesize, ttsKey, type Side } from "./voice";

gsap.registerPlugin(SplitText, CustomEase);
CustomEase.create("airun", "0.16, 1, 0.3, 1");

const params = new URLSearchParams(location.search);
const EXPORT = params.has("export");
/** Запись видео по сценам (scripts/make-videos.mjs): время идёт кадрами. */
const CAPTURE = params.has("capture");

/* ───────────── сцена 1920×1080, вписанная в окно ───────────── */

const stage = document.getElementById("stage")!;
const canvas = document.getElementById("swarm") as HTMLCanvasElement;
const swarm = new Swarm(canvas);

function fit() {
  const s = Math.min(innerWidth / 1920, innerHeight / 1080);
  stage.style.transform = `translate(${-960 * s}px, ${-540 * s}px) scale(${s})`;
  swarm.resize(1920, 1080, Math.min(2.5, s * devicePixelRatio));
}
addEventListener("resize", fit);
fit();

/* ───────────── формы ───────────── */

/** Думающие шары демо: слева Айбек (синий), справа Айнура (розовая). */
const ORB_R = 1.25;
const ORB_L = px(560, 480);
const ORB_RIGHT = px(1360, 480);

/**
 * Тёмная сцена на демо. Сайт светлый, но шарам нужна ночь; переход
 * растянут на 2,8 с вместе с переливом роя. false — демо на белом.
 */
const DEMO_NIGHT = false;
const NIGHT_S = 2.8;

// Ядро обложки — как на лендинге: над маркой AIRUN 2.0.
const COVER = sphere(px(960, 415), 1.28);
// Цикл 1.0: четыре продукта на одной орбите вокруг ядра.
const CYCLE_C = px(960, 625);
const cycle = constellation(CYCLE_C, 1.3, 4);

/** Матрица QR-кода: true — тёмный модуль. */
function qrModules(url: string): boolean[][] {
  const code = QRCode.create(url, { errorCorrectionLevel: "L" });
  const n = code.modules.size;
  return Array.from({ length: n }, (_, r) =>
    Array.from({ length: n }, (_, c) => Boolean(code.modules.get(r, c))),
  );
}

/** Ровные шары: вихрь слабее, чтобы одинаковые сгустки и выглядели одинаково. */
function calmed(shape: Shape, flow: number): Shape {
  shape.flow = flow;
  return shape;
}

// Карта Кыргызстана и огонёк на месте Бишкека (42,87° с. ш., 74,59° в. д.).
const MAP_C = px(960, 640);
const MAP_SPAN = 6.9;
const BISHKEK = outlinePoint(KG_OUTLINE, 74.59, 42.87, MAP_C, MAP_SPAN);

// Россыпь искр: 64 сгустка разного размера ниже заголовка, без наложений
// на подпись внизу. Место и размер — хешем, одни и те же при каждом запуске.
const SPARKS = Array.from({ length: 64 }, (_, k) => {
  const col = k % 16;
  const row = Math.floor(k / 16);
  const h1 = Math.abs(Math.sin(k * 12.9898) * 43758.5453) % 1;
  const h2 = Math.abs(Math.sin(k * 78.233) * 12345.678) % 1;
  const h3 = Math.abs(Math.sin(k * 39.425) * 9871.123) % 1;
  return {
    c: px(120 + col * 112 + (h1 - 0.5) * 80, 400 + row * 118 + (h2 - 0.5) * 80),
    r: 0.07 + 0.11 * h3 * h3,
  };
});

async function buildShapes() {
  await document.fonts.load(`700 100px ${GLYPH_FONT}`, "ЯӨ1.0");

  // Столбцы «первые результаты»: условная картинка без чисел — свой столбец
  // ниже трёх чужих. Раскладка та же, что у подписей в index.html.
  const bar = (x: number, hpx: number, mine: boolean) => {
    const big = Math.max(hpx, 110);
    return {
      draw: rectDraw(110 / big, hpx / big),
      center: px(x, 800 - hpx / 2),
      span: big / UNIT,
      weight: hpx * (mine ? 1.6 : 0.7),
      slab: 0.05,
    };
  };
  const RIGHT = px(1440, 540);
  const MID = px(960, 590);
  const one = (draw: Parameters<typeof silhouettes>[0][number]["draw"], center: [number, number], span: number, flow = 0.13) =>
    silhouettes([{ draw, center, span, slab: 0.05 }], flow);

  const [bars, barSolo, chat, version, mic, translate, screen, doc, house, lens, logoFinal, mapBase] = await Promise.all([
    silhouettes([bar(660, 300, true), bar(900, 400, false), bar(1060, 450, false), bar(1220, 380, false)], 0.1),
    // первые результаты: один высокий столбец Airun
    silhouettes([bar(960, 300, true)], 0.1),
    one(storyDraw("chat"), MID, 2.9),
    one(textDraw("1.0", 170), px(960, 590), 5.2, 0.14),
    one(storyDraw("mic"), MID, 2.9),
    one(storyDraw("translate"), MID, 2.9),
    one(storyDraw("screen"), RIGHT, 3.9),
    one(storyDraw("doc"), RIGHT, 3.7),
    one(storyDraw("house"), RIGHT, 3.9),
    one(professionDraw("research"), RIGHT, 3.6),
    silhouettes([{ draw: svgDraw(logoSvg), center: px(960, 395), span: 3.05 }]),
    silhouettes([{ draw: outlineDraw(KG_OUTLINE), center: MAP_C, span: MAP_SPAN, slab: 0.06 }], 0.12),
  ]);

  return {
    cover: COVER,
    spark: spark(px(960, 620)),
    // три гиганта и маленькая искра под ними
    giants: calmed(
      spheres([
        ...[380, 960, 1540].map((x) => ({ c: px(x, 500), r: 0.8 })),
        { c: px(960, 900), r: 0.2 },
      ]),
      0.45,
    ),
    version,
    barSolo,
    bars,
    chat,
    growth: growth(-4.7, 4.7, -1.4, 2.3),
    wave: wave(-4.7, 4.7, px(960, 590)[1], 1.05),
    mic,
    translate,
    cycle: cycle.shape,
    screen,
    doc,
    house,
    network: network(
      px(960, 450),
      [px(380, 720), px(960, 740), px(1540, 720)],
      [
        px(170, 560), px(250, 430), px(520, 520), px(600, 690), px(160, 760),
        px(790, 640), px(1130, 640),
        px(1750, 560), px(1670, 430), px(1400, 520), px(1320, 690), px(1760, 760),
      ],
    ),
    orbs: orbs([ORB_L, ORB_RIGHT], ORB_R),
    map: withBeacon(mapBase, BISHKEK, 1500, 0.07),
    // суверенная модель: ядро над маркой AIRUN 2.0
    core: sphere(px(960, 420), 1.22),
    // данные: рой рассыпается в поле во весь кадр, гуще справа
    data: Object.assign(dust(5.5, 0.4, -3.1, 3.1), { alpha: 1 }),
    chain: chain([380, 960, 1540].map((x) => px(x, 520)), 0.62),
    lens,
    // искры по всему кадру: каждая — кто-то из зала
    sparks: calmed(spheres(SPARKS), 0.3),
    qr: qr(qrModules("https://airun.kg"), px(1440, 540), 3.7),
    final: logoFinal,
  } satisfies Record<string, Shape>;
}

type Shapes = Awaited<ReturnType<typeof buildShapes>>;

/* ───────────── слайды ───────────── */

type SlideDef = {
  id: string;
  /** Форма роя на каждом шаге слайда. */
  shapes: (keyof Shapes)[];
  enter?: (step: number) => void;
  leave?: () => void;
  /** Перехватить «вперёд»: вернуть true, если шаг потрачен внутри слайда. */
  next?: (step: number) => boolean;
};

const sections = [...document.querySelectorAll<HTMLElement>(".slide")];

/* Демо: диалог двух голосов */
const voice = new Voice();
const audioUrls = import.meta.glob("./audio/[0-9]*.mp3", { query: "?url", import: "default", eager: true }) as Record<
  string,
  string
>;
const buffers: (AudioBuffer | null)[] = [];
const demo = {
  run: 0,
  playing: false,
  finished: false,
  side: null as Side | null,
  skip: null as (() => void) | null,
};

/** Средняя громкость речи: RMS по кускам, где есть голос (паузы не в счёт). */
function speechRms(buffer: AudioBuffer): number {
  const d = buffer.getChannelData(0);
  let sum = 0;
  let n = 0;
  for (let at = 0; at + 1024 <= d.length; at += 1024) {
    let e = 0;
    for (let i = at; i < at + 1024; i++) e += d[i] * d[i];
    e /= 1024;
    if (e > 1e-4) {
      sum += e;
      n++;
    }
  }
  return n ? Math.sqrt(sum / n) : 0;
}

/**
 * Голоса на одной громкости: реплики правого голоса (Айзат) подтянуты
 * к средней громкости левого (Аксакал). Считается по самим записям,
 * поэтому после новой озвучки ничего подбирать не надо.
 */
const gains: number[] = [];
function levelVoices() {
  const rms = buffers.map((b) => speechRms(b!));
  const left = rms.filter((_, i) => dialog.lines[i].side === "left");
  const target = left.reduce((a, b) => a + b, 0) / Math.max(1, left.length);
  buffers.forEach((b, i) => {
    gains[i] = 1;
    if (dialog.lines[i].side !== "right" || !rms[i] || !target) return;
    const d = b!.getChannelData(0);
    let peak = 0;
    for (let k = 0; k < d.length; k++) peak = Math.max(peak, Math.abs(d[k]));
    const g = Math.min(target / rms[i], 0.98 / (peak || 1), 4);
    for (let c = 0; c < b!.numberOfChannels; c++) {
      const ch = b!.getChannelData(c);
      for (let k = 0; k < ch.length; k++) ch[k] *= g;
    }
    gains[i] = g;
  });
}

let audioReady: Promise<void> | null = null;
function loadAudio() {
  return (audioReady ??= decodeAudio().then(levelVoices));
}

async function decodeAudio() {
  const keys = Object.keys(audioUrls).sort();
  await Promise.all(
    keys.map(async (k, i) => {
      if (buffers[i]) return;
      const bytes = await fetch(audioUrls[k]).then((r) => r.arrayBuffer());
      buffers[i] = await voice.decode(bytes);
    }),
  );
}

const demoEl = sections.find((s) => s.dataset.id === "demo")!;
const subKy = demoEl.querySelector<HTMLElement>(".sub-ky")!;
const subRu = demoEl.querySelector<HTMLElement>(".sub-ru")!;
const speakers = [...demoEl.querySelectorAll<HTMLElement>(".speaker")];

function setSpeaker(side: Side | null) {
  demo.side = side;
  speakers.forEach((s) => s.classList.toggle("on", s.dataset.side === side));
}

/** Субтитр: слова проступают по ходу реплики. */
function subtitle(ky: string, ru: string, seconds: number) {
  subKy.innerHTML = ky
    .split(" ")
    .map((w) => `<span style="opacity:.12">${w}</span>`)
    .join(" ");
  subRu.textContent = ru;
  const words = subKy.querySelectorAll("span");
  gsap.to(words, {
    opacity: 1,
    duration: 0.35,
    ease: "power1.out",
    stagger: Math.max(0.05, (seconds * 0.82) / words.length),
  });
  gsap.fromTo(subRu, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.8, ease: "airun", delay: 0.2 });
}

async function speak(buffer: AudioBuffer, side: Side, ky: string, ru: string) {
  setSpeaker(side);
  subtitle(ky, ru, buffer.duration);
  await voice.play(buffer);
}

async function playDialog() {
  const run = ++demo.run;
  demo.playing = true;
  demo.finished = false;
  await loadAudio();
  for (let i = 0; i < dialog.lines.length; i++) {
    if (run !== demo.run) return;
    const line = dialog.lines[i];
    cues.push({ line: i, at: vt, gain: gains[i] ?? 1 });
    const ended = speak(buffers[i]!, line.side as Side, line.ky, line.ru);
    // «Вперёд» во время реплики — оборвать её и перейти к следующей.
    await Promise.race([ended, new Promise<void>((r) => (demo.skip = r))]);
    voice.stop();
    if (run !== demo.run) return;
    await wait(0.5);
  }
  if (run !== demo.run) return;
  setSpeaker(null);
  demo.playing = false;
  demo.finished = true;
}

function stopDialog() {
  demo.run++;
  demo.playing = false;
  demo.skip?.();
  voice.stop();
  setSpeaker(null);
}

const wait = (s: number) =>
  new Promise<void>((r) => (CAPTURE ? gsap.delayedCall(s, () => r()) : setTimeout(r, s * 1000)));

/* Запись видео: общие часы кадров, моменты начала реплик для сведения звука. */
let vt = 0;
const cues: { line: number; at: number; gain: number }[] = [];
if (CAPTURE) {
  swarm.manual = true;
  gsap.ticker.remove(gsap.updateRoot);
  voice.virtual = { now: () => vt, after: (s, fn) => void gsap.delayedCall(s, fn) };
  document.body.classList.add("capture");
  Object.assign(window, {
    __cues: cues,
    __vt: () => vt,
    /** Один кадр записи: сдвинуть часы, анимации текста, переходы CSS и рой. */
    __frame(dt: number) {
      vt += dt;
      gsap.updateRoot(vt);
      for (const a of document.getAnimations()) {
        a.pause();
        a.currentTime = Number(a.currentTime ?? 0) + dt * 1000;
      }
      swarm.frame(dt);
    },
  });
}

const SLIDES: SlideDef[] = [
  {
    // Обложка: ядро роя и марка AIRUN 2.0.
    id: "cover",
    shapes: ["cover"],
  },
  // Как начинали и цикл AIRUN 1.0
  { id: "idea", shapes: ["spark", "giants"] },
  { id: "build", shapes: ["version"] },
  { id: "first", shapes: ["barSolo", "bars"] },
  { id: "better", shapes: ["growth"] },
  { id: "llm", shapes: ["chat"] },
  { id: "tts", shapes: ["wave"] },
  { id: "asr", shapes: ["mic"] },
  { id: "mt", shapes: ["translate"] },
  { id: "cycle", shapes: ["cycle"] },
  // Тут всё и окупилось: клиенты
  { id: "etno", shapes: ["screen", "screen"] },
  { id: "banks", shapes: ["doc", "doc"] },
  { id: "kenesh", shapes: ["house", "house"] },
  { id: "scale", shapes: ["network"] },
  // Своя суверенная модель: AIRUN 2.0
  { id: "v2", shapes: ["core"] },
  { id: "data", shapes: ["data"] },
  { id: "reason", shapes: ["chain"] },
  { id: "search", shapes: ["lens"] },
  { id: "youth", shapes: ["sparks", "map"] },
  // Диалог
  {
    id: "demo",
    shapes: ["orbs", "orbs"],
    enter(step) {
      // Шары демо: свои центры и розовый у Айнуры (обложка их меняет).
      swarm.material.uniforms.uOrbL.value.set(...ORB_L);
      swarm.material.uniforms.uOrbR.value.set(...ORB_RIGHT);
      swarm.material.uniforms.uPinkOn.value = 1;
      if (DEMO_NIGHT) {
        document.body.classList.add("night");
        gsap.to(swarm.material.uniforms.uDark, { value: 1, duration: NIGHT_S, ease: "sine.inOut" });
      }
      gsap.to(swarm.material.uniforms.uOrbs, { value: 1, duration: 1.2, overwrite: true });
      void loadAudio();
      if (step >= 1 && !demo.playing && !demo.finished && !EXPORT) void playDialog();
    },
    leave() {
      stopDialog();
      demo.finished = false;
      subKy.textContent = "";
      subRu.textContent = "";
      closeLive();
      document.body.classList.remove("night");
      gsap.to(swarm.material.uniforms.uDark, { value: 0, duration: NIGHT_S, ease: "sine.inOut" });
      // гаснет не раньше, чем рой перельётся в следующую форму
      gsap.to(swarm.material.uniforms.uOrbs, { value: 0, duration: 0.6, delay: 2.9, overwrite: true });
    },
    next(step) {
      if (step === 1 && demo.playing) {
        demo.skip?.();
        return true;
      }
      return false;
    },
  },
  // QR
  { id: "final", shapes: ["final", "qr"] },
];

/* ───────────── текст: появление строками из-под маски ───────────── */

const LEAF = ".split, .caption, .label, .source, .eyebrow, .ring-num, .uses li, .pairs li, .agenda li, .pin, .bar-val, .bar-name, .bar-set, .city li, .stats .cell, .number-xl, .speaker, .node";

function stepOf(el: Element): number {
  const host = el.closest<HTMLElement>("[data-step]");
  return host ? Number(host.dataset.step) : 0;
}

function untilOf(el: Element): number {
  const host = el.closest<HTMLElement>("[data-until]");
  return host ? Number(host.dataset.until) : Infinity;
}

/** Виден ли элемент на шаге k: появился не позже k и ещё не ушёл. */
function visibleAt(el: Element, k: number) {
  return stepOf(el) <= k && k <= untilOf(el);
}

function leaves(section: HTMLElement): HTMLElement[] {
  const all = [...section.querySelectorAll<HTMLElement>(LEAF)];
  return all.filter((el) => !all.some((o) => o !== el && o.contains(el)));
}

const splits = new Map<HTMLElement, HTMLElement[]>();
function linesOf(el: HTMLElement): HTMLElement[] {
  if (!splits.has(el)) {
    const s = SplitText.create(el, { type: "lines", mask: "lines", linesClass: "line" });
    s.masks.forEach((m) => m.classList.add("line-mask"));
    splits.set(el, s.lines as HTMLElement[]);
  }
  return splits.get(el)!;
}

function hideText(el: HTMLElement) {
  gsap.killTweensOf(el);
  if (el.classList.contains("split")) {
    const lines = linesOf(el);
    gsap.killTweensOf(lines);
    gsap.set(el, { opacity: 1, y: 0 });
    gsap.set(lines, { yPercent: 115 });
  } else {
    gsap.set(el, { opacity: 0, y: 24 });
  }
}

function showText(el: HTMLElement, delay: number, instant: boolean) {
  const d = instant ? 0 : 1;
  if (el.classList.contains("split")) {
    gsap.to(linesOf(el), { yPercent: 0, duration: 1.1 * d, ease: "airun", stagger: 0.09 * d, delay: delay * d });
  } else {
    gsap.to(el, { opacity: 1, y: 0, duration: 0.9 * d, ease: "airun", delay: delay * d });
  }
  el.querySelectorAll<HTMLElement>(".count").forEach((c) => countUp(c, delay, instant));
}

function fmt(v: number, digits: number) {
  // тысячи отбиваются неразрывным пробелом: 5 600
  return v.toFixed(digits).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
}

function countUp(el: HTMLElement, delay: number, instant: boolean) {
  const to = Number(el.dataset.to);
  const digits = Number(el.dataset.digits ?? 0);
  const o = { v: 0 };
  gsap.killTweensOf(o);
  if (instant) {
    el.textContent = fmt(to, digits);
    return;
  }
  gsap.to(o, {
    v: to,
    duration: 2,
    delay: delay + 0.2,
    ease: "power3.out",
    onUpdate: () => (el.textContent = fmt(o.v, digits)),
  });
}

/* ───────────── навигация ───────────── */

let shapes: Shapes | null = null;
let index = 0;
let step = 0;

function stepsOf(i: number): number {
  const def = SLIDES[i];
  const marks = [...sections[i].querySelectorAll<HTMLElement>("[data-step]")].map((e) => Number(e.dataset.step));
  return Math.max(def.shapes.length, 1 + Math.max(0, ...marks));
}

function applyShape(i: number, k: number, instant: boolean) {
  if (!shapes) return;
  const def = SLIDES[i];
  const name = def.shapes[Math.min(k, def.shapes.length - 1)];
  const shape = shapes[name];
  if (swarm.current === shape) return;
  if (instant) swarm.snap(shape);
  else swarm.morph(shape, name === "orbs" ? NIGHT_S : 2.8);
}

/** Показать слайд `i` на шаге `k`. */
function show(i: number, k: number, opts: { instant?: boolean; from?: number } = {}) {
  const instant = !!opts.instant || EXPORT;
  const prev = opts.from;
  if (prev !== undefined && prev !== i) {
    const old = sections[prev];
    SLIDES[prev].leave?.();
    const els = leaves(old);
    gsap.to(els, {
      opacity: 0,
      y: -20,
      duration: instant ? 0 : 0.45,
      ease: "power2.in",
      stagger: instant ? 0 : 0.02,
      // Снимаем слайд после того, как index уже сменился: при мгновенном
      // переходе onComplete срабатывает раньше, и старый слайд оставался.
      onComplete: () => {
        setTimeout(() => index !== prev && old.classList.remove("active"));
      },
    });
  }

  const section = sections[i];
  const entering = prev !== i;
  if (entering) {
    section.classList.add("active");
    leaves(section).forEach(hideText);
  }
  // Что появляется и что уходит на этом шаге (data-step / data-until).
  const all = leaves(section);
  const outgoing = entering ? [] : all.filter((el) => visibleAt(el, step) && !visibleAt(el, k));
  const incoming = all.filter((el) => visibleAt(el, k) && (entering || !visibleAt(el, step)));
  outgoing.forEach((el) => {
    gsap.killTweensOf(el);
    gsap.to(el, {
      opacity: 0,
      y: -24,
      duration: instant ? 0 : 0.5,
      ease: "power2.in",
      onComplete: () => hideText(el),
    });
  });
  const base = (entering && prev !== undefined) || outgoing.length ? 0.6 : 0.1;
  incoming.forEach((el, n) => {
    if (!entering) hideText(el);
    showText(el, base + n * 0.08, instant);
  });

  applyShape(i, k, instant);
  if (entering || k !== step) SLIDES[i].enter?.(k);

  index = i;
  step = k;
  history.replaceState(null, "", `#${i + 1}${k ? "." + k : ""}`);
  (document.getElementById("progress") as HTMLElement).style.width = `${(i / (SLIDES.length - 1)) * 100}%`;
  startClock();
  hud();
}

function next() {
  if (SLIDES[index].next?.(step)) return;
  if (step + 1 < stepsOf(index)) show(index, step + 1, { from: index });
  else if (index + 1 < SLIDES.length) show(index + 1, 0, { from: index });
}

function prev() {
  if (step > 0) {
    if (SLIDES[index].id === "demo") stopDialog();
    show(index, step - 1, { from: index });
  } else if (index > 0) show(index - 1, stepsOf(index - 1) - 1, { from: index });
}

function go(i: number, k = 0) {
  i = Math.max(0, Math.min(SLIDES.length - 1, i));
  show(i, Math.min(k, stepsOf(i) - 1), { from: index === i ? undefined : index });
}

/* ───────────── живой синтез в демо (клавиша L) ───────────── */

const liveForm = demoEl.querySelector<HTMLFormElement>(".live-input")!;
const liveInput = liveForm.querySelector("input")!;
const liveWho = liveForm.querySelector<HTMLButtonElement>(".who")!;
let liveSide: Side = "right";

function openLive() {
  if (SLIDES[index].id !== "demo") return;
  stopDialog();
  liveForm.hidden = false;
  document.body.classList.add("show-cursor");
  liveInput.focus();
}
function closeLive() {
  liveForm.hidden = true;
  liveInput.blur();
}
function toggleWho() {
  liveSide = liveSide === "right" ? "left" : "right";
  liveWho.textContent = dialog.voices[liveSide].name;
}
liveWho.addEventListener("click", toggleWho);
liveForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = liveInput.value.trim();
  if (!text || liveForm.classList.contains("busy")) return;
  liveForm.classList.add("busy");
  voice.ensure();
  try {
    const bytes = await synthesize(text, dialog.voices[liveSide].id, dialog.voices[liveSide].speed, (dialog.voices[liveSide] as { style?: string }).style);
    const buffer = await voice.decode(bytes);
    liveInput.value = "";
    await speak(buffer, liveSide, text, "");
    setSpeaker(null);
  } catch (err) {
    subKy.textContent = "";
    subRu.textContent = `Нет связи с Airun TTS (${(err as Error).message}). Запись диалога на месте: нажмите R`;
  } finally {
    liveForm.classList.remove("busy");
  }
});
liveInput.addEventListener("keydown", (e) => {
  e.stopPropagation();
  // Кликер во время ввода: закрыть поле и листать, а не застрять в нём.
  if (e.key === "PageDown" || e.key === "PageUp") {
    e.preventDefault();
    closeLive();
    if (e.key === "PageDown") next();
    else prev();
    return;
  }
  if (e.key === "Escape") closeLive();
  if (e.key === "Tab") {
    e.preventDefault();
    toggleWho();
  }
});

/* ───────────── клавиши: кликер шлёт PageDown/PageUp ───────────── */

/** Затемнение по кнопке «чёрный экран» на кликере (B или точка). */
const blank = document.createElement("div");
blank.id = "blank";
document.body.appendChild(blank);

addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLInputElement) return;
  voice.ensure(); // жест пользователя — разрешение на звук
  // Удержанная кнопка кликера не пролистывает несколько слайдов подряд.
  if (e.repeat) {
    e.preventDefault();
    return;
  }
  // Пока экран затемнён, любая кнопка кликера сначала его открывает.
  if (document.body.classList.contains("blanked") && e.key !== "F5") {
    e.preventDefault();
    document.body.classList.remove("blanked");
    return;
  }
  switch (e.key) {
    case "F5":
      // Кнопка «старт показа» на кликере шлёт F5 / Shift+F5: вместо
      // перезагрузки страницы посреди выступления — полный экран.
      e.preventDefault();
      if (!document.fullscreenElement) void document.documentElement.requestFullscreen();
      break;
    case "b":
    case "B":
    case "и":
    case "И":
    case ".":
    case "ю":
      e.preventDefault();
      document.body.classList.add("blanked");
      break;
    case "ArrowRight":
    case "ArrowDown":
    case "PageDown":
    case " ":
    case "Enter":
      e.preventDefault();
      next();
      break;
    case "ArrowLeft":
    case "ArrowUp":
    case "PageUp":
    case "Backspace":
      e.preventDefault();
      prev();
      break;
    case "Home":
      go(0);
      break;
    case "End":
      go(SLIDES.length - 1);
      break;
    case "f":
    case "F":
    case "а":
    case "А":
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen();
      break;
    case "t":
    case "T":
    case "е":
    case "Е":
      hudOn = !hudOn;
      hud();
      break;
    case "l":
    case "L":
    case "д":
    case "Д":
      e.preventDefault();
      openLive();
      break;
    case "k":
    case "K":
    case "л":
    case "Л":
      ttsKey(true);
      break;
    case "d":
    case "D":
    case "в":
    case "В":
      go(SLIDES.findIndex((x) => x.id === "demo"));
      break;
    case "r":
    case "R":
    case "к":
    case "К":
      if (SLIDES[index].id === "demo") {
        closeLive();
        stopDialog();
        if (step < 1) show(index, 1, { from: index });
        else void playDialog();
      }
      break;
    default:
      if (/^[0-9]$/.test(e.key)) go(e.key === "0" ? 9 : Number(e.key) - 1);
  }
});

// Клик мыши — вперёд (если кликер работает мышью), правый — назад.
addEventListener("click", (e) => {
  if ((e.target as HTMLElement).closest(".live-input")) return;
  voice.ensure();
  next();
});
addEventListener("contextmenu", (e) => {
  e.preventDefault();
  prev();
});

let cursorTimer = 0;
addEventListener("mousemove", () => {
  document.body.classList.add("show-cursor");
  clearTimeout(cursorTimer);
  cursorTimer = window.setTimeout(() => liveForm.hidden && document.body.classList.remove("show-cursor"), 1800);
});

/* ───────────── таймер спикера (клавиша T) ───────────── */

let hudOn = false;
let started = 0;
const KEYNOTE = 15 * 60;
function startClock() {
  if (!started && index > 0) started = performance.now();
}
function hud() {
  const el = document.getElementById("hud")!;
  el.hidden = !hudOn;
  if (!hudOn) return;
  const s = started ? Math.floor((performance.now() - started) / 1000) : 0;
  el.querySelector(".hud-slide")!.textContent = `${index + 1}/${SLIDES.length}${step ? "." + step : ""}`;
  el.querySelector(".hud-time")!.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} / 15:00`;
  el.classList.toggle("over", s > KEYNOTE);
}
setInterval(hud, 1000);

/* ───────────── кадр: голос → рой ───────────── */

swarm.material.uniforms.uOrbL.value.set(...ORB_L);
swarm.material.uniforms.uOrbR.value.set(...ORB_RIGHT);
// Поток — между поверхностями шаров, с запасом на их дыхание.
swarm.stream.uniforms.uA.value.set(ORB_L[0] + ORB_R + 0.3, ORB_L[1]);
swarm.stream.uniforms.uB.value.set(ORB_RIGHT[0] - ORB_R - 0.3, ORB_RIGHT[1]);
const BLUE = swarm.material.uniforms.uLight.value.clone();
const PINK = swarm.material.uniforms.uPLight.value.clone();

const halos = [...demoEl.querySelectorAll<HTMLElement>(".halo")];
const vL = { v: 0 };
const vR = { v: 0 };
swarm.onFrame = () => {
  const level = voice.sample();
  const u = swarm.material.uniforms;
  const tl = demo.side === "left" ? level : 0;
  const tr = demo.side === "right" ? level : 0;
  vL.v += (tl - vL.v) * 0.35;
  vR.v += (tr - vR.v) * 0.35;
  u.uVoiceL.value = vL.v;
  u.uVoiceR.value = vR.v;
  // ореол шара разгорается от голоса
  halos[0].style.opacity = String(0.3 + vL.v * 0.9);
  halos[1].style.opacity = String(0.3 + vR.v * 0.9);
  halos[0].style.transform = `translate(-50%, -50%) scale(${1 + vL.v * 0.25})`;
  halos[1].style.transform = `translate(-50%, -50%) scale(${1 + vR.v * 0.25})`;
  const s = swarm.stream.uniforms;
  const on = SLIDES[index].id === "demo" && demo.side ? 1 : 0;
  s.uOn.value += (on - s.uOn.value) * 0.06;
  s.uLevel.value += (level - s.uLevel.value) * 0.3;
  if (demo.side) {
    s.uDir.value = demo.side === "left" ? 1 : -1;
    // цвет потока: от говорящего к слушающему
    s.uFrom.value.copy(demo.side === "left" ? BLUE : PINK);
    s.uTo.value.copy(demo.side === "left" ? PINK : BLUE);
  }
};

/* ───────────── подписи узлов «Науки» ───────────── */

const NODE_LABELS = [
  ["Языковая модель", "отвечает"],
  ["Синтез речи", "говорит"],
  ["Распознавание речи", "слышит"],
  ["Переводчик", "переводит"],
];
const nodesEl = sections.find((s) => s.dataset.id === "cycle")!.querySelector(".nodes")!;
const SCI_C = CYCLE_C;
cycle.points.forEach(([x, y], k) => {
  const el = document.createElement("div");
  el.className = "node";
  // Подпись — снаружи орбиты, по лучу от центра: не ложится на узел и пыль.
  // Справа — сбоку от узла; сверху — над ним; слева и снизу — под ним
  // (слева стоит текст слайда, туда подписи не пускаем).
  const a = Math.atan2(y - SCI_C[1], x - SCI_C[0]);
  const cx = Math.cos(a);
  const cy = Math.sin(a);
  const R = 0.82;
  let lx = x;
  let ly = y - R;
  let t = "translate(-50%, 0)";
  if (cx > 0.3) [lx, ly, t] = [x + 0.6, y, "translate(0, -50%)"];
  else if (cx < -0.6) [lx, ly, t] = [x - 0.6, y, "translate(-100%, -50%)"];
  else if (cy > 0.6) [lx, ly, t] = [x, y + R, "translate(-50%, -100%)"];
  el.style.left = `${lx * UNIT + 960}px`;
  el.style.top = `${540 - ly * UNIT}px`;
  el.style.transform = t;
  el.style.textAlign = cx > 0.3 ? "left" : cx < -0.6 ? "right" : "center";
  el.innerHTML = `${NODE_LABELS[k][0]}<small>${NODE_LABELS[k][1]}</small>`;
  nodesEl.appendChild(el);
});

/* ───────────── старт ───────────── */

async function boot() {
  await document.fonts.ready;
  const [, h] = location.hash.slice(1).split(".");
  const start = Math.max(0, Number(location.hash.slice(1).split(".")[0] || 1) - 1);
  // Первая форма — сразу, остальные досчитываются: обложка не ждёт растров.
  if (EXPORT) swarm.snap(COVER);
  else swarm.morph(COVER, 3.2);
  show(Math.min(start, SLIDES.length - 1), Number(h || 0), { instant: EXPORT });
  shapes = await buildShapes();
  applyShape(index, step, EXPORT);
  (window as unknown as { __ready: boolean }).__ready = true;
}

(window as unknown as { __go: typeof go }).__go = go;
// Для скриптов проверки и экспорта: id слайдов и число шагов каждого.
(window as unknown as { __slides: { id: string; steps: number }[] }).__slides = SLIDES.map((sl, i) => ({ id: sl.id, steps: stepsOf(i) }));
(window as unknown as { __demo: typeof demo }).__demo = demo;
void boot();
