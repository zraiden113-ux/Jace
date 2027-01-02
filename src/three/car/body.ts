import type { BufferGeometry } from 'three';
import { box, curve, polygon, smax, Soup, type Field } from './soup';
import type { Shape } from './shapes';

export type Mat = 'paint' | 'trim' | 'glass' | 'lamp' | 'white' | 'red' | 'amber' | 'lens' | 'redLens' | 'mesh' | 'dark' | 'chrome';

/** Medidas que as peças presas à carroceria precisam conhecer. */
export interface BodyInfo {
  shape: Shape;
  /** Altura do topo da carroceria no centro, e da lateral da cabine. */
  top(f: number): number;
  /** Altura da lataria pronta (chapa, vidro e luzes) num ponto visto de cima. Toda peça solta se apoia nela. */
  height(x: number, f: number): number;
  beltX(f: number): number;
  beltY(f: number): number;
  railX(f: number): number;
  railY(f: number): number;
  sillX(f: number): number;
  sillY(f: number): number;
  cabin(f: number): number;
  /** Altura da placa traseira. */
  plate: number;
  /** Contorno da base, da frente para trás, no lado direito. */
  /** Onde encaixa cada foguete lateral, no lado direito: o da frente e o de trás. */
  pods: { x: number; y: number; f: number; r: number; l: number }[];
  outline: [number, number][];
  /** Onde a traseira e o bico terminam na altura y e no lado x. */
  tailF(x: number, y: number): number;
  noseF(x: number, y: number): number;
  bulbs: { x: number; y: number; f: number; r: number; rear: boolean }[];
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const sstep = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// Pontos da seção, do fundo ao teto: A fundo, B soleira, C parte mais larga, D cintura, G base do vidro, E calha, F centro.
const SEGMENTS = [3, 6, 6, 3, 9, 10];
const CORNER = 4;

export function buildBody(s: Shape, detail: number): { parts: Map<Mat, BufferGeometry>; info: BodyInfo } {
  const { L, W } = s;
  const plan = curve([-L, s.tailW], [-L * 0.5, 1], [L * 0.35, 1], [L, s.noseW]);
  const sill = curve(...s.sill), belt = curve(...s.belt), deck = curve(...s.deck);
  const [fc, fh, rh, rd] = s.cabin;
  const rawCabin = (f: number) => (f > fh ? clamp01((fc - f) / (fc - fh)) : f < rh ? clamp01((f - rd) / (rh - rd)) : 1);
  const cabin = (f: number) => {
    let sum = 0;
    for (let i = -4; i <= 4; i++) sum += rawCabin(f + (i / 4) * s.soft);
    return sum / 9;
  };
  // Foguetes laterais: o de trás é maior e recuado, com a boca perto da traseira.
  const size = s.ring / 0.36, seats = [{ f: s.axles[0] - 0.05, r: 0.18 * size, l: 0.92 * size }, { f: s.axles[1] - 0.12, r: 0.215 * size, l: 1.12 * size }], podY = s.ring * 0.98;
  const yRef = (sill(L) + deck(L)) / 2, yRefR = (sill(-L) + deck(-L)) / 2;
  /** Curva o bico e a traseira em planta e inclina as pontas. */
  const shape = (x: number, y: number, f: number): number => {
    const q = (Math.abs(x) / W) ** 2.2, a = sstep(L - 0.9, L, f), b = sstep(-L + 0.8, -L, f);
    return f - a * (s.nose.sweep * q + (s.nose.rake * (y - yRef)) / 0.35) + b * (s.tail.sweep * q - (s.tail.rake * (y - yRefR)) / 0.35);
  };
  // Onde cada eixo cai antes dessa curva, para o para-lama ficar em cima do anel.
  const centers = seats.map(({ f: a }) => { let f = a; for (let i = 0; i < 12; i++) f += a - shape(W * 0.97, podY, f); return f; });
  const near = (f: number, w: number) => Math.max(...centers.map((a) => Math.exp(-(((f - a) / w) ** 2))));
  const arch = (f: number) => centers.reduce((m, a, i) => Math.max(m, s.haunch * (i ? 1.5 : 1) * Math.exp(-(((f - a) / 0.54) ** 2))), 0);
  const roofMid = (fh + rh) / 2, roofLen = Math.max(0.3, fh - rh);

  const section = (f: number): [number, number][] => {
    const w = W * plan(f), yb = sill(f), up = arch(f), fl = s.flare * near(f, 0.5), ysh = belt(f) + up;
    const c = cabin(f), g = clamp01(c * 3.5), y0 = Math.max(deck(f), deck(f) + up * 0.25);
    const roof = s.H - 0.05 * ((f - roofMid) / roofLen) ** 2 * (roofLen > 0.5 ? 1 : 0);
    const xD = w * s.shoulderIn + fl * 0.55;
    const taper = mix(1, s.cabinTaper, sstep(fh, rd, f)) * mix(1, 0.95, sstep(rh, fc, f));
    const xr = W * s.roofW * taper;
    const hoodE = Math.max(y0 - s.crown * 0.6, mix(ysh, y0, 0.7) + up * 0.1);
    return [
      [0, yb], [w * s.sillIn, yb], [w + fl, yb + (ysh - yb) * s.widest], [xD, ysh],
      [mix(w * 0.9 + fl * 0.3, xD - s.ledge, g), mix(mix(ysh, hoodE, 0.55), ysh + 0.022, g)],
      [mix(w * 0.8, xr, Math.min(1, c * 1.05)), mix(hoodE, roof - s.crown, c)],
      [0, mix(y0, roof, c)],
    ];
  };
  const radii = [0, 0.05, s.edge * 1.6, s.edge, 0.03, s.edge * 0.9, 0];

  /** A seção inteira como lista de pontos com o parâmetro v. */
  const ring = (f: number): [number, number, number][] => {
    const P = section(f), out: [number, number, number][] = [];
    const len = (i: number) => Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) || 1e-6;
    const cut = radii.map((r, i) => (i === 0 || i === 6 ? 0 : Math.min(r, 0.42 * len(i - 1), 0.42 * len(i))));
    for (let i = 0; i < 6; i++) {
      const l = len(i), ux = (P[i + 1][0] - P[i][0]) / l, uy = (P[i + 1][1] - P[i][1]) / l;
      const a = cut[i] / l, b = 1 - cut[i + 1] / l, n = Math.max(2, Math.round(SEGMENTS[i] * detail));
      const bow = i === 4 ? s.bow * cabin(f) : i === 2 || i === 1 ? s.bow * 0.5 : 0;
      const v0 = i === 0 ? 0 : i + 0.12, v1 = i === 5 ? 6 : i + 0.88;
      for (let k = 0; k <= n; k++) {
        const t = mix(a, b, k / n), q = k / n;
        let x = P[i][0] + ux * l * t, y = P[i][1] + uy * l * t;
        if (i === 5) y = P[6][1] + (P[5][1] - P[6][1]) * (x / P[5][0]) ** 2;
        else { const o = bow * 4 * q * (1 - q); x += uy * o; y -= ux * o; }
        out.push([x, y, mix(v0, v1, q)]);
      }
      if (i < 5) {
        const last = out[out.length - 1], j = i + 1, l2 = len(j), m = Math.max(2, Math.round(CORNER * detail));
        let ex = P[j][0] + ((P[j + 1][0] - P[j][0]) / l2) * cut[j], ey = P[j][1] + ((P[j + 1][1] - P[j][1]) / l2) * cut[j];
        if (j === 5) ey = P[6][1] + (P[5][1] - P[6][1]) * (ex / P[5][0]) ** 2;
        for (let k = 1; k < m; k++) {
          const t = k / m, u = 1 - t;
          out.push([u * u * last[0] + 2 * u * t * P[j][0] + t * t * ex, u * u * last[1] + 2 * u * t * P[j][1] + t * t * ey, j - 0.12 + 0.24 * t]);
        }
      }
    }
    return out;
  };


