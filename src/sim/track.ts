import { clamp, lerp, mod, rng } from './math';

/** Ponto de controle: x, z, altura, giro extra em graus (acumula, para parafusos) e largura. */
export interface Knot {
  x: number;
  z: number;
  y?: number;
  roll?: number;
  w?: number;
}

export interface TrackSpec {
  id: string;
  knots: Knot[];
  /** Metade da largura da pista, em metros. */
  half: number;
  /** Inclinação máxima nas curvas, em graus. */
  bank: number;
  /** Voltas completas de giro somadas ao longo do circuito (parafuso). */
  rolls?: number;
  seed: number;
}

export interface Pad {
  s: number;
  x: number;
}

export interface Frame {
  px: number; py: number; pz: number;
  tx: number; ty: number; tz: number;
  rx: number; ry: number; rz: number;
  ux: number; uy: number; uz: number;
  half: number;
}

export const newFrame = (): Frame => ({
  px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 1, rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0, half: 10,
});

const STEP = 3;
export const PAD_HALF_WIDTH = 2.3;
export const PAD_LENGTH = 11;

/**
 * Um circuito fechado. Tudo na corrida usa coordenadas da pista: `s` é a distância ao longo dela e `x` o
 * deslocamento lateral, positivo para a direita.
 */
export class Track {
  readonly length: number;
  readonly count: number;
  readonly step: number;
  /** Por amostra: posição, tangente, direita, cima. */
  readonly p: Float32Array;
  readonly t: Float32Array;
  readonly r: Float32Array;
  readonly u: Float32Array;
  readonly half: Float32Array;
  /** Curvatura lateral (direita positiva) e vertical (positiva em depressões). */
  readonly kappa: Float32Array;
  readonly kv: Float32Array;
  readonly pads: Pad[] = [];
  readonly boxes: Pad[] = [];
  /** Traçado ideal: deslocamento lateral e velocidade segura, para um carro médio. */
  readonly line: Float32Array;
  readonly lineSpeed: Float32Array;

