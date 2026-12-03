/**
 * Формы роя. Каждая форма — набор из N точек (позиция, глубина в силуэте,
 * нормаль к кромке) плюс характер движения. Порядок точек произвольный:
 * кому какая точка достанется, решает `assign` в момент перехода.
 *
 * Координаты — мировые единицы сцены: кадр 16:9 шириной 10,667 и высотой 6,
 * одна единица = 180 px макета 1920×1080. Перевод — `px()` ниже: так
 * раскладку частиц можно мерить в тех же пикселях, что и вёрстку.
 */

export const N = 28000;
export const UNIT = 180;

/** Пиксели макета 1920×1080 → мировые координаты. */
export const px = (x: number, y: number): [number, number] => [
  (x - 960) / UNIT,
  (540 - y) / UNIT,
];

export type Shape = {
  pos: Float32Array; // N*3
  depth: Float32Array; // N, 0 — кромка, 1 — глубина
  normal: Float32Array; // N*2
  /** Сила вихревого сноса: сфера ~1, плотный силуэт ~0.15. */
  flow: number;
  /** Сфера вращается вокруг своей оси Y. */
  spin: number;
  spinCenter: [number, number, number];
  /** Покачивание волной (звуковая дорожка). */
  wobble: number;
  /** Общая плотность (прозрачность) формы. */
  alpha: number;
  /** Сколько формы разрешено шевелиться: 1 — как на сайте, 0.15 — QR. */
  calm: number;
  /** Множитель размера частиц: QR набирается крупными, чтобы модули были сплошными. */
  size: number;
  /** Вращение в плоскости экрана вокруг spinCenter, рад/с (спираль зёрен). */
  roll: number;
  /** Плавание: каждая частица кружит вокруг своей точки, радиус в ед. сцены (QR). */
  swirl: number;
  /** Покачивание фигуры целиком (как одно тело), 0…1. */
  float: number;
  /** Форма — думающие шары демо (1): у неё свои вращение, дыхание и цвет. */
  orb: number;
};

export function hash(i: number, salt = 0): number {
  const x = Math.sin(i * 127.1 + 311.7 + salt * 17.13) * 43758.5453;
  return x - Math.floor(x);
}

function gauss(i: number, salt: number): number {
  const u = Math.max(1e-6, hash(i, salt));
  const v = hash(i, salt + 3.3);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function blank(): Shape {
  return {
    pos: new Float32Array(N * 3),
    depth: new Float32Array(N).fill(1),
    normal: new Float32Array(N * 2),
    flow: 0.2,
    spin: 0,
    spinCenter: [0, 0, 0],
    wobble: 0,
    alpha: 1,
    calm: 1,
    size: 1,
    roll: 0,
    swirl: 0,
    float: 0,
    orb: 0,
  };
}

/** Делит N на доли по весам, остаток — последней. */
function split(weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const out = weights.map((w) => Math.floor((N * w) / sum));
  out[out.length - 1] += N - out.reduce((a, b) => a + b, 0);
  return out;
}

/* ───────────────────────── объёмы ───────────────────────── */

function fillSphere(
  s: Shape,
  from: number,
  count: number,
  c: [number, number, number],
  r: number,
  shell = 0.1,
) {
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let k = 0; k < count; k++) {
    const i = from + k;
    const t = (k + 0.5) / count;
    const y = 1 - t * 2;
    const rr = Math.sqrt(Math.max(0, 1 - y * y));
    const th = golden * k;
    const sh = r * (1 + (hash(i, 5) - 0.5) * shell);
    s.pos[i * 3] = c[0] + Math.cos(th) * rr * sh;
    s.pos[i * 3 + 1] = c[1] + y * sh;
    s.pos[i * 3 + 2] = c[2] + Math.sin(th) * rr * sh;
  }
}

export function sphere(c: [number, number], r: number): Shape {
  const s = blank();
  fillSphere(s, 0, N, [c[0], c[1], 0], r);
  s.flow = 1;
  s.spin = 1;
  s.spinCenter = [c[0], c[1], 0];
  return s;
}

export function spheres(list: { c: [number, number]; r: number }[]): Shape {
  const s = blank();
  const counts = split(list.map((l) => l.r * l.r));
  let at = 0;
  list.forEach((l, k) => {
    fillSphere(s, at, counts[k], [l.c[0], l.c[1], 0], l.r, 0.16);
    at += counts[k];
  });
  s.flow = 0.75;
  return s;
}

/** Пыль: рой рассыпан в широкую дымку и медленно плывёт. */
export function dust(x0: number, x1: number, y0: number, y1: number): Shape {
  const s = blank();
  for (let i = 0; i < N; i++) {
    const a = hash(i, 11);
    // гуще к левому краю области — будто облако тает вправо
    const fx = Math.pow(a, 1.7);
    s.pos[i * 3] = x0 + (x1 - x0) * fx;
    s.pos[i * 3 + 1] = y0 + (y1 - y0) * hash(i, 12);
    s.pos[i * 3 + 2] = (hash(i, 13) - 0.5) * 3;
  }
  s.flow = 2.6;
  s.alpha = 0.55;
  return s;
}

/** Звуковая волна: лента из частиц, бегущая по горизонтали. */
export function wave(x0: number, x1: number, y: number, amp: number): Shape {
  const s = blank();
  for (let i = 0; i < N; i++) {
    const t = hash(i, 21);
    const x = x0 + (x1 - x0) * t;
    // огибающая: тише по краям, громче в середине
    const env = Math.pow(Math.sin(Math.PI * t), 1.4);
    const f =
      Math.sin(t * 26) * 0.55 + Math.sin(t * 61 + 1.3) * 0.3 + Math.sin(t * 9 + 0.4) * 0.35;
    const band = gauss(i, 22) * 0.05 * (0.4 + env);
    // часть частиц — вертикальные «столбики» спектра
    const bar = hash(i, 23) < 0.35 ? (hash(i, 24) - 0.5) * 2 * Math.abs(f) * amp * env : 0;
    s.pos[i * 3] = x;
    s.pos[i * 3 + 1] = y + (bar || f * amp * env) + band;
    s.pos[i * 3 + 2] = gauss(i, 25) * 0.08;
    s.depth[i] = 0.4;
  }
  s.flow = 0.25;
  s.wobble = 1;
  return s;
}