  // Grade: tampa da frente, arredondamento, corpo, arredondamento e tampa de trás.
  interface Row { pts: [number, number, number][]; f: number[]; cap: number }
  const rows: Row[] = [];
  const end = (dir: 1 | -1) => {
    const e = dir > 0 ? s.nose : s.tail, f0 = dir * (L - e.round), pts = ring(f0), h = (pts[pts.length - 1][1] - pts[0][1]) / 2, yc = pts[0][1] + h;
    const w = W * plan(f0), inset = Math.min(e.round, h * 0.62);
    const list: Row[] = [];
    const nFillet = Math.max(3, Math.round(7 * detail)), nFace = Math.max(3, Math.round(9 * detail));
    const ringAt = (kx: number, ky: number) => pts.map(([x, y, v]) => [x * kx, yc + (y - yc) * ky, v] as [number, number, number]);
    for (let i = 1; i <= nFillet; i++) {
      const a = ((i / nFillet) * Math.PI) / 2, k = inset * (1 - Math.cos(a));
      const p = ringAt(1 - k / w, 1 - k / h), f = f0 + dir * e.round * Math.sin(a);
      list.push({ pts: p, f: p.map(([x, y]) => shape(x, y, f)), cap: dir * (i / nFillet) });
    }
    for (let i = 1; i <= nFace; i++) {
      const q = 1 - i / nFace, p = ringAt((1 - inset / w) * q, (1 - inset / h) * q);
      list.push({ pts: p, f: p.map(([x, y]) => shape(x, y, dir * (L + e.dome * (1 - q * q)))), cap: dir * (1 + i / nFace) });
    }
    return list;
  };
  rows.push(...end(1).reverse());
  const nBody = Math.round(132 * detail);
  for (let i = 0; i <= nBody; i++) {
    const f = mix(L - s.nose.round, -L + s.tail.round, i / nBody), pts = ring(f);
    rows.push({ pts, f: pts.map(([x, y]) => shape(x, y, f)), cap: 0 });
  }
  rows.push(...end(-1));