  constructor(readonly spec: TrackSpec) {
    const { knots } = spec;
    const n = knots.length;
    const turns = (spec.rolls ?? 0) * 360;
    const get = (i: number) => {
      const k = knots[mod(i, n)];
      return [k.x, k.y ?? 0, k.z, (k.roll ?? 0) + Math.floor(i / n) * turns, k.w ?? spec.half];
    };
    // B-spline cúbica: a curvatura não dá saltos, então a direção também não.
    const at = (v: number) => {
      const i = Math.floor(v);
      const f = v - i;
      const b = [(1 - f) ** 3 / 6, (3 * f ** 3 - 6 * f * f + 4) / 6, (-3 * f ** 3 + 3 * f * f + 3 * f + 1) / 6, f ** 3 / 6];
      const out = [0, 0, 0, 0, 0];
      for (let j = 0; j < 4; j++) {
        const q = get(i - 1 + j);
        for (let c = 0; c < 5; c++) out[c] += q[c] * b[j];
      }
      return out;
    };
    const fine = n * 200;
    const arc = new Float64Array(fine + 1);
    let prev = at(0);
    for (let i = 1; i <= fine; i++) {
      const q = at(i / 200);
      arc[i] = arc[i - 1] + Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2]);
      prev = q;
    }
    this.length = arc[fine];
    const N = (this.count = Math.round(this.length / STEP));
    this.step = this.length / N;
    this.p = new Float32Array(N * 3);
    this.t = new Float32Array(N * 3);
    this.r = new Float32Array(N * 3);
    this.u = new Float32Array(N * 3);
    this.half = new Float32Array(N);
    this.kappa = new Float32Array(N);
    this.kv = new Float32Array(N);
    const roll = new Float32Array(N);
    for (let i = 0, j = 0; i < N; i++) {
      const target = i * this.step;
      while (j < fine && arc[j + 1] < target) j++;
      const f = (target - arc[j]) / Math.max(1e-9, arc[j + 1] - arc[j]);
      const q = at((j + f) / 200);
      this.p.set([q[0], q[1], q[2]], i * 3);
      roll[i] = (q[3] * Math.PI) / 180;
      this.half[i] = q[4];
    }
    const tangent = (i: number) => {
      const a = mod(i - 1, N) * 3, b = mod(i + 1, N) * 3, p = this.p;
      const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], l = Math.hypot(x, y, z);
      return [x / l, y / l, z / l];
    };
    for (let i = 0; i < N; i++) this.t.set(tangent(i), i * 3);
    // Curvatura no plano, só para decidir a inclinação.
    let flat = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = mod(i - 1, N) * 3, b = mod(i + 1, N) * 3, t = this.t;
      const h1 = Math.atan2(t[a], t[a + 2]), h2 = Math.atan2(t[b], t[b + 2]);
      flat[i] = -(mod(h2 - h1 + Math.PI, Math.PI * 2) - Math.PI) / (2 * this.step);
    }
    flat = blurLoop(flat, Math.round(36 / this.step), 3);
    const max = (spec.bank * Math.PI) / 180;
    for (let i = 0; i < N; i++) {
      const [tx, ty, tz] = this.t.subarray(i * 3, i * 3 + 3);
      // Direita na horizontal = T × Y.
      let rx = -tz, rz = tx;
      const l = Math.hypot(rx, rz);
      rx /= l; rz /= l;
      const ux = -rz * ty, uy = rz * tx - rx * tz, uz = rx * ty;
      const a = max * Math.tanh(flat[i] * 150) + roll[i], c = Math.cos(a), s = Math.sin(a);
      this.r.set([rx * c - ux * s, -uy * s, rz * c - uz * s], i * 3);
      this.u.set([ux * c + rx * s, uy * c, uz * c + rz * s], i * 3);
    }
    let kl = new Float32Array(N), kv = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = mod(i - 1, N) * 3, b = mod(i + 1, N) * 3, o = i * 3;
      for (let c = 0; c < 3; c++) {
        const d = (this.t[b + c] - this.t[a + c]) / (2 * this.step);
        kl[i] += d * this.r[o + c];
        kv[i] += d * this.u[o + c];
      }
    }
    kl = blurLoop(kl, 2, 2);
    kv = blurLoop(kv, 3, 2);
    this.kappa.set(kl);
    this.kv.set(kv);
    [this.line, this.lineSpeed] = this.racingLine();
    this.place();
  }

  private racingLine(): [Float32Array, Float32Array] {
    const N = this.count, skip = 4, M = Math.floor(N / skip);
    const off = new Float32Array(M);
    const pos = (j: number, c: number) => {
      const i = mod(j, M) * skip * 3 + c;
      return this.p[i] + this.r[i] * off[mod(j, M)];
    };
    for (let pass = 0; pass < 260; pass++) {
      for (let j = 0; j < M; j++) {
        const i = j * skip * 3;
        let d = 0;
        for (let c = 0; c < 3; c++) {
          // Curvatura mínima: puxa para o ponto que alisa a segunda diferença.
          const want = (4 * (pos(j - 1, c) + pos(j + 1, c)) - pos(j - 2, c) - pos(j + 2, c)) / 6;
          d += (want - pos(j, c)) * this.r[i + c];
        }
        const lim = this.half[j * skip] - 3.6;
        off[j] = clamp(off[j] + d * 0.9, -lim, lim);
      }
    }
    const raw = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const v = (i / skip) % M, j = Math.floor(v);
      raw[i] = lerp(off[j], off[(j + 1) % M], v - j);
    }
    const line = blurLoop(raw, 4, 2);
    const speed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const g = 7, a = mod(i - g, N) * 3, b = i * 3, c = mod(i + g, N) * 3;
      const q = [a, b, c].map((o) => [0, 1, 2].map((k) => this.p[o + k] + this.r[o + k] * line[o / 3]));
      const ab = Math.hypot(...q[0].map((v, k) => v - q[1][k])), bc = Math.hypot(...q[1].map((v, k) => v - q[2][k]));
      const ac = Math.hypot(...q[0].map((v, k) => v - q[2][k]));
      const h = (ab + bc + ac) / 2, area = Math.sqrt(Math.max(0, h * (h - ab) * (h - bc) * (h - ac)));
      const k = Math.max(0, (4 * area) / (ab * bc * ac));
      // A virada máxima cai com a velocidade (ver car.ts), então v ≈ giro / curvatura.
      speed[i] = Math.min(160, 0.93 / Math.max(k, 1e-4));
    }
    for (let pass = 0; pass < 2; pass++)
      for (let i = N - 1; i >= 0; i--) {
        const next = speed[(i + 1) % N];
        speed[i] = Math.min(speed[i], Math.sqrt(next * next + 2 * 46 * this.step));
      }
    return [line, speed];
  }

  /** Turbinas no chão e caixas de item, sempre em trechos onde dá para mirar nelas. */
  private place(): void {
    const rand = rng(this.spec.seed);
    const calm = (s: number) => {
      let worst = 0;
      for (let d = -30; d <= 60; d += 6) worst = Math.max(worst, Math.abs(this.kappaAt(s + d)));
      return worst;
    };
    const best = (from: number, to: number) => {
      let pick = from, low = Infinity;
      for (let s = from; s < to; s += 12) {
        const v = calm(s) + rand() * 0.0004;
        if (v < low) { low = v; pick = s; }
      }
      return pick;
    };
    const rows = Math.round(this.length / 720);
    for (let i = 0; i < rows; i++) {
      const s = best(((i + 0.35) * this.length) / rows, ((i + 0.72) * this.length) / rows);
      const half = this.halfAt(s);
      for (const u of [-0.66, -0.22, 0.22, 0.66]) this.boxes.push({ s, x: u * half });
    }
    const pads = Math.round(this.length / 430);
    for (let i = 0; i < pads; i++) {
      const from = 90 + (i * (this.length - 120)) / pads;
      let s = best(from, from + 250);
      if (this.boxes.some((b) => Math.abs(b.s - s) < 34)) s += 60;
      const half = this.halfAt(s) - 4;
      this.pads.push({ s: mod(s, this.length), x: [-0.75, 0.1, 0.75, -0.1][(i + this.spec.seed) % 4] * half });
    }
    this.pads.sort((a, b) => a.s - b.s);
  }

  private sample(a: Float32Array, s: number): number {
    const v = mod(s, this.length) / this.step, i = Math.floor(v) % this.count;
    return lerp(a[i], a[(i + 1) % this.count], v - Math.floor(v));
  }
  kappaAt(s: number): number { return this.sample(this.kappa, s); }
  kvAt(s: number): number { return this.sample(this.kv, s); }
  halfAt(s: number): number { return this.sample(this.half, s); }
  lineAt(s: number): number { return this.sample(this.line, s); }
  lineSpeedAt(s: number): number { return this.sample(this.lineSpeed, s); }

  frame(s: number, out: Frame): Frame {
    const v = mod(s, this.length) / this.step, i = Math.floor(v) % this.count, j = (i + 1) % this.count, f = v - Math.floor(v);
    const a = i * 3, b = j * 3, { p, t, r, u } = this;
    // Hermite na posição: entre amostras a pista continua curva, sem quinas visíveis.
    const f2 = f * f, f3 = f2 * f, h0 = 2 * f3 - 3 * f2 + 1, h1 = f3 - 2 * f2 + f, h2 = -2 * f3 + 3 * f2, h3 = f3 - f2, L = this.step;
    out.px = p[a] * h0 + t[a] * h1 * L + p[b] * h2 + t[b] * h3 * L;
    out.py = p[a + 1] * h0 + t[a + 1] * h1 * L + p[b + 1] * h2 + t[b + 1] * h3 * L;
    out.pz = p[a + 2] * h0 + t[a + 2] * h1 * L + p[b + 2] * h2 + t[b + 2] * h3 * L;
    out.tx = lerp(t[a], t[b], f); out.ty = lerp(t[a + 1], t[b + 1], f); out.tz = lerp(t[a + 2], t[b + 2], f);
    out.rx = lerp(r[a], r[b], f); out.ry = lerp(r[a + 1], r[b + 1], f); out.rz = lerp(r[a + 2], r[b + 2], f);
    out.ux = lerp(u[a], u[b], f); out.uy = lerp(u[a + 1], u[b + 1], f); out.uz = lerp(u[a + 2], u[b + 2], f);
    out.half = lerp(this.half[i], this.half[j], f);
    return out;
  }
}

function blurLoop(src: Float32Array, radius: number, passes: number): Float32Array<ArrayBuffer> {
  const n = src.length;
  let a = Float32Array.from(src);
  for (let p = 0; p < passes; p++) {
    const b = new Float32Array(n);
    let sum = 0;
    for (let d = -radius; d <= radius; d++) sum += a[mod(d, n)];
    for (let i = 0; i < n; i++) {
      b[i] = sum / (radius * 2 + 1);
      sum += a[(i + radius + 1) % n] - a[mod(i - radius, n)];
    }
    a = b;
  }
  return a;
}