/** Горный хребет во всю ширину кадра: два плана. */
export function mountains(): Shape {
  const s = blank();
  const ridge = (x: number, far: boolean) => {
    // пики — сумма острых «шатров» и мягкого шума
    const peaks = far
      ? [[-4.2, -0.9, 1.4], [-1.6, -0.5, 1.6], [1.0, -0.2, 1.3], [3.6, -0.6, 1.5], [5.6, -1.0, 1.2]]
      : [[-5.2, -1.6, 1.2], [-2.8, -1.1, 1.3], [-0.6, -1.5, 1.1], [3.3, 0.05, 1.5], [5.6, -1.2, 1.0]];
    let h = -3.4;
    for (const [px0, py, w] of peaks) {
      const d = Math.abs(x - px0) / w;
      h = Math.max(h, py - d * d * 0.9 - d * 0.55);
    }
    return h + 0.06 * Math.sin(x * 7.3) + 0.035 * Math.sin(x * 17.1 + 1);
  };
  for (let i = 0; i < N; i++) {
    const far = hash(i, 31) < 0.33;
    const x = -5.9 + 11.8 * hash(i, 32);
    const top = ridge(x, far);
    // плотнее у гребня — как снег на вершинах
    const down = Math.pow(hash(i, 33), 2.4) * (top + 3.4);
    s.pos[i * 3] = x;
    s.pos[i * 3 + 1] = top - down + (far ? 0.25 : 0);
    s.pos[i * 3 + 2] = far ? -1.6 + gauss(i, 34) * 0.1 : gauss(i, 35) * 0.12;
    s.depth[i] = Math.min(1, down / 0.25);
  }
  s.flow = 0.18;
  return s;
}

/** Кольца — подложка под крупные числа. */
export function rings(list: { c: [number, number]; r: number }[]): Shape {
  const s = blank();
  const counts = split(list.map(() => 1));
  let at = 0;
  list.forEach((l, k) => {
    for (let j = 0; j < counts[k]; j++) {
      const i = at + j;
      const a = hash(i, 41) * Math.PI * 2;
      const rr = l.r + gauss(i, 42) * 0.07 + (hash(i, 43) < 0.12 ? gauss(i, 44) * 0.22 : 0);
      s.pos[i * 3] = l.c[0] + Math.cos(a) * rr;
      s.pos[i * 3 + 1] = l.c[1] + Math.sin(a) * rr;
      s.pos[i * 3 + 2] = gauss(i, 45) * 0.1;
      s.depth[i] = 0.5;
    }
    at += counts[k];
  });
  s.flow = 0.3;
  return s;
}

/** Созвездие: узлы-сферы на орбите и пыль орбиты между ними. */
export function constellation(c: [number, number], r: number, nodes: number): {
  shape: Shape;
  points: [number, number][];
} {
  const s = blank();
  const points: [number, number][] = [];
  for (let k = 0; k < nodes; k++) {
    const a = Math.PI * 0.5 - (k / nodes) * Math.PI * 2 + 0.25;
    points.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r * 0.92]);
  }
  const orbit = Math.floor(N * 0.22);
  const core = Math.floor(N * 0.18);
  const per = Math.floor((N - orbit - core) / nodes);
  let at = 0;
  points.forEach((p, k) => {
    const count = k === nodes - 1 ? N - orbit - core - per * (nodes - 1) : per;
    fillSphere(s, at, count, [p[0], p[1], 0], 0.36, 0.25);
    at += count;
  });
  fillSphere(s, at, core, [c[0], c[1], 0], 0.62, 0.3);
  at += core;
  for (let i = at; i < N; i++) {
    const a = hash(i, 51) * Math.PI * 2;
    const rr = r + gauss(i, 52) * 0.03;
    s.pos[i * 3] = c[0] + Math.cos(a) * rr;
    s.pos[i * 3 + 1] = c[1] + Math.sin(a) * rr * 0.92;
    s.pos[i * 3 + 2] = gauss(i, 53) * 0.05;
    s.depth[i] = 0.3;
  }
  s.flow = 0.22;
  return { shape: s, points };
}

/* ───────────────────────── силуэты ───────────────────────── */

const RASTER = 360;

type Raster = (ctx: CanvasRenderingContext2D, R: number) => void | Promise<void>;

export type Silhouette = {
  draw: Raster;
  center: [number, number];
  /** Сторона квадрата растра в мировых единицах. */
  span: number;
  weight?: number;
  slab?: number;
};

async function svgImage(svg: string): Promise<HTMLImageElement> {
  const sized = svg.replace(/<svg\b/, `<svg width="${RASTER}" height="${RASTER}"`);
  const url = URL.createObjectURL(new Blob([sized], { type: "image/svg+xml" }));
  const img = new Image();
  img.src = url;
  await img.decode();
  URL.revokeObjectURL(url);
  return img;
}

export function svgDraw(svg: string, pad = 0): Raster {
  return async (ctx, R) => {
    const img = await svgImage(svg);
    ctx.drawImage(img, pad * R, pad * R, R * (1 - 2 * pad), R * (1 - 2 * pad));
  };
}

