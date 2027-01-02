import {
  BufferAttribute, BufferGeometry, CapsuleGeometry, CatmullRomCurve3, CylinderGeometry, LatheGeometry, Matrix4, Shape as Path2, ExtrudeGeometry, SphereGeometry,
  TorusGeometry, TubeGeometry, Vector2, Vector3, CircleGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Look } from '../../game/look';
import type { BodyInfo } from './body';
import { bootOf } from './boot';

export type PartMat = 'paint' | 'trim' | 'dark' | 'chrome' | 'carbon' | 'rim' | 'metal' | 'glow' | 'white' | 'red' | 'amber' | 'seat' | 'helmet' | 'wood' | 'accent' | 'flameCore' | 'plate' | 'plateBand';
export type Bag = Map<PartMat, BufferGeometry[]>;
const M = new Matrix4();
const plain = (g: BufferGeometry): BufferGeometry => {
  const q = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k);
  return q;
};
export const put = (bag: Bag, mat: PartMat, g: BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  if (rx) g.applyMatrix4(M.makeRotationX(rx));
  if (ry) g.applyMatrix4(M.makeRotationY(ry));
  if (rz) g.applyMatrix4(M.makeRotationZ(rz));
  g.translate(x, y, z);
  (bag.get(mat) ?? bag.set(mat, []).get(mat)!).push(plain(g));
};
const both = (fn: (side: 1 | -1) => void) => { fn(1); fn(-1); };
export const merged = (bag: Bag) => new Map([...bag].map(([m, list]) => [m, mergeGeometries(list)!] as const));

/** Caixa com os cantos quebrados, que pega luz nas bordas. */
export function bevelBox(w: number, h: number, d: number, b = 0.01): BufferGeometry {
  const s = new Path2(), x = w / 2 - b, y = h / 2 - b;
  s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
  const g = new ExtrudeGeometry(s, { depth: d - b * 2, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 2, steps: 1 });
  return g.translate(0, 0, -d / 2 + b);
}
/** Asa de corrida, de lado a lado: barriga para baixo e a borda de trás levantada, para empurrar o carro contra a pista. */
function wing(span: number, chord: number, thick: number, arc = 0): BufferGeometry {
  const n = 14, m = 24, pos: number[] = [], idx: number[] = [];
  for (let j = 0; j <= m; j++) {
    const u = (j / m) * 2 - 1, x = (u * span) / 2, lift = -arc * u * u;
    for (let i = 0; i < n * 2; i++) {
      const t = i < n ? i / (n - 1) : 1 - (i - n) / (n - 1), up = i < n ? 0.25 : -1;
      const y = up * thick * 2.9 * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1015 * t ** 4) + 0.18 * chord * t * t;
      pos.push(x, y + lift, (t - 0.5) * chord);
    }
  }
  const c = n * 2;
  for (let j = 0; j < m; j++) for (let i = 0; i < c; i++) {
    const a = j * c + i, b = j * c + ((i + 1) % c);
    idx.push(a, b, a + c, b, b + c, a + c);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** Aba que nasce na lataria e acompanha a curva dela de lado a lado. As posições contam do centro para a frente. */
function lip(info: BodyInfo, half: number, at: { front: number; base: number; root: number; tip: number }, rise: number): BufferGeometry {
  const m = 36, pos: number[] = [], idx: number[] = [];
  for (let j = 0; j <= m; j++) {
    const u = (j / m) * 2 - 1, x = u * half, r = 0.008 + rise * (1 - Math.abs(u) ** 5), y = info.height(x, at.base);
    const A = [info.height(x, at.front) - 0.006, at.front], B = [y + r * 0.42, (at.base + at.tip) / 2], C = [y + r, at.tip], D = [y + r - Math.min(0.016, r), at.tip], E = [Math.max(info.height(x, at.root), y - 0.04) - 0.012, at.root];
    // Cada face tem os próprios vértices, para as quinas ficarem vivas.
    for (const [v, f] of [A, B, C, C, D, D, E, E, A]) pos.push(x, v, -f);
  }
  const c = 9;
  for (let j = 0; j < m; j++) for (const i of [0, 1, 3, 5, 7]) { const a = j * c + i, b = a + c; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** Chapa em pé que liga dois pontos [f, y], com larguras próprias em cada ponta. */
function strut(x: number, [f0, y0]: [number, number], [f1, y1]: [number, number], w0: number, w1: number, thick: number): BufferGeometry {
  const s = new Path2();
  s.moveTo(-f0 - w0 / 2, y0); s.lineTo(-f0 + w0 / 2, y0); s.lineTo(-f1 + w1 / 2, y1); s.lineTo(-f1 - w1 / 2, y1); s.closePath();
  return new ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1 }).translate(0, 0, -thick / 2).rotateY(-Math.PI / 2).translate(x, 0, 0);
}
const tube = (points: [number, number, number][], r: number, seg = 20, sides = 8) => new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), seg, r, sides);