  const cols = rows[0].pts.length, N = rows.length * cols, nor = new Float64Array(N * 3);
  const P = (i: number, j: number): [number, number, number] => [rows[i].pts[j][0], rows[i].pts[j][1], rows[i].f[j]];
  for (let i = 0; i < rows.length - 1; i++)
    for (let j = 0; j < cols - 1; j++) {
      const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
      const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], wx = d[0] - b[0], wy = d[1] - b[1], wz = d[2] - b[2];
      const n = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
      for (const q of [i * cols + j, (i + 1) * cols + j, (i + 1) * cols + j + 1, i * cols + j + 1]) for (let k = 0; k < 3; k++) nor[q * 3 + k] += n[k];
    }
  // Para fora: no meio da lateral o x da normal tem de ser positivo.
  const probe = (Math.floor(rows.length / 2) * cols + Math.floor(cols * 0.4)) * 3, flip = nor[probe] < 0 ? -1 : 1;
  for (let q = 0; q < N; q++) {
    const j = q % cols, o = q * 3;
    if (j === 0 || j === cols - 1) nor[o] = 0;
    const l = (Math.hypot(nor[o], nor[o + 1], nor[o + 2]) || 1) * flip;
    nor[o] /= l; nor[o + 1] /= l; nor[o + 2] /= l;
  }
  let skin = new Soup();
  const V = (i: number, j: number) => {
    const o = (i * cols + j) * 3;
    return [...P(i, j), nor[o], nor[o + 1], nor[o + 2], rows[i].pts[j][2], rows[i].cap];
  };
  for (let i = 0; i < rows.length - 1; i++)
    for (let j = 0; j < cols - 1; j++) {
      const a = V(i, j), b = V(i + 1, j), c = V(i + 1, j + 1), d = V(i, j + 1);
      if (flip > 0) skin.data.push(...a, ...b, ...c, ...a, ...c, ...d);
      else skin.data.push(...a, ...c, ...b, ...a, ...d, ...c);
    }

  // Tabelas das linhas principais, para os recortes não refazerem as curvas a cada vértice.
  const bins = 600, lut = Array.from({ length: bins + 1 }, (_, i) => section(mix(-L, L, i / bins)));
  const look = (k: number, c: number) => (f: number) => {
    const t = clamp01((f + L) / (2 * L)) * bins, i = Math.min(bins - 1, Math.floor(t));
    return mix(lut[i][k][c], lut[i + 1][k][c], t - i);
  };
  const xG = look(4, 0), yG = look(4, 1), xE = look(5, 0), yE = look(5, 1), yF = look(6, 1), xB = look(1, 0), yB = look(1, 1), yD = look(3, 1), xC = look(2, 0);

  const out = new Map<Mat, Soup>();
  const put = (m: Mat, soup: Soup) => { const has = out.get(m); if (has) has.push(soup); else out.set(m, soup); };
  const along = (depth: number) => (p: number[]): [number, number, number] => [p[0] - p[3] * depth, p[1] - p[4] * depth, p[2] - p[5] * depth];
  /** Tira uma região da lataria, afunda e fecha a borda. */
  const take = (field: Field, depth: number, wall: Mat = 'dark'): { part: Soup } => {
    const r = skin.carve(field);
    skin = r.outside;
    if (depth !== 0) put(wall, Soup.wall(r.edges, along(depth)));
    return { part: r.inside.sink(depth) };
  };
  /** Vão entre peças: uma linha escura na borda do campo. */
  const gap = (field: Field, width = 0.0045) => {
    const a = skin.carve(field), b = a.inside.carve((x, y, f, v, c) => field(x, y, f, v, c) + width * 2);
    skin = a.outside.push(b.inside);
    put('dark', b.outside.sink(0.004));
  };

  // Berços dos foguetes: um rasgo comprido na lateral, escuro por dentro e com moldura
  const berth: Field = (x, y, f, v) => Math.max(Math.min(...seats.map((q) => box(f - q.f, y - podY, q.l / 2 + 0.03, q.r + 0.03, q.r * 0.8))), (v - 3.3) * 0.3, W * 0.45 - x);
  {
    const lip = skin.carve((x, y, f, v, c) => berth(x, y, f, v, c) - 0.026), inner = lip.inside.carve(berth), raise = s.clad > 0 ? -0.016 : -0.009, mat: Mat = s.clad > 0 ? 'trim' : 'paint';
    skin = lip.outside;
    put('dark', Soup.wall(inner.edges, along(0.13)));
    put('dark', inner.inside.sink(0.13));
    put(mat, inner.outside.sink(raise));
    put(mat, Soup.wall(lip.edges, along(raise)));
    put(mat, Soup.wall(inner.edges, along(raise)));
  }
  put('trim', take((_x, _y, _f, v, c) => Math.max((v - 1) * 0.5, (Math.abs(c) - 1.02) * 0.2), 0).part);
  if (s.clad > 0) put('trim', take((_x, y, f, v, c) => Math.max(y - yB(f) - s.clad, Math.abs(c) > 1 ? -1 : (v - 3) * 0.4), -0.012, 'trim').part);

  // Vidros
  const glass = (field: Field, pillar?: number) => {
    const { part } = take(field, 0.01);
    const border = part.carve((x, y, f, v, c) => field(x, y, f, v, c) + 0.016);
    put('dark', border.outside);
    if (pillar === undefined) { put('glass', border.inside); return; }
    const post = border.inside.carve((_x, _y, f) => Math.abs(f - pillar) - 0.032);
    put('dark', post.inside);
    put('glass', post.outside);
  };
  const k = Math.min(0.06, s.edge + 0.02);
  glass((x, y, f, v) => smax(smax(f - (fc - 0.045), fh + 0.035 - f, k), smax(x - xE(f) + 0.05, smax((5.05 - v) * 0.4, yG(f) + 0.02 - y, 0.02), 0.03), k));
  const rearStart = Math.max(rd + 0.05, rh - 0.8);
  glass((x, _y, f, v) => smax(smax(f - (rh - 0.04), rearStart - f, k), smax(x - xE(f) + 0.075, (5.05 - v) * 0.4, 0.02), k));
  const pillar = s.doors === 4 ? -0.28 : -0.42;
  glass(
    (x, y, f, v) => {
      const t = (y - yG(f)) / 0.45;
      const ends = smax(-s.glassEnd + t * 0.16 - f, f - (fc - 0.2), k);
      return smax(smax(ends, smax(yG(f) + 0.03 - y, y - yE(f) + 0.042, 0.035), k), Math.max((3.9 - v) * 0.3, (v - 5.1) * 0.3, W * 0.3 - x), 0.01);
    },
    s.glassEnd > 0.95 || s.doors === 4 ? pillar : undefined,
  );

  // Luzes e grade, desenhadas de frente
  const bulbs: BodyInfo['bulbs'] = [];
  let plate = 0;
  const noseF = (x: number, y: number) => shape(x, y, L + s.nose.dome * 0.5), tailF = (x: number, y: number) => shape(x, y, -L - s.tail.dome * 0.5);
  const lights = (front: boolean) => {
    const f0 = front ? L - s.nose.round : -L + s.tail.round, lo = sill(f0), hi = belt(f0) + (deck(f0) - belt(f0)) * 0.5, h = hi - lo, w = W * plan(f0) * s.shoulderIn;
    const X = (q: number) => q * w, Y = (q: number) => lo + q * h;
    const face = (reach: number): Field => (_x, _y, f) => (front ? L - reach - f : f + L - reach);
    /** Uma lanterna: caixa escura, filete aceso e lente por cima. */
    const lamp = (area: (x: number, y: number) => number, lit: (x: number, y: number) => number, reach = front ? 0.5 : 0.3, color: Mat = front ? 'white' : 'red') => {
      const cut = face(reach), field: Field = (x, y, f, v, c) => Math.max(area(x, y), cut(x, y, f, v, c));
      const r = skin.refine((x, y, f, v, c) => Math.max(Math.abs(area(x, y)), cut(x, y, f, v, c)), 0.03 / detail).carve(field);
      skin = r.outside;
      put('dark', Soup.wall(r.edges, along(0.03)));
      const cover = new Soup().push(r.inside);
      const on = r.inside.refine((x, y) => Math.abs(lit(x, y)), 0.013 / detail).sink(0.03).carve((x, y) => lit(x, y));
      put('lamp', on.outside);
      put(color, on.inside.sink(-0.008));
      put(color, Soup.wall(on.edges, along(-0.008)));
      put(front ? 'lens' : 'redLens', cover.sink(0.002));
    };
    const bulb = (x: number, y: number, r: number) => bulbs.push({ x, y, r, rear: !front, f: front ? noseF(x, y) - 0.03 : tailF(x, y) + 0.03 });
    const circle = (cx: number, cy: number, r: number) => (x: number, y: number) => Math.hypot(x - cx, y - cy) - r;
    const halo = (cx: number, cy: number, r: number, t: number) => (x: number, y: number) => Math.abs(Math.hypot(x - cx, y - cy) - r) - t;
    /** Retângulo inclinado: sobe `tilt` por metro para fora. */
    const slab = (cx: number, cy: number, hx: number, hy: number, tilt: number, r: number) => (x: number, y: number) => box(x - cx, y - cy - (x - cx) * tilt, hx, hy, r);
    const poly = (r: number, ...p: [number, number][]) => polygon(p.map(([a, b]) => [X(a), Y(b)]), r);
    const recess = (area: (x: number, y: number) => number, depth = 0.035, mat: Mat = 'mesh', reach = 0.45) => {
      const cut = face(reach), field: Field = (x, y, f, v, c) => Math.max(area(x, y), cut(x, y, f, v, c));
      skin.refine((x, y, f, v, c) => Math.max(Math.abs(area(x, y)), cut(x, y, f, v, c)), 0.04 / detail);
      put(mat, take(field, depth).part);
    };
    if (front) {
      const g = s.grille;
      if (g === 'badge') recess(slab(0, Y(0.66), X(0.66), h * 0.16, 0, 0.012), 0.03);
      if (g === 'wide') { recess(poly(0.015, [-0.5, 0.1], [0.5, 0.1], [0.6, 0.34], [-0.6, 0.34])); recess(slab(0, Y(0.62), X(0.4), 0.02, 0, 0.015), 0.02, 'dark'); }
      if (g === 'hex') { recess(poly(0.012, [-0.42, 0.52], [0.42, 0.52], [0.5, 0.7], [0.4, 0.86], [-0.4, 0.86], [-0.5, 0.7])); recess(poly(0.012, [-0.55, 0.1], [0.55, 0.1], [0.62, 0.32], [-0.62, 0.32])); }
      if (g === 'vee') { recess(poly(0.012, [-0.24, 0.3], [0.24, 0.3], [0.44, 0.86], [-0.44, 0.86])); for (const q of [1]) recess(poly(0.01, [q * 0.55, 0.1], [q * 0.92, 0.12], [q * 0.9, 0.36], [q * 0.6, 0.26])); }
      if (g === 'slots') for (const q of [0, 0.15, 0.3, 0.45]) recess(slab(X(q), Y(0.68), q ? 0.034 : 0.034, h * 0.19, 0, 0.02), 0.05, 'dark');
      if (g === 'twin') recess(poly(0.012, [0.3, 0.08], [0.9, 0.1], [1.0, 0.5], [0.72, 0.4], [0.36, 0.3]), 0.06);
      if (g === 'smile') { recess(poly(0.02, [-0.5, 0.08], [0.5, 0.08], [0.66, 0.44], [0.4, 0.36], [-0.4, 0.36], [-0.66, 0.44]), 0.05); }
      if (g === 'low') { recess(slab(0, Y(0.2), X(0.6), h * 0.11, 0, 0.02)); recess(slab(0, Y(0.68), X(0.46), 0.016, 0.02, 0.012), 0.02, 'dark'); }
      switch (s.front) {
        case 'round': lamp(circle(X(0.72), Y(0.74), 0.115), halo(X(0.72), Y(0.74), 0.094, 0.009)); bulb(X(0.72), Y(0.74), 0.06); break;
        case 'quad':
          for (const q of [0.84, 0.58]) { lamp(circle(X(q), Y(0.66), 0.088), halo(X(q), Y(0.66), 0.072, 0.007)); bulb(X(q), Y(0.66), 0.045); }
          break;
        case 'rect': lamp(slab(X(0.86), Y(0.68), X(0.2), h * 0.14, 0, 0.02), (x, y) => Math.abs(box(x - X(0.84), y - Y(0.68), X(0.15), h * 0.095, 0.015)) - 0.007); bulb(X(0.8), Y(0.68), 0.042); bulb(X(0.91), Y(0.68), 0.034); break;
        case 'slit': lamp(slab(X(0.8), Y(0.8), X(0.34), 0.034, 0.1, 0.014), slab(X(0.8), Y(0.8) - 0.014, X(0.3), 0.008, 0.1, 0.006)); bulb(X(0.66), Y(0.8), 0.018); bulb(X(0.78), Y(0.81), 0.018); break;
        case 'claw': {
          const a = poly(0.012, [0.52, 0.62], [0.9, 0.66], [1.15, 0.98], [1.15, 0.5], [0.94, 0.42], [0.9, 0.52], [0.6, 0.5]);
          lamp(a, (x, y) => Math.max(a(x, y) + 0.01, -(a(x, y - 0.03) + 0.012))); bulb(X(0.74), Y(0.59), 0.022); bulb(X(0.86), Y(0.61), 0.022);
          break;
        }
        case 'bar': lamp(slab(0, Y(0.84), X(1.3), 0.02, 0, 0.008), slab(0, Y(0.84), X(1.3), 0.009, 0, 0.005)); lamp(slab(X(0.8), Y(0.5), X(0.1), 0.04, 0, 0.012), slab(X(0.8), Y(0.5) - 0.022, X(0.08), 0.006, 0, 0.004)); bulb(X(0.8), Y(0.52), 0.022); break;
        case 'almond': {
          const a = poly(0.02, [0.5, 0.6], [0.86, 0.58], [1.16, 0.9], [1.12, 1.02], [0.8, 0.86]);
          lamp(a, (x, y) => Math.max(a(x, y) + 0.012, -(a(x, y - 0.024) + 0.012))); bulb(X(0.74), Y(0.7), 0.034); bulb(X(0.9), Y(0.76), 0.03);
          break;
        }
        case 'blade':
          lamp(slab(X(0.82), Y(0.82), X(0.36), 0.03, 0.16, 0.012), slab(X(0.82), Y(0.82) + 0.01, X(0.34), 0.007, 0.16, 0.005)); bulb(X(0.66), Y(0.79), 0.017); bulb(X(0.77), Y(0.82), 0.017); bulb(X(0.88), Y(0.85), 0.017);
          lamp(slab(X(0.88), Y(0.3), 0.022, h * 0.13, 0, 0.014), slab(X(0.88), Y(0.3), 0.008, h * 0.1, 0, 0.006)); break;
        case 'split':
          lamp(slab(X(0.82), Y(0.9), X(0.34), 0.022, 0.1, 0.01), slab(X(0.82), Y(0.9), X(0.32), 0.009, 0.1, 0.005));
          lamp(slab(X(0.84), Y(0.6), X(0.16), h * 0.1, 0.05, 0.025), slab(X(0.84), Y(0.6) - h * 0.07, X(0.13), 0.006, 0.05, 0.004)); bulb(X(0.79), Y(0.61), 0.034); bulb(X(0.9), Y(0.62), 0.03); break;
      }
    } else {
      const top = s.rear === 'round' ? 0.62 : 0.8;
      switch (s.rear) {
        case 'round': lamp(circle(X(0.76), Y(top), 0.085), halo(X(0.76), Y(top), 0.058, 0.014)); bulb(X(0.76), Y(top), 0.025); break;
        case 'quadRound': for (const q of [0.84, 0.56]) { lamp(circle(X(q), Y(0.72), 0.078), halo(X(q), Y(0.72), 0.056, 0.012)); bulb(X(q), Y(0.72), 0.02); } break;
        case 'block': lamp(slab(X(0.88), Y(0.72), X(0.22), h * 0.15, 0, 0.016), (x, y) => Math.max(slab(X(0.88), Y(0.72), X(0.18), h * 0.115, 0, 0.01)(x, y), 0.007 - Math.abs(y - Y(0.72)))); break;
        case 'slit': lamp(slab(0, Y(0.84), X(1.3), 0.026, 0.0, 0.01), (x, y) => Math.max(slab(0, Y(0.84), X(1.28), 0.011, 0, 0.005)(x, y), X(0.2) - x)); break;
        case 'bar': lamp(slab(0, Y(0.82), X(1.3), 0.034, 0, 0.012), (x, y) => Math.min(slab(0, Y(0.82) + 0.012, X(1.28), 0.007, 0, 0.004)(x, y), slab(X(0.95), Y(0.82), X(0.24), 0.02, 0, 0.006)(x, y))); break;
        case 'hook': {
          const a = poly(0.016, [0.56, 0.94], [1.2, 1.04], [1.2, 0.56], [0.94, 0.5], [0.9, 0.76], [0.58, 0.8]);
          lamp(a, (x, y) => Math.abs(a(x, y) + 0.018) - 0.006); break;
        }
        case 'column': lamp(slab(X(0.98), Y(0.66), X(0.13), h * 0.3, 0, 0.018), (x, y) => Math.max(slab(X(0.95), Y(0.66), 0.03, h * 0.26, 0, 0.008)(x, y), 0.006 - Math.abs(((y - Y(0.66)) / h + 2) % 0.18 - 0.09) * h)); break;
        case 'arrow': {
          const a = poly(0.01, [0.4, 0.86], [1.2, 0.98], [1.2, 0.72], [0.98, 0.56], [0.94, 0.74], [0.5, 0.74]);
          lamp(a, (x, y) => Math.max(a(x, y) + 0.01, Math.min(Math.abs(y - Y(0.8) - (x - X(0.7)) * 0.1) - 0.008, X(0.98) - x))); break;
        }
      }
      // Placa e difusor
      const plateY = s.rear === 'bar' || s.rear === 'slit' ? 0.5 : 0.56;
      recess(slab(0, Y(plateY), 0.24, 0.064, 0, 0.02), 0.022, 'dark');
      plate = Y(plateY);
      recess(poly(0.012, [-0.8, -0.2], [0.8, -0.2], [0.7, 0.24], [-0.7, 0.24]), 0.05, 'trim', 0.4);
    }
  };
  lights(true);
  lights(false);

  // Portas, capô, tampa e bocal
  const side: Field = (x, _y, _f, v) => Math.max((1.2 - v) * 0.3, (v - 4.02) * 0.4, W * 0.4 - x);
  const doorTop = (f: number) => yD(f) + 0.2, doorLow = (f: number) => yB(f) + 0.06 + s.clad;
  const door = (a: number, b: number, lean: number) => gap((x, y, f, v, c) => {
    const t = (y - doorLow(f)) / 0.6;
    return smax(smax(smax(f - b - lean * t * 0.3, a - f + lean * t * 0.1, 0.05), Math.max(doorLow(f) - y, y - doorTop(f)), 0.07), side(x, y, f, v, c), 0.005);
  });
  const front = Math.min(fc - 0.08, seats[0].f - seats[0].l / 2 - 0.02), back = seats[1].f + seats[1].l / 2 - 0.02;
  if (s.doors === 4) { door(pillar, front, -0.3); door(Math.max(back - 0.16, pillar - 0.84), pillar - 0.005, 0.2); } else door(Math.max(pillar - 0.16, back + 0.05), front, -0.25);
  // Maçanetas
  for (const q of s.doors === 4 ? [pillar + 0.17, pillar - 0.66] : [Math.max(pillar, back + 0.2) + 0.14])
    put('chrome', take((x, y, f, v) => Math.max(box(f - q, y - (yD(f) - 0.075), 0.085, 0.013, 0.01), (v - 3.3) * 0.3, W * 0.5 - x), -0.014, 'chrome').part);
  if (fc < L - 0.5) gap((x, _y, f, v) => smax(smax(f - (L - s.nose.round - 0.16 - 0.25 * s.nose.sweep), fc + 0.03 - f, 0.08), smax(x - xE(f) + 0.02, (4.9 - v) * 0.3, 0.02), 0.08));
  if (rd > -L + 0.35) gap((x, _y, f, v) => smax(smax(f - (rd - 0.03), -L + 0.1 - f, 0.05), smax(x - xE(f) + 0.02, (4.9 - v) * 0.3, 0.02), 0.05));
  gap((x, y, f) => Math.max(Math.hypot(f - s.axles[1] + 0.02, y - yD(f) + 0.1) - 0.065, W * 0.5 - x), 0.003);
  // Frisos do capô
  if (s.hoodLines > 0 && fc < L - 0.5)
    for (let i = 0; i < s.hoodLines; i++) {
      const q = 0.3 + i * 0.28;
      put('dark', take((x, _y, f, v) => Math.max(box(x - xE(f) * q, f - mix(fc + 0.16, L - 0.62, 0.5), 0.022 + i * 0.01, Math.max(0.08, (L - 0.9 - fc) * 0.28), 0.018), (5 - v) * 0.3), 0.018).part);
    }
  if (s.bow === 0 && s.crown === 0) flat(skin);
  put('paint', skin);

  const outline: [number, number][] = rows.filter((r) => r.cap > -1.01 && r.cap < 1.01).map((r) => {
    let j = 0;
    while (r.pts[j][2] < 1) j++;
    return [r.pts[j][0], r.f[j]];
  });
  const parts = new Map<Mat, BufferGeometry>();
  for (const [m, soup] of out) if (soup.triangles) parts.set(m, soup.geometry());
  return {
    parts,
    info: { shape: s, top: yF, height: heightMap(parts.values(), L + 0.3, W + 0.3), beltX: xG, beltY: yG, railX: xE, railY: yE, sillX: (f) => Math.max(xB(f), xC(f) * s.sillIn), sillY: yB, cabin, pods: seats.map((q, i) => ({ ...q, x: xC(centers[i]) + q.r * 0.34, y: podY })), outline, tailF, noseF, bulbs, plate },
  };
}

