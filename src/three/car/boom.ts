import { BufferAttribute, BufferGeometry, CircleGeometry, LatheGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import type { BodyInfo } from './body';
import { bootOf } from './boot';
import { bevelBox, put, type Bag } from './parts';

/** Som no porta-malas. Só enfeita a garagem e o lobby: a corrida nunca chama este arquivo. */
export interface Boom { bag: Bag; /** Tampa aberta, girando em torno da dobradiça. */ lid: Bag; hinge: Vector3; open: number; cones: { at: Vector3; r: number }[] }

/** O cone que pula, com raio 1, olhando para +z. */
export function buildCone(): Bag {
  const bag: Bag = new Map(), lathe = (m: Parameters<typeof put>[1], p: [number, number][]) => put(bag, m, new LatheGeometry(p.map(([r, z]) => new Vector2(r, z)), 40).rotateX(Math.PI / 2));
  lathe('trim', [[0.88, 0.16], [0.81, 0.24], [0.73, 0.17]]);
  lathe('accent', [[0.74, 0.17], [0.6, 0.1], [0.33, 0.01]]);
  lathe('chrome', [[0.35, 0.02], [0.27, 0.11], [0.14, 0.16], [0, 0.17]]);
  return bag;
}

type Corner = [number, number, number, number, number, number];
const shell = (list: number[]): BufferGeometry | null => {
  if (!list.length) return null;
  const n = list.length / 6, p = new Float32Array(n * 3), q = new Float32Array(n * 3), g = new BufferGeometry();
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { p[i * 3 + c] = list[i * 6 + c]; q[i * 3 + c] = list[i * 6 + 3 + c]; }
  g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('normal', new BufferAttribute(q, 3));
  return g;
};
/** Separa a malha da carroceria em tampa e resto, com corte exato. `back` é o forro de dentro da tampa. */
export function cutLid(g: BufferGeometry, info: BodyInfo): { rest: BufferGeometry | null; lid: BufferGeometry | null; back: BufferGeometry | null } {
  const b = bootOf(info), pos = g.attributes.position, nor = g.attributes.normal, idx = g.index!, rest: number[] = [], lid: number[] = [], back: number[] = [];
  // Negativo é dentro da tampa. A largura muda com a altura em linha reta, então a interpolação é exata.
  const planes: ((p: Corner) => number)[] = [(p) => b.floor - p[1], (p) => -b.front - p[2], (p) => p[0] - b.half(p[1]), (p) => -p[0] - b.half(p[1])];
  const fan = (to: number[], poly: Corner[]) => { for (let i = 1; i < poly.length - 1; i++) to.push(...poly[0], ...poly[i], ...poly[i + 1]); };
  for (let t = 0; t < idx.count; t += 3) {
    let poly = [0, 1, 2].map((k): Corner => { const i = idx.getX(t + k); return [pos.getX(i), pos.getY(i), pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i)]; });
    for (const plane of planes) {
      const d = poly.map(plane), inside: Corner[] = [], out: Corner[] = [];
      poly.forEach((p, i) => {
        const j = (i + 1) % poly.length, q = poly[j];
        (d[i] < 0 ? inside : out).push(p);
        if (d[i] < 0 !== d[j] < 0) { const k = d[i] / (d[i] - d[j]), m = p.map((v, c) => v + (q[c] - v) * k) as Corner; inside.push(m); out.push(m); }
      });
      if (out.length > 2) fan(rest, out);
      poly = inside;
      if (poly.length < 3) break;
    }
    if (poly.length < 3) continue;
    fan(lid, poly);
    fan(back, poly.map(([x, y, z, a, c, e]): Corner => [x - a * 0.022, y - c * 0.022, z - e * 0.022, -a, -c, -e]));
  }
  return { rest: shell(rest), lid: shell(lid), back: shell(back) };
}