function edgeDistance(mask: Uint8Array): Float32Array {
  const R = RASTER;
  const dist = new Float32Array(R * R);
  for (let i = 0; i < dist.length; i++) dist[i] = mask[i] ? 1e9 : 0;
  const D2 = Math.SQRT2;
  for (let y = 0; y < R; y++)
    for (let x = 0; x < R; x++) {
      const i = y * R + x;
      if (!dist[i]) continue;
      let d = dist[i];
      if (y > 0) d = Math.min(d, dist[i - R] + 1);
      if (x > 0) d = Math.min(d, dist[i - 1] + 1);
      if (y > 0 && x > 0) d = Math.min(d, dist[i - R - 1] + D2);
      if (y > 0 && x < R - 1) d = Math.min(d, dist[i - R + 1] + D2);
      dist[i] = d;
    }
  for (let y = R - 1; y >= 0; y--)
    for (let x = R - 1; x >= 0; x--) {
      const i = y * R + x;
      if (!dist[i]) continue;
      let d = dist[i];
      if (y < R - 1) d = Math.min(d, dist[i + R] + 1);
      if (x < R - 1) d = Math.min(d, dist[i + 1] + 1);
      if (y < R - 1 && x < R - 1) d = Math.min(d, dist[i + R + 1] + D2);
      if (y < R - 1 && x > 0) d = Math.min(d, dist[i + R - 1] + D2);
      dist[i] = d;
    }
  return dist;
}

/**
 * Силуэты из растра: как `silhouette-cloud.ts` на сайте — точки по
 * золотому сечению по списку непрозрачных пикселей, глубина — по полю
 * расстояний, нормаль — его градиент. Растр — квадрат `span` вокруг
 * `center`, без подгонки по габариту: так координаты рисунка (рот у
 * головы, например) известны заранее.
 */
export async function silhouettes(list: Silhouette[], flow = 0.16): Promise<Shape> {
  const s = blank();
  const counts = split(list.map((l) => l.weight ?? 1));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = RASTER;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const GOLDEN = 0.618033988749895;
  let at = 0;

  for (const [k, l] of list.entries()) {
    ctx.clearRect(0, 0, RASTER, RASTER);
    ctx.fillStyle = "#000";
    ctx.strokeStyle = "#000";
    await l.draw(ctx, RASTER);
    const data = ctx.getImageData(0, 0, RASTER, RASTER).data;
    const mask = new Uint8Array(RASTER * RASTER);
    const solid: number[] = [];
    for (let p = 0; p < mask.length; p++)
      if (data[p * 4 + 3] > 128) {
        mask[p] = 1;
        solid.push(p);
      }
    if (!solid.length) throw new Error("пустой силуэт");
    const dist = edgeDistance(mask);
    const sorted = solid.map((p) => dist[p]).sort((a, b) => a - b);
    const rim = Math.min(12, Math.max(3, sorted[sorted.length >> 1] * 0.6));
    const scale = l.span / RASTER;
    const slab = l.slab ?? 0.12;

    for (let j = 0; j < counts[k]; j++) {
      const i = at + j;
      const p = solid[Math.floor(((j * GOLDEN) % 1) * solid.length)];
      const gx = p % RASTER;
      const gy = Math.floor(p / RASTER);
      s.pos[i * 3] = l.center[0] + (gx + hash(i, 61) - RASTER / 2) * scale;
      s.pos[i * 3 + 1] = l.center[1] - (gy + hash(i, 62) - RASTER / 2) * scale;
      s.pos[i * 3 + 2] = (hash(i, 63) - 0.5) * slab;
      s.depth[i] = Math.min(1, dist[p] / rim);
      if (gx > 0 && gy > 0 && gx < RASTER - 1 && gy < RASTER - 1) {
        const dx = dist[p + 1] - dist[p - 1];
        const dy = dist[p + RASTER] - dist[p - RASTER];
        const len = Math.hypot(dx, dy);
        if (len > 1e-3) {
          s.normal[i * 2] = dx / len;
          s.normal[i * 2 + 1] = -dy / len;
        }
      }
    }
    at += counts[k];
  }
  s.flow = flow;
  // Силуэт держится жёстко: снос внутри формы втрое слабее, а движение
  // отдано фигуре целиком (float). Иначе вихрь колышет её, как флаг.
  s.calm = 0.18;
  s.float = 1;
  return s;
}

/* ───────────────────────── голова в профиль ───────────────────────── */

/**
 * Профиль головы, смотрит вправо. Точки в макете 200×260, в растре
 * сдвинуты на 30 по X, чтобы квадрат 260×260 был отцентрован.
 */
const HEAD: [number, number][] = [
  [72, 262], [69, 232], [57, 206], [41, 182], [31, 150], [29, 112], [39, 74],
  [62, 43], [98, 24], [134, 25], [160, 41], [175, 65], [181, 91], [184, 105],
  [180, 116], [183, 125], [194, 149], [197, 158], [188, 164], [183, 167],
  [187, 173], [188, 179], [183, 183], [186, 189], [181, 197], [178, 203],
  [182, 214], [176, 226], [160, 233], [139, 237], [125, 245], [123, 262],
];

/** Рот в нормированных координатах растра (0…1), голова смотрит вправо. */
export const MOUTH_UV: [number, number] = [(186 + 30) / 260, 181 / 260];
/** Ухо/висок — куда «входит» звук собеседника. */
export const EAR_UV: [number, number] = [(92 + 30) / 260, 128 / 260];

