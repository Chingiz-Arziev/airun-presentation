/**
 * Звук демо. Играет через Web Audio, а не `<audio>`: громкость
 * звучащего каждый кадр уходит в рой — у говорящей головы разлетаются
 * частицы у рта, а поток между головами раскачивается в такт речи.
 */

export type Side = "left" | "right";

export class Voice {
  ctx: AudioContext | null = null;
  analyser: AnalyserNode | null = null;
  private data = new Float32Array(1024);
  private source: AudioBufferSourceNode | null = null;
  level = 0;
  /**
   * Запись видео: звук не играет, реплика длится столько же по часам
   * записи, а громкость для роя считается прямо из её отсчётов.
   */
  virtual: { now: () => number; after: (s: number, fn: () => void) => void } | null = null;
  private vbuf: AudioBuffer | null = null;
  private vstart = 0;

  ensure() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  async decode(bytes: ArrayBuffer): Promise<AudioBuffer> {
    return this.ensure().decodeAudioData(bytes);
  }

  /**
   * gain > 1 — громче: усиление через компрессор-лимитер, чтобы пики
   * не хрипели в колонках зала (приветствие на обложке).
   */
  play(buffer: AudioBuffer, gain = 1): Promise<void> {
    this.stop();
    if (this.virtual) {
      const v = this.virtual;
      this.vbuf = buffer;
      this.vstart = v.now();
      return new Promise((resolve) =>
        v.after(buffer.duration, () => {
          if (this.vbuf === buffer) this.vbuf = null;
          resolve();
        }),
      );
    }
    const ctx = this.ensure();
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    if (gain > 1) {
      const g = ctx.createGain();
      g.gain.value = gain;
      const lim = ctx.createDynamicsCompressor();
      lim.threshold.value = -6;
      lim.knee.value = 4;
      lim.ratio.value = 12;
      lim.attack.value = 0.003;
      lim.release.value = 0.15;
      src.connect(g).connect(lim).connect(this.analyser!);
    } else src.connect(this.analyser!);
    this.source = src;
    return new Promise((resolve) => {
      src.onended = () => {
        if (this.source === src) this.source = null;
        resolve();
      };
      src.start();
    });
  }

  stop() {
    this.vbuf = null;
    if (this.source) {
      this.source.onended = null;
      try {
        this.source.stop();
      } catch {
        /* уже остановлен */
      }
      this.source = null;
    }
  }

  get playing() {
    return this.source !== null;
  }

  /** Сглаженная громкость 0…1 на этот кадр. */
  sample(): number {
    let target = 0;
    if (this.virtual && this.vbuf) {
      const d = this.vbuf.getChannelData(0);
      const at = Math.floor((this.virtual.now() - this.vstart) * this.vbuf.sampleRate);
      let sum = 0;
      let n = 0;
      for (let i = Math.max(0, at); i < Math.min(d.length, at + 1024); i++, n++) sum += d[i] * d[i];
      target = n ? Math.min(1, Math.sqrt(sum / n) * 5.5) : 0;
    } else if (this.analyser && this.source) {
      this.analyser.getFloatTimeDomainData(this.data);
      let sum = 0;
      for (let i = 0; i < this.data.length; i++) sum += this.data[i] * this.data[i];
      const rms = Math.sqrt(sum / this.data.length);
      target = Math.min(1, rms * 5.5);
    }
    // Быстрая атака, медленный спад — как у VU-метра.
    this.level += (target - this.level) * (target > this.level ? 0.5 : 0.12);
    return this.level;
  }
}

/**
 * Живой синтез на сцене: текст из зала → Airun TTS → голова говорит.
 * Ключ не вшивается в файл презентации: его вводят один раз на ноутбуке
 * спикера, он остаётся в localStorage этого браузера.
 */
const KEY = "airun.tts.key";

export function ttsKey(ask = false): string | null {
  let key = localStorage.getItem(KEY);
  if ((!key || ask) && typeof window !== "undefined") {
    const entered = window.prompt("Ключ Airun TTS (sk-airun-…). Хранится только в этом браузере.", key ?? "");
    if (entered) {
      key = entered.trim();
      localStorage.setItem(KEY, key);
    }
  }
  return key;
}

export async function synthesize(text: string, voice: string, speed?: number, style?: string): Promise<ArrayBuffer> {
  const key = ttsKey();
  if (!key) throw new Error("Нет ключа");
  const res = await fetch("https://api.airun.kg/v1/airun-tts/speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ input: text, voice, language: "ky", response_format: "mp3", ...(speed ? { speed } : {}), ...(style ? { style } : {}) }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`TTS ${res.status}`);
  return res.arrayBuffer();
}