/** O ponto mais alto da malha em cada quadradinho de 2 cm. */
function heightMap(list: Iterable<BufferGeometry>, long: number, wide: number): (x: number, f: number) => number {
  const D = 0.02, nx = Math.ceil(wide / D) + 1, nf = Math.ceil((2 * long) / D) + 1, map = new Float32Array(nx * nf).fill(-1);
  for (const g of list) {
    const p = g.attributes.position, idx = g.index!;
    for (let t = 0; t < idx.count; t += 3) {
      const [a, b, c] = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)], ax = p.getX(a), bx = p.getX(b), cx = p.getX(c);
      if (ax < -D || bx < -D || cx < -D) continue;
      const af = long - p.getZ(a), bf = long - p.getZ(b), cf = long - p.getZ(c), area = (bx - ax) * (cf - af) - (cx - ax) * (bf - af);
      if (Math.abs(area) < 1e-9) continue;
      for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx) / D)); i <= Math.min(nx - 1, Math.max(ax, bx, cx) / D); i++)
        for (let j = Math.max(0, Math.ceil(Math.min(af, bf, cf) / D)); j <= Math.min(nf - 1, Math.max(af, bf, cf) / D); j++) {
          const x = i * D, q = j * D, v = ((x - ax) * (cf - af) - (cx - ax) * (q - af)) / area, w = ((bx - ax) * (q - af) - (x - ax) * (bf - af)) / area;
          if (v < -1e-4 || w < -1e-4 || v + w > 1.0001) continue;
          const y = p.getY(a) + (p.getY(b) - p.getY(a)) * v + (p.getY(c) - p.getY(a)) * w, o = i * nf + j;
          if (y > map[o]) map[o] = y;
        }
    }
  }
  return (x, f) => {
    const u = Math.min(nx - 1.001, Math.abs(x) / D), v = Math.max(0, Math.min(nf - 1.001, (long + f) / D)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    let sum = 0, all = 0;
    for (const [q, w, k] of [[i, j, (1 - a) * (1 - b)], [i + 1, j, a * (1 - b)], [i, j + 1, (1 - a) * b], [i + 1, j + 1, a * b]]) { const y = map[q * nf + w]; if (y > 0) { sum += y * (k + 1e-6); all += k + 1e-6; } }
    return all ? sum / all : 0;
  };
}

/** Chapa dobrada: cada triângulo usa a própria normal. */
function flat(s: Soup): void {
  const d = s.data;
  for (let t = 0; t < d.length; t += 24) {
    const u = [d[t + 8] - d[t], d[t + 9] - d[t + 1], d[t + 10] - d[t + 2]], w = [d[t + 16] - d[t], d[t + 17] - d[t + 1], d[t + 18] - d[t + 2]];
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-9) continue;
    const k = (n[0] * d[t + 3] + n[1] * d[t + 4] + n[2] * d[t + 5] < 0 ? -1 : 1) / l;
    n = n.map((q) => q * k);
    for (const o of [3, 11, 19]) { d[t + o] = n[0]; d[t + o + 1] = n[1]; d[t + o + 2] = n[2]; }
  }
}