export function headDraw(mirror: boolean): Raster {
  return (ctx, R) => {
    const k = R / 260;
    const pts = HEAD.map(([x, y]) => {
      const u = (x + 30) * k;
      return [mirror ? R - u : u, y * k] as [number, number];
    });
    // Катмулл–Ром → кубические Безье: контур без изломов.
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      ctx.bezierCurveTo(
        p1[0] + (p2[0] - p0[0]) / 6,
        p1[1] + (p2[1] - p0[1]) / 6,
        p2[0] - (p3[0] - p1[0]) / 6,
        p2[1] - (p3[1] - p1[1]) / 6,
        p2[0],
        p2[1],
      );
    }
    ctx.closePath();
    ctx.fill();
  };
}

/** Мировая точка из нормированной точки растра силуэта. */
export function uvToWorld(
  uv: [number, number],
  center: [number, number],
  span: number,
  mirror = false,
): [number, number] {
  const u = mirror ? 1 - uv[0] : uv[0];
  return [center[0] + (u - 0.5) * span, center[1] - (uv[1] - 0.5) * span];
}

/** Облако реплики: скруглённый пузырь с хвостиком. */
export function bubbleDraw(flip: boolean): Raster {
  return (ctx, R) => {
    ctx.save();
    if (flip) {
      ctx.translate(R, 0);
      ctx.scale(-1, 1);
    }
    const x = R * 0.06;
    const y = R * 0.16;
    const w = R * 0.88;
    const h = R * 0.56;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, R * 0.16);
    ctx.moveTo(R * 0.22, y + h - 2);
    ctx.lineTo(R * 0.14, R * 0.9);
    ctx.lineTo(R * 0.42, y + h - 2);
    ctx.fill();
    // три строки текста — прорезями
    ctx.globalCompositeOperation = "destination-out";
    ctx.lineWidth = R * 0.05;
    ctx.lineCap = "round";
    [0.32, 0.44, 0.56].forEach((ly, n) => {
      ctx.beginPath();
      ctx.moveTo(R * 0.2, R * ly);
      ctx.lineTo(R * (n === 2 ? 0.58 : 0.8), R * ly);
      ctx.stroke();
    });
    ctx.restore();
  };
}

/* ───────────── думающие шары (демо) ───────────── */

/**
 * Два говорящих шара. Без объёма внутри: плотное ядро в центре читалось
 * не тем, чем надо (замечание с репетиции), поэтому шар — пустая
 * оболочка, а вокруг неё наклонная орбита из частиц. Говорит шар
 * поверхностью (шейдер, uOrbs). Левый синий, правый розовый: цвет шейдер
 * выбирает по знаку X цели.
 */
export function orbs(centers: [number, number][], r: number): Shape {
  const s = blank();
  const counts = split(centers.map(() => 1));
  let at = 0;
  centers.forEach((c, k) => {
    const shell = Math.floor(counts[k] * 0.74);
    // Оболочка ровной плотности, тонкая: в проекции гуще по краю, светлее
    // в середине — читается как сфера, а не как пятно.
    fillSphere(s, at, shell, [c[0], c[1], 0], r, 0.05);
    for (let j = 0; j < shell; j++) s.depth[at + j] = 0.35;
    // Орбита: кольцо 1,32 r, наклонено к зрителю и чуть повёрнуто.
    const tilt = 1.15;
    const yaw = k === 0 ? 0.35 : -0.35;
    for (let j = shell; j < counts[k]; j++) {
      const i = at + j;
      const t = hash(i, 74) * Math.PI * 2;
      const rr = r * (1.32 + gauss(i, 75) * 0.025);
      let x = Math.cos(t) * rr;
      let y = Math.sin(t) * rr * Math.cos(tilt);
      const z = Math.sin(t) * rr * Math.sin(tilt);
      [x, y] = [x * Math.cos(yaw) - y * Math.sin(yaw), x * Math.sin(yaw) + y * Math.cos(yaw)];
      s.pos[i * 3] = c[0] + x;
      s.pos[i * 3 + 1] = c[1] + y;
      s.pos[i * 3 + 2] = z + gauss(i, 76) * 0.02;
      s.depth[i] = 0.5;
    }
    at += counts[k];
  });
  s.flow = 0.1;
  // контур и орбита держатся: дрожь внутри формы приглушена
  s.calm = 0.35;
  s.orb = 1;
  return s;
}

/* ───────────── кофейня (аналогия 1.0 → 2.0) ───────────── */

export function cupDraw(): Raster {
  return (ctx, R) => {
    const k = R / 360;
    ctx.save();
    ctx.scale(k, k);
    // чашка
    ctx.beginPath();
    ctx.moveTo(78, 150);
    ctx.lineTo(262, 150);
    ctx.bezierCurveTo(262, 230, 240, 292, 170, 292);
    ctx.bezierCurveTo(100, 292, 78, 230, 78, 150);
    ctx.fill();
    // ручка
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.arc(268, 200, 32, -Math.PI / 2.2, Math.PI / 2.2);
    ctx.stroke();
    // блюдце
    ctx.beginPath();
    ctx.ellipse(170, 306, 140, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    // пар
    ctx.lineWidth = 13;
    ctx.lineCap = "round";
    for (const x of [130, 172, 214]) {
      ctx.beginPath();
      ctx.moveTo(x, 128);
      ctx.bezierCurveTo(x - 22, 100, x + 22, 78, x, 50);
      ctx.bezierCurveTo(x - 14, 34, x + 6, 20, x, 10);
      ctx.stroke();
    }
    ctx.restore();
  };
}

export function beanDraw(angle = -0.45): Raster {
  return (ctx, R) => {
    ctx.save();
    ctx.translate(R / 2, R / 2);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 0.29, R * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    // бороздка — S-кривая вдоль зерна
    ctx.globalCompositeOperation = "destination-out";
    ctx.lineWidth = R * 0.045;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, -R * 0.36);
    ctx.bezierCurveTo(-R * 0.13, -R * 0.12, R * 0.13, R * 0.12, 0, R * 0.36);
    ctx.stroke();
    ctx.restore();
  };
}