/** Peças soltas da carroceria, escolhidas na garagem. Frente é -z. */
/** `tail` separa o que está preso na tampa do porta-malas, para subir junto quando ela abre. */
export function buildParts(info: BodyInfo, look: Look, detail: number, tail?: Bag): { bag: Bag; exhausts: Vector3[] } {
  const bag: Bag = new Map();
  tail ??= bag;
  const { shape: s } = info, { L, W } = s, [fc, fh, rh, rd] = s.cabin;
  const top = (f: number) => info.height(0, f), at = (x: number, f: number) => info.height(x, f), boot = bootOf(info);
  /** Onde a lataria começa, vindo de fora pela frente (1) ou por trás (-1), num ponto visto de frente. */
  const face = (dir: 1 | -1, x: number, y: number) => { let f = L + 0.25; while (f > 0.4 && at(x, dir * f) < y) f -= 0.01; return dir * f; };

  // Retrovisores
  both((q) => {
    const f = fc - 0.26, x = info.beltX(f), y = info.beltY(f) + 0.075;
    const pod = new SphereGeometry(1, 20, 14).scale(0.105, 0.062, 0.052);
    put(bag, 'paint', pod, q * (x + 0.13), y + 0.02, -f);
    put(bag, 'chrome', new CircleGeometry(1, 20).scale(0.086, 0.047, 1), q * (x + 0.13), y + 0.02, -f + 0.047);
    put(bag, 'dark', tube([[q * (x - 0.03), y - 0.055, -f], [q * (x + 0.05), y - 0.02, -f], [q * (x + 0.1), y, -f]], 0.016, 6, 6));
  });

  // Interior: painel, bancos e piloto
  const seatY = info.beltY(0) - 0.16, mid = (fh + Math.max(rh, -0.5)) / 2;
  const room = info.beltX(0) - 0.09;
  put(bag, 'dark', bevelBox(room * 2, 0.03, Math.max(1.2, fc - rd - 0.5), 0.01), 0, seatY - 0.06, -(fc + rd) / 2);
  put(bag, 'dark', bevelBox(Math.min(room, info.beltX(Math.min(L, fh + 0.36)) - 0.16) * 1.85, 0.16, 0.26, 0.05), 0, info.beltY(fh) - 0.03, -(fh + 0.24));
  both((q) => {
    const x = q * W * 0.33, z = -mid + 0.3;
    put(bag, 'seat', bevelBox(0.36, 0.42, 0.11, 0.04), x, seatY + 0.14, z, 0.2);
    put(bag, 'seat', bevelBox(0.2, 0.13, 0.08, 0.03), x, seatY + 0.4, z + 0.06, 0.2);
  });
  {
    // Motorista à esquerda, de capacete.
    const x = -W * 0.33, z = -mid + 0.14, y = Math.min(seatY + 0.34, s.H - 0.22);
    put(bag, 'helmet', new SphereGeometry(0.115, 24, 18).scale(0.95, 1.03, 1.1), x, y, z);
    put(bag, 'dark', new SphereGeometry(0.117, 20, 10, Math.PI * 1.17, Math.PI * 0.66, Math.PI * 0.36, Math.PI * 0.2).scale(0.97, 1.03, 1.12), x, y, z);
    put(bag, 'seat', new CapsuleGeometry(0.13, 0.16, 6, 12).scale(1.25, 1, 0.8), x, y - 0.25, z + 0.04);
    put(bag, 'dark', new TorusGeometry(0.13, 0.014, 8, 24), x, info.beltY(fh) + 0.0, -(fh + 0.02), -0.4);
  }

  {
    // A placa deita na inclinação da traseira e fica por fora da parte mais saliente dela.
    const p = info.plate, lean = Math.atan2(info.tailF(0, p + 0.06) - info.tailF(0, p - 0.06), 0.12), z = -info.tailF(0, p) + s.tail.dome * 0.5 + 0.004;
    const on = (mat: PartMat, w: number, h: number, x: number, y: number, out: number) => put(bag, mat, bevelBox(w, h, 0.01, 0.003).translate(x, y, out), 0, p, z, -lean);
    on('dark', 0.42, 0.15, 0, 0, -0.006);
    on('plate', 0.4, 0.13, 0, 0, 0); on('plateBand', 0.4, 0.03, 0, 0.05, 0.001);
    for (let i = 0; i < 7; i++) if (i !== 3) on('dark', 0.03, 0.055, (i - 3) * 0.05, -0.018, 0.001);
  }

  // Projetores dos faróis
  for (const b of info.bulbs) both((q) => {
    const z = -b.f;
    if (b.rear) put(b.x < boot.half(b.y) && b.y > boot.floor ? tail! : bag, 'red', new SphereGeometry(b.r, 14, 8).scale(1, 1, 0.3), q * b.x, b.y, z + 0.005);
    else {
      put(bag, 'chrome', new TorusGeometry(b.r, b.r * 0.16, 8, 24), q * b.x, b.y, z);
      put(bag, 'white', new SphereGeometry(b.r * 0.82, 16, 10).scale(1, 1, 0.35), q * b.x, b.y, z + 0.006);
    }
  });

  // Saias, divisor e difusor seguem o contorno da base
  const kit = look.kit, edge = info.outline;
  const strip = (from: number, to: number, grow: number, thick: number, drop: number, mat: PartMat, inset = 0.12) => {
    const pts = edge.filter(([, f]) => f <= from && f >= to);
    if (pts.length < 2) return;
    const pos: number[] = [];
    const ringAt = (i: number): [number, number, number][] => {
      const [x, f] = pts[i], [ax, af] = pts[Math.max(0, i - 1)], [bx, bf] = pts[Math.min(pts.length - 1, i + 1)];
      let nx = -(bf - af), nf = bx - ax;
      const l = Math.hypot(nx, nf) || 1;
      nx /= l; nf /= l;
      if (nx < 0 && Math.abs(nx) > Math.abs(nf)) { nx = -nx; nf = -nf; }
      if (Math.abs(nf) >= Math.abs(nx) && nf * f < 0) { nx = -nx; nf = -nf; }
      const y = info.sillY(Math.max(-L, Math.min(L, f))) - drop;
      return [[x - nx * inset, y, f - nf * inset], [x + nx * grow, y, f + nf * grow], [x + nx * grow, y + thick, f + nf * grow], [x - nx * inset, y + thick * 1.3, f - nf * inset]];
    };
    for (let i = 0; i < pts.length - 1; i++) {
      const a = ringAt(i), b = ringAt(i + 1);
      for (let k = 0; k < 4; k++) {
        const m = (k + 1) % 4;
        for (const q of [1, -1]) {
          const tri = [a[k], b[k], b[m], a[k], b[m], a[m]];
          if (q < 0) tri.reverse();
          for (const [x, y, f] of tri) pos.push(x * q, y, -f);
        }
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.computeVertexNormals();
    // A ordem dos lados varia com o contorno; duas faces resolvem.
    const back = g.clone(), p = back.attributes.position.array as Float32Array;
    for (let i = 0; i < p.length; i += 9) for (let c = 0; c < 3; c++) { const t = p[i + 3 + c]; p[i + 3 + c] = p[i + 6 + c]; p[i + 6 + c] = t; }
    back.computeVertexNormals();
    put(bag, mat, g); put(bag, mat, back);
  };
  const a0 = s.axles[0] + s.ring + 0.09, a1 = s.axles[0] - s.ring - 0.09, a2 = s.axles[1] + s.ring + 0.09, a3 = s.axles[1] - s.ring - 0.09;
  if (kit === 0) strip(a1, a2, 0.012, 0.03, 0.0, 'trim');
  if (kit === 1) { strip(L + 0.5, a0, 0.05, 0.022, 0.012, 'dark'); strip(a1, a2, 0.05, 0.035, 0.012, 'paint'); strip(a3, -L - 0.5, 0.03, 0.022, -0.025, 'dark'); }
  if (kit === 2) {
    strip(L + 0.5, a0, 0.12, 0.014, 0.022, 'carbon'); strip(a1, a2, 0.09, 0.018, 0.02, 'carbon'); strip(a3, -L - 0.5, 0.05, 0.018, -0.045, 'carbon');
    both((q) => { for (const [dx, dy] of [[0.62, 0.3], [0.56, 0.42]]) put(bag, 'carbon', bevelBox(0.2, 0.01, 0.13, 0.004), q * (W * s.noseW * dx + 0.3), info.sillY(L) + dy * 0.45, -(info.noseF(W * 0.8, 0.4) - 0.02), 0.28, q * -0.3, q * 0.1); });
  }
  if (kit === 3) {
    const y = info.sillY(L) + 0.08;
    // As pontas entram no para-choque onde ele estiver: em nariz curvo o canto fica bem mais atrás que o meio.
    const reach = (x: number, h: number) => -Math.min(L, face(1, x, h)) + 0.08, end = reach(W * 0.56, y + 0.06), hang = Math.min(y + 0.3, at(W * 0.3, L - 0.35) - 0.02), post = reach(W * 0.3, hang);
    put(bag, 'metal', tube([[-W * 0.56, y + 0.06, end], [-W * 0.54, y + 0.05, -L - 0.1], [0, y + 0.05, -L - 0.16], [W * 0.54, y + 0.05, -L - 0.1], [W * 0.56, y + 0.06, end]], 0.034, 30, 10));
    both((q) => put(bag, 'metal', tube([[q * W * 0.34, y + 0.04, -L - 0.14], [q * W * 0.34, y + 0.24, -L - 0.13], [q * W * 0.3, hang, post]], 0.026, 12, 8)));
    both((q) => { put(bag, 'metal', tube([[q * (W + 0.03), info.sillY(0) - 0.02, -a1 + 0.05], [q * (W + 0.07), info.sillY(0) - 0.02, 0], [q * (W + 0.03), info.sillY(0) - 0.02, -a2 - 0.05]], 0.034, 16, 10)); for (const f of [a1 - 0.14, a2 + 0.14]) put(bag, 'metal', bevelBox(0.24, 0.03, 0.05, 0.006), q * (W - 0.05), info.sillY(0) - 0.015, -f);
      put(bag, 'metal', bevelBox(0.02, 0.1, 0.02, 0.004), q * W * 0.22, y + 0.085, -L - 0.14); put(bag, 'white', new SphereGeometry(0.055, 14, 10).scale(1, 1, 0.5), q * W * 0.22, y + 0.17, -L - 0.17); put(bag, 'dark', new CylinderGeometry(0.07, 0.05, 0.07, 16), q * W * 0.22, y + 0.17, -L - 0.13, Math.PI / 2); });
  }
  {
    const y = info.sillY(-L) + 0.02, n = kit === 2 ? 6 : 4;
    for (let i = 0; i < n; i++) put(bag, kit === 2 ? 'carbon' : 'dark', bevelBox(0.014, kit === 2 ? 0.21 : 0.15, kit === 2 ? 0.36 : 0.22, 0.004), (i / (n - 1) - 0.5) * W * 1.05, y + 0.03, L - 0.06, -0.12);
  }

  // Escapes: daqui saem as chamas
  const exhausts: Vector3[] = [], exY = info.sillY(-L) + 0.09, exZ = -info.tailF(W * 0.4, exY);
  const pipe = (x: number, y: number, r: number, len = 0.16) => {
    const z = exZ + 0.02, prof = [[r * 0.72, -len / 2], [r, -len / 2], [r * 1.06, 0], [r, len / 2], [r * 0.9, len / 2 + 0.006], [r * 0.78, len / 2 - 0.01], [r * 0.7, -len / 2 + 0.02]].map(([a, b]) => new Vector2(a, b));
    put(bag, 'chrome', new LatheGeometry(prof, Math.round(28 * detail) + 6), x, y, z, Math.PI / 2);
    put(bag, 'flameCore', new CircleGeometry(r * 0.72, 20), x, y, z - len / 2 + 0.03);
    exhausts.push(new Vector3(x, y, z + len / 2));
  };
  const ex = look.exhaust === 0 ? s.exhaust : 0;
  if (ex === 1) pipe(W * 0.52, exY, 0.05);
  if (ex === 2) both((q) => pipe(q * W * 0.56, exY, 0.056));
  if (ex === 3) for (const x of [-0.12, 0, 0.12]) pipe(x, exY + 0.03, 0.05);
  if (ex === 4) both((q) => { pipe(q * W * 0.62, exY, 0.05); pipe(q * W * 0.46, exY, 0.05); });
  if (look.exhaust === 1) both((q) => pipe(q * W * 0.56, exY + 0.01, 0.085, 0.2));
  if (look.exhaust === 2) for (const x of [-0.16, 0, 0.16]) pipe(x, exY + 0.04, 0.07, 0.18);
  if (look.exhaust === 3) both((q) => { pipe(q * W * 0.6, exY + 0.01, 0.066); pipe(q * W * 0.4, exY + 0.01, 0.066); });
  if (look.exhaust === 4) { const r = Math.min(0.17, (info.plate - 0.01 - info.sillY(-L)) / 2.12); pipe(0, info.plate - 0.078 - r * 1.06, r, 0.36); }

  // Aerofólio: em traseira reta (perua, van, hatch alto) vai no fim do teto; nas outras, na ponta da tampa.
  const sp = look.spoiler, high = rh < -0.5 * L, edge2 = high ? rh : -L + s.tail.round + 0.05, on = high ? bag : tail;
  if (sp === 1 || sp === 2) {
    let half = high ? info.railX(rh) - 0.03 : boot.half(at(0, edge2));
    while (half > 0.3 && at(half, edge2 + 0.05) < at(0, edge2 + 0.05) - 0.1) half -= 0.02;
    const duck = sp === 2;
    put(on, duck ? 'paint' : 'carbon', high
      ? lip(info, half, { front: rh + 0.2, base: rh + 0.06, root: rh + 0.01, tip: rh - (duck ? 0.14 : 0.11) }, duck ? 0.065 : 0.022)
      : lip(info, half, { front: edge2 + (duck ? 0.2 : 0.11), base: edge2 + 0.03, root: edge2 - 0.02, tip: edge2 - (duck ? 0.07 : 0.03) }, duck ? 0.115 : 0.045));
  }
  if (sp === 3 || sp === 4 || sp === 6) {
    // A asa fica um pouco atrás do pé das hastes, e cada haste desce até encostar na lataria.
    const foot = high ? rh + 0.09 : edge2 + 0.13, f = high ? rh - 0.06 : edge2 + 0.02, px = Math.min(0.4, (high ? info.railX(rh) : W * s.tailW) * 0.62), y = Math.max(at(0, f), at(px, foot)) + (high ? 0.22 : sp === 6 ? 0.34 : 0.3), span = W * (high ? 1.6 : 1.8);
    put(on, 'carbon', wing(span, 0.3, 0.032, sp === 6 ? -0.03 : 0), 0, y, -f, -0.1);
    if (sp === 4) put(on, 'carbon', wing(span, 0.19, 0.022), 0, y - 0.13, -f + 0.03, -0.14);
    both((q) => {
      put(on, sp === 4 ? 'accent' : 'carbon', bevelBox(0.014, sp === 4 ? 0.27 : 0.17, 0.36, 0.005), (q * span) / 2, y - (sp === 4 ? 0.06 : 0.01), -f);
      if (sp === 6) put(on, 'metal', tube([[q * px, at(px, foot + 0.14) - 0.02, -foot - 0.14], [q * px, y - 0.02, -f - 0.26], [q * px, y + 0.1, -f - 0.13], [q * px, y + 0.085, -f - 0.02], [q * px, y + 0.005, -f + 0.02]], 0.018, 28, 8));
      else put(on, 'metal', strut(q * px, [foot, at(px, foot) - 0.025], [f + 0.02, y - 0.005], 0.17, 0.1, 0.014));
      if (sp !== 6) put(on, 'metal', bevelBox(0.07, 0.014, 0.2, 0.004), q * px, at(px, foot) + 0.002, -foot, Math.atan2(at(px, foot - 0.08) - at(px, foot + 0.08), 0.16) * -1);
    });
  }
  if (sp === 5) {
    // Barbatana: a base acompanha a lataria inteira, do teto até a traseira.
    const a = high ? Math.min(fh - 0.1, rh + 0.62) : Math.min(rh + 0.2, boot.front - 0.01), b = high ? rh + 0.05 : -L + s.tail.round + 0.1, n = 26, fin = new Path2(), low: [number, number][] = [];
    for (let i = 0; i <= n; i++) { const f = a + ((b - a) * i) / n; low.push([-f, at(0, f)]); }
    fin.moveTo(low[0][0], low[0][1] - 0.02);
    for (let i = 1; i <= n; i++) { const t = i / n, [z, y] = low[i]; fin.lineTo(z + 0.05 * t, y + (high ? 0.17 : 0.27) * Math.min(1, t * 1.15) ** 1.35); }
    for (let i = n; i >= 0; i--) fin.lineTo(low[i][0] - (i === n ? 0.05 : 0), low[i][1] - 0.02);
    fin.closePath();
    put(on, 'paint', new ExtrudeGeometry(fin, { depth: 0.014, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 2 }).translate(0, 0, -0.007).rotateY(-Math.PI / 2));
  }

  // Capô: as peças são medidas a partir do meio dele. Na van, que não tem capô, o mesmo conjunto vai em pé na frente.
  const short = fc > L - 0.5, hf = (fc + L) / 2 - 0.1, slope = -Math.atan2(top(hf - 0.2) - top(hf + 0.2), 0.4);
  const vy = (info.sillY(L) + info.beltY(L - 0.3)) / 2 + 0.16, lean = Math.atan2(info.noseF(0, vy - 0.1) - info.noseF(0, vy + 0.1), 0.2);
  const hood = (mat: PartMat, g: BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0) => {
    if (!short) { put(bag, mat, g, x, top(hf) + y, -hf + z, slope + rx, ry); return; }
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    put(bag, mat, g.translate(x, y, z).rotateY(Math.PI), 0, vy, -info.noseF(0, vy), lean - Math.PI / 2);
  };
  if (look.hood === 1) both((q) => {
    for (let i = 0; i < 4; i++) {
      if (!short) { hood('dark', bevelBox(0.2, 0.012, 0.028, 0.004), q * W * 0.36, 0.004, (i - 1.5) * 0.065, 0.3, q * 0.25); continue; }
      const x = W * 0.26, y = vy + 0.04 + (i - 1.5) * 0.05;
      put(bag, 'dark', bevelBox(0.2, 0.022, 0.03, 0.005), q * x, y, -face(1, x, y) - 0.004, 0, q * -Math.atan2(face(1, x - 0.08, y) - face(1, x + 0.08, y), 0.16));
    }
  });
  if (look.hood === 2) {
    const k = short ? 0.62 : 1;
    hood('paint', new SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.24 * k, 0.12, 0.42 * k), 0, -0.01, 0.05 * k); hood('dark', bevelBox(0.3 * k, 0.06, 0.04, 0.015), 0, 0.042, -0.27 * k);
  }
  if (look.hood === 3) {
    hood('metal', bevelBox(0.34, 0.16, 0.42, 0.03), 0, 0.06, 0.06);
    for (let i = 0; i < 6; i++) hood('chrome', bevelBox(0.36, 0.02, 0.026, 0.006), 0, 0.15, 0.06 + (i - 2.5) * 0.06);
    both((q) => hood('chrome', new CylinderGeometry(0.05, 0.05, 0.05, 20), q * 0.1, 0.08, -0.17, Math.PI / 2));
    hood('dark', bevelBox(0.32, 0.1, 0.26, 0.03), 0, 0.22, 0.04, -0.1); hood('red', bevelBox(0.26, 0.05, 0.02, 0.008), 0, 0.225, -0.095, -0.1);
  }
  if (look.hood === 4) {
    // Faróis numa barra: sobre a ponta do capô ou, na van, em pé na frente
    const f = L - 0.42, base = short ? vy : at(0.3, f), y = short ? vy + 0.02 : base + 0.092, z = (x: number) => (short ? -info.noseF(x, y) - 0.05 : -f);
    put(bag, 'dark', bevelBox(0.72, 0.022, 0.05, 0.006), 0, short ? y - 0.07 : base + 0.014, short ? -info.noseF(0.2, y - 0.07) - 0.01 : -f);
    for (const q of [-1.5, -0.5, 0.5, 1.5]) {
      const x = q * 0.2;
      if (!short) put(bag, 'dark', bevelBox(0.02, Math.max(0.03, y - at(x, f) + 0.02), 0.03, 0.004), x, (y + at(x, f)) / 2 - 0.01, -f);
      put(bag, 'dark', new CylinderGeometry(0.075, 0.055, short ? 0.12 : 0.08, 20), x, y, z(x), Math.PI / 2);
      put(bag, 'amber', new CircleGeometry(0.062, 20), x, y, z(x) - (short ? 0.062 : 0.042), 0, Math.PI);
    }
  }

  // Teto
  const ry = s.H, roofF = (fh + rh) / 2, rl = Math.max(0.5, fh - rh), rx = info.railX(roofF);
  if (look.roof === 1 || look.roof === 5 || look.roof === 6) {
    both((q) => {
      const x = rx * 0.86, a = roofF + rl * 0.44, b = roofF - rl * 0.44;
      put(bag, 'metal', tube([[q * x, ry + 0.045, -a], [q * x, ry + 0.045, -b]], 0.014, 4, 8));
      for (const f of [a - 0.05, b + 0.05]) { const y = at(x, f); put(bag, 'metal', bevelBox(0.026, Math.max(0.03, ry + 0.05 - y + 0.015), 0.05, 0.005), q * x, (ry + 0.05 + y - 0.015) / 2, -f); put(bag, 'dark', bevelBox(0.05, 0.014, 0.09, 0.004), q * x, y + 0.003, -f); }
    });
    for (const q of [-0.28, 0.28]) put(bag, 'metal', bevelBox(rx * 1.9, 0.02, 0.045, 0.008), 0, ry + 0.05, -(roofF + q * rl));
  }
  if (look.roof === 5) {
    const len = Math.min(2.1, rl + 0.7), y = ry + 0.073;
    both((q) => put(bag, 'wood', bevelBox(0.045, 0.03, len, 0.006), q * 0.2, y, -roofF));
    for (let i = 0; i < 8; i++) put(bag, 'wood', bevelBox(0.38, 0.024, 0.04, 0.006), 0, y, -roofF + (i / 7 - 0.5) * (len - 0.16));
    put(bag, 'red', bevelBox(0.44, 0.05, 0.012, 0.003), 0, y, -roofF + len / 2 + 0.004);
  }
  if (look.roof === 6) { put(bag, 'accent', new SphereGeometry(1, 32, 12).scale(0.25, 0.03, Math.min(1.1, rl * 0.5 + 0.45)), 0, ry + 0.086, -roofF); put(bag, 'dark', bevelBox(0.02, 0.1, 0.13, 0.006), 0, ry + 0.15, -roofF + Math.min(0.9, rl * 0.45 + 0.2), 0.3); }
  if (look.roof === 2) { const f = fh - 0.16; put(bag, 'paint', new SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.2, 0.13, 0.38), 0, at(0, f - 0.14) - 0.02, -f + 0.14); put(bag, 'dark', bevelBox(0.25, 0.075, 0.04, 0.02), 0, at(0, f + 0.12) + 0.035, -f - 0.17); }
  if (look.roof === 3) { put(bag, 'dark', bevelBox(rx * 1.7, 0.055, 0.07, 0.015), 0, ry + 0.045, -fh + 0.08); for (let i = 0; i < 9; i++) put(bag, 'white', bevelBox(rx * 0.16, 0.036, 0.01, 0.003), (i / 8 - 0.5) * rx * 1.52, ry + 0.045, -fh + 0.042); both((q) => { const x = rx * 0.7, y = at(x, fh - 0.08); put(bag, 'dark', bevelBox(0.04, Math.max(0.04, ry + 0.04 - y + 0.015), 0.06, 0.01), q * x, (ry + 0.04 + y - 0.015) / 2, -fh + 0.08); }); }
  if (look.roof === 4) both((q) => { put(bag, 'dark', tube([[q * 0.3, at(0.3, rh + 0.1) - 0.01, -(rh + 0.1)], [q * 0.32, ry + 0.22, -(rh - 0.04)], [q * 0.35, ry + 0.52, -(rh - 0.26)]], 0.006, 12, 6)); put(bag, 'red', new SphereGeometry(0.014, 10, 8), q * 0.35, ry + 0.52, -(rh - 0.26)); });
  return { bag, exhausts };
}