export function buildBoom(style: number, info: BodyInfo): Boom {
  const bag: Bag = new Map(), lid: Bag = new Map(), cones: Boom['cones'] = [], boot = bootOf(info), { hinge } = boot, big = style === 5;
  // A caixa fica dentro do porta-malas, com a frente rente à traseira, e sobe só até onde a tampa aberta deixa.
  const y0 = boot.floor + 0.012, back = -info.tailF(0, y0) - 0.05, depth = Math.min(big ? 0.4 : 0.46, back + boot.front - 0.06), front = back - depth;
  const h = Math.min([0, 0.4, 0.56, 0.7, 0.7, 1.08][style], Math.max(0.3, boot.room(-front, -back) - 0.05 - y0)), mid = y0 + h / 2, wide = 2 * boot.half(y0 + h) - 0.07;
  {
    // Forro: o assoalho e as laterais do vão, acompanhando a lataria por dentro
    const pos: number[] = [], n = 18, far = -boot.front, tail = -info.tailF(0, y0) - 0.015, quad = (...p: number[][]) => { for (const i of [0, 1, 2, 0, 2, 3]) pos.push(...p[i]); };
    for (const q of [-1, 1]) for (let i = 0; i < n; i++) {
      const edge = (z: number, k: number): number[] => { const x0 = boot.half(y0), top = Math.max(y0, info.height(x0 * 0.97, -z) - 0.03), y = y0 + (top - y0) * k; return [q * (boot.half(y) + 0.004), y, z]; };
      const a = far + ((tail - far) * i) / n, b = far + ((tail - far) * (i + 1)) / n;
      for (let k = 0; k < 4; k++) quad(edge(a, k / 4), edge(b, k / 4), edge(b, (k + 1) / 4), edge(a, (k + 1) / 4));
    }
    const x = boot.half(y0);
    quad([-x, y0, far], [x, y0, far], [x, y0, tail], [-x, y0, tail]);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.computeVertexNormals();
    put(bag, 'trim', g);
  }
  // Caixa de madeira forrada, com quina de metal
  put(bag, 'trim', bevelBox(wide, h, depth, 0.02), 0, mid, front + depth / 2);
  put(bag, 'dark', bevelBox(wide - 0.05, h - 0.05, 0.02, 0.006), 0, mid, back + 0.004);
  for (const x of [-1, 1]) for (const y of [-1, 1]) put(bag, 'chrome', bevelBox(0.07, 0.07, 0.05, 0.012), x * (wide / 2 - 0.025), mid + y * (h / 2 - 0.025), back - 0.012);
  const z = back + 0.018;
  const woofer = (x: number, y: number, r: number, lit = style >= 4) => {
    put(bag, 'chrome', new TorusGeometry(r * 0.93, r * 0.075, 10, 44), x, y, z);
    if (lit) put(bag, 'glow', new TorusGeometry(r * 1.03, 0.007, 8, 44), x, y, z + 0.006);
    for (let i = 0; i < 8; i++) put(bag, 'dark', new CircleGeometry(r * 0.035, 8), x + Math.cos(i * 0.785) * r * 0.93, y + Math.sin(i * 0.785) * r * 0.93, z + r * 0.077);
    cones.push({ at: new Vector3(x, y, z), r });
  };
  const horn = (x: number, y: number, w: number, t: number) => {
    put(bag, 'chrome', bevelBox(w, t, 0.03, 0.008), x, y, z);
    put(bag, 'dark', bevelBox(w * 0.88, t * 0.72, 0.034, 0.006), x, y, z);
    for (let i = -2; i <= 2; i++) put(bag, 'metal', bevelBox(0.006, t * 0.7, 0.03, 0.002), x + i * w * 0.15, y, z + 0.006);
  };
  const tweeter = (x: number, y: number, r: number) => { put(bag, 'chrome', new LatheGeometry([[r, 0], [r * 0.9, 0.016], [r * 0.62, 0.004], [r * 0.3, 0.02], [0, 0.026]].map(([a, b]) => new Vector2(a, b)), 24).rotateX(Math.PI / 2), x, y, z); };
  const X = wide / 2, top = y0 + h;
  if (style === 1) for (const q of [-1, 1]) { woofer(q * X * 0.55, mid, Math.min(0.17, h * 0.42, X * 0.38)); tweeter(0, mid + q * 0.09, 0.045); }
  if (style === 2) { woofer(0, mid, Math.min(h * 0.45, X * 0.42)); for (const q of [-1, 1]) { horn(q * X * 0.68, top - 0.12, X * 0.42, 0.1); tweeter(q * X * 0.68, mid - 0.02, 0.055); tweeter(q * X * 0.68, mid - 0.15, 0.055); } }
  // Porta-malas baixo: alto-falantes no meio e cornetas dos lados, em vez de um em cima do outro
  const low = h < 0.52;
  if (low && style > 2) {
    const r = Math.min(h * 0.42, X * 0.2), n = big ? [-0.44, 0, 0.44] : [-0.24, 0.24];
    for (const k of n) woofer(X * k, mid, r);
    for (const q of [-1, 1]) { horn(q * X * 0.79, mid - h * 0.16, X * 0.28, 0.09); for (const k of [0.71, 0.87]) tweeter(q * X * k, mid + h * 0.22, 0.04); }
  } else if (style === 3 || style === 4) {
    const r = Math.min(0.185, X * 0.23, (h - 0.3) / 2);
    for (const q of [-1, 1]) { woofer(q * X * 0.72, y0 + r + 0.04, r); woofer(q * X * 0.25, y0 + r + 0.04, r); horn(q * X * 0.5, top - 0.2, X * 0.8, 0.1); for (const k of [0.2, 0.5, 0.8]) tweeter(q * X * k, top - 0.075, 0.046); }
  } else if (big) {
    // Duas fileiras onde cabem; em carro baixo, uma.
    const rows = h > 0.78 ? 2 : 1, r = Math.min(0.2, X * 0.23, ((h - 0.28) / rows - 0.03) / 2);
    for (let row = 0; row < rows; row++) for (const k of [-0.72, -0.25, 0.25, 0.72]) woofer(X * k, y0 + r + 0.04 + row * (r * 2 + 0.04), r);
    for (const q of [-1, 1]) { horn(q * X * 0.5, top - 0.19, X * 0.84, 0.1); for (const k of [0.15, 0.38, 0.62, 0.85]) tweeter(q * X * k, top - 0.07, 0.044); }
  }
  if (style >= 4) {
    for (const q of [-1, 1]) { put(bag, 'glow', bevelBox(0.012, h - 0.1, 0.012, 0.004), q * (X - 0.03), mid, z); put(bag, 'glow', bevelBox(wide - 0.12, 0.012, 0.012, 0.004), 0, mid + q * (h / 2 - 0.03), z); }
  }
  if (style >= 4) put(lid, 'glow', bevelBox(boot.half(hinge.y) * 1.3, 0.012, 0.012, 0.003), 0, hinge.y - 0.05, hinge.z + 0.09);
  return { bag, lid, hinge, open: boot.open, cones };
}