/* ───────────── профессии ───────────── */

export function professionDraw(kind: "lang" | "ml" | "data" | "research"): Raster {
  return (ctx, R) => {
    const k = R / 360;
    ctx.save();
    ctx.scale(k, k);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (kind === "lang") {
      // лингвисты: буквы и речевой хвостик
      ctx.font = "bold 210px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Аа", 180, 175);
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.moveTo(70, 300);
      ctx.lineTo(290, 300);
      ctx.stroke();
    } else if (kind === "ml") {
      // ML-инженеры: нейросеть, три слоя узлов и связи между ними
      const layers = [[70, [90, 180, 270]], [180, [60, 140, 220, 300]], [290, [120, 240]]] as const;
      ctx.lineWidth = 7;
      for (let l = 0; l < layers.length - 1; l++)
        for (const y1 of layers[l][1])
          for (const y2 of layers[l + 1][1]) {
            ctx.beginPath();
            ctx.moveTo(layers[l][0], y1);
            ctx.lineTo(layers[l + 1][0], y2);
            ctx.stroke();
          }
      for (const [x, ys] of layers)
        for (const y of ys) {
          ctx.beginPath();
          ctx.arc(x, y, 27, 0, Math.PI * 2);
          ctx.fill();
        }
    } else if (kind === "data") {
      // data-аналитики: столбцы и линия тренда
      const bars = [[50, 210], [120, 150], [190, 175], [260, 90]];
      for (const [x, top] of bars) ctx.fillRect(x, top, 50, 300 - top);
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.moveTo(40, 150);
      ctx.lineTo(115, 95);
      ctx.lineTo(195, 120);
      ctx.lineTo(320, 30);
      ctx.stroke();
      ctx.fillRect(30, 310, 300, 16);
    } else {
      // исследователи: лупа
      ctx.lineWidth = 34;
      ctx.beginPath();
      ctx.arc(150, 150, 88, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 46;
      ctx.beginPath();
      ctx.moveTo(220, 220);
      ctx.lineTo(300, 300);
      ctx.stroke();
    }
    ctx.restore();
  };
}

