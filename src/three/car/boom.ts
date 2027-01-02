import { BoxGeometry, CircleGeometry, LatheGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import type { BodyInfo } from './body';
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

export function buildBoom(style: number, info: BodyInfo): Boom {
  const bag: Bag = new Map(), lid: Bag = new Map(), cones: Boom['cones'] = [], { shape: s } = info, { L, W } = s, rd = s.cabin[3];
  const hatch = rd < -L + 0.5, big = style === 5, wide = W * (big ? 1.84 : 1.62), lowest = [0, 0.4, 0.58, 0.78, 0.78, 1.16][style];
  const y0 = info.plate + 0.09, back = L + (hatch ? 0.34 : 0.16), front = hatch ? L - 0.1 : -rd - 0.02, depth = back - front, h = hatch ? lowest : Math.max(lowest, Math.max(info.top(-L + 0.1), info.top(rd - 0.1)) + 0.05 - y0), mid = y0 + h / 2;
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
  if (style === 1) for (const q of [-1, 1]) { woofer(q * X * 0.52, mid, 0.17); tweeter(0, mid + q * 0.09, 0.045); }
  if (style === 2) { woofer(0, mid, h * 0.45); for (const q of [-1, 1]) { horn(q * X * 0.68, top - 0.12, X * 0.42, 0.1); tweeter(q * X * 0.68, mid - 0.02, 0.055); tweeter(q * X * 0.68, mid - 0.15, 0.055); } }
  if (style === 3 || style === 4) {
    const r = Math.min(0.185, X * 0.23);
    for (const q of [-1, 1]) { woofer(q * X * 0.72, y0 + r + 0.05, r); woofer(q * X * 0.25, y0 + r + 0.05, r); horn(q * X * 0.5, top - 0.27, X * 0.8, 0.13); for (const k of [0.2, 0.5, 0.8]) tweeter(q * X * k, top - 0.1, 0.055); }
  }
  if (style === 5) {
    const r = Math.min(0.2, X * 0.23);
    for (const row of [0, 1]) for (const k of [-0.72, -0.25, 0.25, 0.72]) woofer(X * k, y0 + r + 0.05 + row * (r * 2 + 0.06), r);
    for (const q of [-1, 1]) { horn(q * X * 0.5, top - 0.26, X * 0.84, 0.13); for (const k of [0.15, 0.38, 0.62, 0.85]) tweeter(q * X * k, top - 0.1, 0.055); put(bag, 'chrome', new BoxGeometry(0.03, 0.03, depth * 0.9), q * X * 0.96, top + 0.03, front + depth / 2); }
  }
  if (style >= 4) {
    for (const q of [-1, 1]) { put(bag, 'glow', bevelBox(0.012, h - 0.1, 0.012, 0.004), q * (X - 0.03), mid, z); put(bag, 'glow', bevelBox(wide - 0.12, 0.012, 0.012, 0.004), 0, mid + q * (h / 2 - 0.03), z); }
  }
  // Tampa: em carro de três volumes abre do fim do vidro; em perua e van, do teto.
  const hinge = hatch ? new Vector3(0, s.H - 0.06, L - 0.16) : new Vector3(0, info.top(rd) + 0.015, -rd - 0.02), long = hatch ? Math.max(0.5, s.H - info.plate - 0.1) : L + rd - 0.02, w = W * (hatch ? 1.45 : 1.5);
  put(lid, 'paint', bevelBox(w, 0.035, long, 0.014), 0, 0, long / 2);
  put(lid, 'dark', bevelBox(w * 0.9, 0.012, long * 0.88, 0.005), 0, -0.022, long / 2);
  if (style >= 4) put(lid, 'glow', bevelBox(w * 0.74, 0.008, 0.02, 0.003), 0, -0.03, long * 0.72);
  return { bag, lid, hinge, open: hatch ? (y0 + h > s.H - 0.1 ? 1.42 : 0.28) : big ? 1.5 : 1.12, cones };
}