/** Телефон, а в нём город: «весь город в одном окне». */
export function cityPhoneDraw(): Raster {
  return (ctx, R) => {
    const k = R / 360;
    ctx.save();
    ctx.scale(k, k);
    // корпус — обводкой
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.roundRect(88, 14, 184, 332, 30);
    ctx.stroke();
    ctx.fillRect(150, 30, 60, 8);
    // город внутри экрана: дома разной высоты с окнами-прорезями
    const houses = [[104, 210, 34], [140, 160, 30], [172, 120, 36], [210, 180, 26], [238, 140, 22]];
    for (const [x, top, w] of houses) ctx.fillRect(x, top, w, 318 - top);
    // солнце и две реплики чата в небе
    ctx.beginPath();
    ctx.arc(232, 78, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(106, 56, 86, 24, 12);
    ctx.roundRect(134, 90, 70, 20, 10);
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    for (const [x, top, w] of houses)
      for (let y = top + 14; y < 300; y += 26)
        for (let xx = x + 7; xx + 7 < x + w; xx += 13) ctx.fillRect(xx, y, 6, 10);
    ctx.restore();
  };
}

/** Кривая роста: лента по экспоненте, под ней столбцы — спрос на навыки ИИ. */
export function growth(x0: number, x1: number, yBase: number, height: number): Shape {
  const s = blank();
  const curve = (t: number) => yBase + height * (Math.exp(2.6 * t) - 1) / (Math.exp(2.6) - 1);
  const bars = 16;
  for (let i = 0; i < N; i++) {
    const kind = hash(i, 91);
    if (kind < 0.42) {
      // лента кривой
      const t = hash(i, 92);
      s.pos[i * 3] = x0 + (x1 - x0) * t;
      s.pos[i * 3 + 1] = curve(t) + gauss(i, 93) * 0.045;
      s.pos[i * 3 + 2] = gauss(i, 94) * 0.06;
      s.depth[i] = 0.3;
    } else if (kind < 0.92) {
      // столбцы под кривой, гуще к верху
      const b = Math.floor(hash(i, 95) * bars);
      const t = (b + 0.5) / bars;
      const top = curve(t) - 0.12;
      const w = ((x1 - x0) / bars) * 0.46;
      s.pos[i * 3] = x0 + (x1 - x0) * t + (hash(i, 96) - 0.5) * w;
      s.pos[i * 3 + 1] = yBase + (top - yBase) * (1 - Math.pow(hash(i, 97), 2.2));
      s.pos[i * 3 + 2] = gauss(i, 98) * 0.05;
      s.depth[i] = 0.8;
    } else {
      // искры, срывающиеся с конца кривой вверх-вправо
      const t = 0.75 + 0.25 * hash(i, 99);
      s.pos[i * 3] = x0 + (x1 - x0) * t + gauss(i, 100) * 0.3;
      s.pos[i * 3 + 1] = curve(t) + Math.abs(gauss(i, 101)) * 0.5;
      s.pos[i * 3 + 2] = gauss(i, 102) * 0.3;
      s.depth[i] = 0.2;
    }
  }
  s.flow = 0.22;
  return s;
}

/* ───────────── QR-код на airun.kg ───────────── */

/**
 * QR из частиц. Каждый тёмный модуль заполняется частицами равномерно,
 * с полем внутри клетки: модули не слипаются, и телефон читает код
 * с экрана. Формы почти неподвижны (`calm`), без искр по краям.
 */
export function qr(modules: boolean[][], center: [number, number], span: number): Shape {
  const s = blank();
  const n = modules.length;
  const cells: [number, number][] = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (modules[r][c]) cells.push([r, c]);
  const m = span / n;
  const inset = 0.05;
  for (let i = 0; i < N; i++) {
    const [r, c] = cells[i % cells.length];
    const u = inset + (1 - 2 * inset) * hash(i, 81);
    const v = inset + (1 - 2 * inset) * hash(i, 82);
    s.pos[i * 3] = center[0] - span / 2 + (c + u) * m;
    s.pos[i * 3 + 1] = center[1] + span / 2 - (r + v) * m;
    s.pos[i * 3 + 2] = (hash(i, 83) - 0.5) * 0.02;
    s.depth[i] = 1;
  }
  s.flow = 0.02;
  s.calm = 0.12;
  // модули должны быть сплошными: телефону нужен контраст, а не пыль
  s.alpha = 2.4;
  s.size = 1.9;
  // частицы плавают внутри своей клетки: код живой, но модули на месте
  s.swirl = 0.02;
  s.spinCenter = [center[0], center[1], 0];
  return s;
}

/* ───────────── текст из частиц (вводные слайды) ───────────── */

/** Шрифт для силуэтов букв: плотное начертание, чтобы частицам было где лечь. */
export const GLYPH_FONT = "'Geologica Variable', Arial, sans-serif";

/** Строка по центру растра, с поворотом в радианах. fontPx — в пикселях растра 360. */
export function textDraw(text: string, fontPx: number, angle = 0): Raster {
  return (ctx, R) => {
    const k = R / 360;
    ctx.save();
    ctx.translate(R / 2, R / 2);
    ctx.rotate(angle);
    ctx.font = `700 ${fontPx * k}px ${GLYPH_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 0, 0);
    ctx.restore();
  };
}

/**
 * Тундук: венец юрты, как на флаге Кыргызстана. Кольцо и по три
 * перекрещённые дуги в каждую сторону; дуги выгнуты к центру, как на флаге (наружу вышел бы глобус).
 */
export function tundukDraw(): Raster {
  return (ctx, R) => {
    const k = R / 360;
    ctx.save();
    ctx.scale(k, k);
    const c = 180;
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.arc(c, c, 150, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(c, c, 137, 0, Math.PI * 2);
    ctx.clip();
    ctx.lineWidth = 17;
    ctx.lineCap = "butt";
    for (const off of [-64, 0, 64]) {
      const bow = off === 0 ? 0 : -Math.sign(off) * 70;
      // горизонтальные жерди
      ctx.beginPath();
      ctx.moveTo(c - 160, c + off);
      ctx.quadraticCurveTo(c, c + off + bow, c + 160, c + off);
      ctx.stroke();
      // вертикальные жерди
      ctx.beginPath();
      ctx.moveTo(c + off, c - 160);
      ctx.quadraticCurveTo(c + off + bow, c, c + off, c + 160);
      ctx.stroke();
    }
    ctx.restore();
  };
}


/* ───────────── новая структура: цепочка, карта, столбцы ───────────── */

/** Цепочка: узлы-сферы и пыль по линии между соседними (вопрос → рассуждение → ответ). */
export function chain(centers: [number, number][], r: number): Shape {
  const s = blank();
  const LINK = Math.floor(N * 0.22);
  const per = Math.floor((N - LINK) / centers.length);
  let at = 0;
  centers.forEach((c) => {
    fillSphere(s, at, per, [c[0], c[1], 0], r, 0.1);
    at += per;
  });
  for (let i = at; i < N; i++) {
    const k = Math.floor(hash(i, 81) * (centers.length - 1));
    const a = centers[k];
    const b = centers[k + 1];
    const t = hash(i, 82);
    // между поверхностями сфер, с лёгкой дугой
    const x0 = a[0] + r * 1.15;
    const x1 = b[0] - r * 1.15;
    s.pos[i * 3] = x0 + (x1 - x0) * t;
    s.pos[i * 3 + 1] = a[1] + (b[1] - a[1]) * t + Math.sin(t * Math.PI) * 0.12 + gauss(i, 83) * 0.035;
    s.pos[i * 3 + 2] = gauss(i, 84) * 0.05;
    s.depth[i] = 0.3;
  }
  s.flow = 0.55;
  s.calm = 0.6;
  return s;
}

/** Залитый контур по точкам [долгота, широта]: вписан в растр, север сверху. */
export function outlineDraw(points: [number, number][]): Raster {
  return (ctx, R) => {
    const lat0 = points.reduce((a, p) => a + p[1], 0) / points.length;
    const kx = Math.cos((lat0 * Math.PI) / 180);
    const xs = points.map((p) => p[0] * kx);
    const ys = points.map((p) => p[1]);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    const k = (R * 0.96) / Math.max(x1 - x0, y1 - y0);
    ctx.beginPath();
    points.forEach((_, i) => {
      const x = R / 2 + (xs[i] - (x0 + x1) / 2) * k;
      const y = R / 2 - (ys[i] - (y0 + y1) / 2) * k;
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    ctx.closePath();
    ctx.fill();
  };
}

/** Прямоугольник в долях растра (столбец диаграммы). */
export function rectDraw(w: number, h: number): Raster {
  return (ctx, R) => ctx.fillRect(R * (0.5 - w / 2), R * (0.5 - h / 2), R * w, R * h);
}

/* ───────────── раздел «Почему в Кыргызстане»: искра → глобус → спираль → карта → искры ───────────── */

/** Искра: плотная точка и редкое сияние вокруг — одна идея. */
export function spark(c: [number, number]): Shape {
  const s = blank();
  const CORE = Math.floor(N * 0.7);
  fillSphere(s, 0, CORE, [c[0], c[1], 0], 0.16, 0.5);
  for (let i = CORE; i < N; i++) {
    const a = hash(i, 91) * Math.PI * 2;
    // лучи: сияние вытянуто вдоль восьми направлений
    const ray = Math.pow(Math.abs(Math.cos(a * 4)), 6);
    const r = 0.2 + Math.pow(hash(i, 92), 1.8) * (0.35 + 0.95 * ray);
    s.pos[i * 3] = c[0] + Math.cos(a) * r;
    s.pos[i * 3 + 1] = c[1] + Math.sin(a) * r;
    s.pos[i * 3 + 2] = gauss(i, 93) * 0.1;
    s.depth[i] = 0.2;
  }
  s.flow = 0.35;
  s.calm = 0.7;
  return s;
}

/** Глобус: сетка параллелей и меридианов из частиц, вращается вокруг оси. */
export function globe(c: [number, number], r: number): Shape {
  const s = blank();
  const GRID = Math.floor(N * 0.72);
  const LATS = [-60, -40, -20, 0, 20, 40, 60];
  const LONS = 12;
  for (let i = 0; i < N; i++) {
    let lat: number;
    let lon: number;
    if (i < GRID) {
      if (hash(i, 101) < 0.5) {
        lat = (LATS[Math.floor(hash(i, 102) * LATS.length)] * Math.PI) / 180 + gauss(i, 103) * 0.008;
        lon = hash(i, 104) * Math.PI * 2;
      } else {
        lon = (Math.floor(hash(i, 105) * LONS) / LONS) * Math.PI * 2 + gauss(i, 106) * 0.008;
        lat = (hash(i, 107) - 0.5) * Math.PI * 0.94;
      }
    } else {
      // редкая засветка поверхности
      lat = Math.asin(hash(i, 108) * 2 - 1);
      lon = hash(i, 109) * Math.PI * 2;
    }
    s.pos[i * 3] = c[0] + Math.cos(lat) * Math.cos(lon) * r;
    s.pos[i * 3 + 1] = c[1] + Math.sin(lat) * r;
    s.pos[i * 3 + 2] = Math.cos(lat) * Math.sin(lon) * r;
    s.depth[i] = i < GRID ? 0.9 : 0.4;
  }
  s.flow = 0.12;
  s.calm = 0.25;
  s.spin = 1;
  s.spinCenter = [c[0], c[1], 0];
  return s;
}

/** Спираль: три рукава, плотное ядро; медленно вращается в плоскости экрана. */
export function galaxy(c: [number, number], r: number): Shape {
  const s = blank();
  for (let i = 0; i < N; i++) {
    const core = hash(i, 111) < 0.16;
    const t = core ? Math.pow(hash(i, 112), 2) * 0.2 : Math.pow(hash(i, 112), 0.75);
    const arm = Math.floor(hash(i, 113) * 3);
    const a = (arm / 3) * Math.PI * 2 + t * 4.4 + gauss(i, 114) * (core ? 2 : 0.1 + 0.22 * t);
    const rr = t * r + gauss(i, 115) * 0.035;
    s.pos[i * 3] = c[0] + Math.cos(a) * rr;
    s.pos[i * 3 + 1] = c[1] + Math.sin(a) * rr;
    s.pos[i * 3 + 2] = gauss(i, 116) * 0.08;
    s.depth[i] = 0.5;
  }
  s.flow = 0.3;
  s.calm = 0.5;
  s.roll = 0.07;
  s.spinCenter = [c[0], c[1], 0];
  return s;
}

/** Где на карте (outlineDraw с теми же center и span) стоит точка [долгота, широта]. */
export function outlinePoint(
  points: [number, number][],
  lon: number,
  lat: number,
  center: [number, number],
  span: number,
): [number, number] {
  const lat0 = points.reduce((a, p) => a + p[1], 0) / points.length;
  const kx = Math.cos((lat0 * Math.PI) / 180);
  const xs = points.map((p) => p[0] * kx);
  const ys = points.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const k = (0.96 * span) / Math.max(x1 - x0, y1 - y0);
  return [center[0] + (lon * kx - (x0 + x1) / 2) * k, center[1] + (lat - (y0 + y1) / 2) * k];
}

/** Поверх готовой формы — плотный огонёк: первые count частиц уходят в точку. */
export function withBeacon(shape: Shape, at: [number, number], count: number, r: number): Shape {
  fillSphere(shape, 0, count, [at[0], at[1], 0.05], r, 0.6);
  for (let i = 0; i < count; i++) shape.depth[i] = 1;
  return shape;
}

/* ───────────── история из 17 тезисов: рисунки ───────────── */

/** Рисунки истории: микрофон, переводчик, экран с субтитрами, статья, здание. */
export function storyDraw(kind: "chat" | "mic" | "translate" | "screen" | "doc" | "house"): Raster {
  return (ctx, R) => {
    const k = R / 360;
    ctx.save();
    ctx.scale(k, k);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (kind === "chat") {
      // языковая модель: реплика с галочкой — ответ верный
      ctx.beginPath();
      ctx.roundRect(24, 34, 312, 222, 46);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(84, 246);
      ctx.lineTo(150, 246);
      ctx.lineTo(74, 330);
      ctx.closePath();
      ctx.fill();
      ctx.globalCompositeOperation = "destination-out";
      ctx.lineWidth = 34;
      ctx.beginPath();
      ctx.moveTo(104, 148);
      ctx.lineTo(158, 200);
      ctx.lineTo(258, 94);
      ctx.stroke();
      ctx.globalCompositeOperation = "source-over";
    } else if (kind === "mic") {
      // распознавание речи: микрофон и дуги звука по бокам
      ctx.beginPath();
      ctx.roundRect(132, 28, 96, 178, 48);
      ctx.fill();
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.arc(180, 158, 84, 0, Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(180, 244);
      ctx.lineTo(180, 306);
      ctx.moveTo(118, 314);
      ctx.lineTo(242, 314);
      ctx.stroke();
      ctx.lineWidth = 12;
      for (const [r, a] of [[128, 0.42], [164, 0.36]] as const) {
        ctx.beginPath();
        ctx.arc(180, 118, r, -a, a);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(180, 118, r, Math.PI - a, Math.PI + a);
        ctx.stroke();
      }
    } else if (kind === "translate") {
      // переводчик: две реплики с буквами двух языков и стрелки между ними
      const bubble = (x: number, y: number, tailX: number, ch: string) => {
        ctx.beginPath();
        ctx.roundRect(x, y, 176, 138, 30);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(tailX - 22, y + 130);
        ctx.lineTo(tailX + 22, y + 130);
        ctx.lineTo(tailX, y + 172);
        ctx.closePath();
        ctx.fill();
        ctx.globalCompositeOperation = "destination-out";
        ctx.font = `700 104px ${GLYPH_FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(ch, x + 88, y + 74);
        ctx.globalCompositeOperation = "source-over";
      };
      bubble(10, 22, 58, "Я");
      bubble(174, 168, 302, "Ө");
      ctx.lineWidth = 13;
      const arrow = (x0: number, y0: number, x1: number, y1: number, hx: number, hy: number) => {
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(x1, y0, x1, y1);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x1 - hx, y1 - hy);
        ctx.lineTo(x1, y1);
        ctx.lineTo(x1 + hx, y1 - hy);
        ctx.stroke();
      };
      arrow(216, 62, 290, 132, 22, 24);
      arrow(144, 300, 70, 226, 22, -24);
    } else if (kind === "screen") {
      // субтитры: экран, кнопка «играть» и две строки субтитров
      ctx.lineWidth = 15;
      ctx.beginPath();
      ctx.roundRect(18, 52, 324, 232, 26);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(150, 96);
      ctx.lineTo(226, 140);
      ctx.lineTo(150, 184);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(62, 214, 236, 18, 9);
      ctx.roundRect(104, 242, 152, 18, 9);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(130, 322);
      ctx.lineTo(230, 322);
      ctx.stroke();
    } else if (kind === "doc") {
      // экономическая статья: лист с загнутым углом, строки и растущий график
      ctx.lineWidth = 15;
      ctx.beginPath();
      ctx.moveTo(70, 16);
      ctx.lineTo(222, 16);
      ctx.lineTo(290, 84);
      ctx.lineTo(290, 344);
      ctx.lineTo(70, 344);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(222, 16);
      ctx.lineTo(222, 84);
      ctx.lineTo(290, 84);
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(104, 76, 84, 16, 8);
      ctx.roundRect(104, 124, 152, 16, 8);
      ctx.roundRect(104, 160, 152, 16, 8);
      ctx.roundRect(104, 196, 104, 16, 8);
      ctx.fill();
      for (const [x, top] of [[106, 286], [150, 266], [194, 250], [238, 228]]) ctx.fillRect(x, top, 26, 314 - top);
    } else {
      // Жогорку Кенеш: здание с колоннами и флагом
      ctx.beginPath();
      ctx.moveTo(34, 138);
      ctx.lineTo(180, 58);
      ctx.lineTo(326, 138);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(48, 150, 264, 20);
      for (let i = 0; i < 6; i++) ctx.fillRect(62 + i * 43, 182, 22, 104);
      ctx.fillRect(40, 296, 280, 18);
      ctx.fillRect(18, 324, 324, 20);
      ctx.fillRect(176, 8, 8, 54);
      ctx.fillRect(184, 8, 44, 26);
    }
    ctx.restore();
  };
}

/**
 * Сеть: ядро, крупные узлы и россыпь мелких, связанных пылью.
 * Крупные узлы стоят над подписями, мелкие — «всё больше компаний».
 */
export function network(core: [number, number], mains: [number, number][], minors: [number, number][]): Shape {
  const s = blank();
  const links: [[number, number], [number, number]][] = [
    ...mains.map((m) => [core, m] as [[number, number], [number, number]]),
    ...minors.map((p) => {
      const near = mains.reduce((a, b) => (Math.hypot(b[0] - p[0], b[1] - p[1]) < Math.hypot(a[0] - p[0], a[1] - p[1]) ? b : a));
      return [near, p] as [[number, number], [number, number]];
    }),
  ];
  const LINK = Math.floor(N * 0.3);
  const CORE = Math.floor(N * 0.26);
  const MAIN = Math.floor((N * 0.3) / mains.length);
  const MINOR = Math.floor((N - LINK - CORE - MAIN * mains.length) / minors.length);
  let at = 0;
  fillSphere(s, at, CORE, [core[0], core[1], 0], 0.5, 0.12);
  at += CORE;
  for (const m of mains) {
    fillSphere(s, at, MAIN, [m[0], m[1], 0], 0.3, 0.14);
    at += MAIN;
  }
  for (const p of minors) {
    fillSphere(s, at, MINOR, [p[0], p[1], 0], 0.11, 0.2);
    at += MINOR;
  }
  for (let i = at; i < N; i++) {
    const [a, b] = links[Math.floor(hash(i, 111) * links.length)];
    const t = 0.08 + 0.84 * hash(i, 112);
    s.pos[i * 3] = a[0] + (b[0] - a[0]) * t + gauss(i, 113) * 0.02;
    s.pos[i * 3 + 1] = a[1] + (b[1] - a[1]) * t + gauss(i, 114) * 0.02;
    s.pos[i * 3 + 2] = gauss(i, 115) * 0.04;
    s.depth[i] = 0.3;
  }
  s.flow = 0.3;
  s.calm = 0.6;
  return s;
}
