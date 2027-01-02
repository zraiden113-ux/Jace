import {
  BufferAttribute, BufferGeometry, CapsuleGeometry, CatmullRomCurve3, CylinderGeometry, LatheGeometry, Matrix4, Shape as Path2, ExtrudeGeometry, SphereGeometry,
  TorusGeometry, TubeGeometry, Vector2, Vector3, CircleGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Look } from '../../game/look';
import type { BodyInfo } from './body';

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
/** Perfil de asa extrudado de lado a lado. */
function wing(span: number, chord: number, thick: number, arc = 0): BufferGeometry {
  const n = 14, m = 24, pos: number[] = [], idx: number[] = [];
  for (let j = 0; j <= m; j++) {
    const u = (j / m) * 2 - 1, x = (u * span) / 2, lift = -arc * u * u;
    for (let i = 0; i < n * 2; i++) {
      const t = i < n ? i / (n - 1) : 1 - (i - n) / (n - 1), up = i < n ? 1 : -0.25;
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
const tube = (points: [number, number, number][], r: number, seg = 20, sides = 8) => new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), seg, r, sides);

/** Peças soltas da carroceria, escolhidas na garagem. Frente é -z. */
/** `tail` separa o aerofólio, para ele subir junto com a tampa aberta. */
export function buildParts(info: BodyInfo, look: Look, detail: number, tail?: Bag): { bag: Bag; exhausts: Vector3[] } {
  const bag: Bag = new Map();
  tail ??= bag;
  const { shape: s } = info, { L, W } = s, [fc, fh, rh, rd] = s.cabin;
  const top = (f: number) => info.top(f);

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
    const z = -info.tailF(0, info.plate);
    put(bag, 'plate', bevelBox(0.4, 0.13, 0.008, 0.003), 0, info.plate, z + 0.004);
    put(bag, 'plateBand', bevelBox(0.4, 0.03, 0.01, 0.003), 0, info.plate + 0.05, z + 0.005);
    for (let i = 0; i < 7; i++) if (i !== 3) put(bag, 'dark', bevelBox(0.03, 0.055, 0.01, 0.003), (i - 3) * 0.05, info.plate - 0.018, z + 0.005);
  }

  // Projetores dos faróis
  for (const b of info.bulbs) both((q) => {
    const z = -b.f;
    if (b.rear) put(bag, 'red', new SphereGeometry(b.r, 14, 8).scale(1, 1, 0.3), q * b.x, b.y, z + 0.005);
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
  if (kit === 1) { strip(L + 0.5, a0, 0.05, 0.022, 0.012, 'dark'); strip(a1, a2, 0.05, 0.035, 0.012, 'paint'); strip(a3, -L - 0.5, 0.03, 0.022, 0.0, 'dark'); }
  if (kit === 2) {
    strip(L + 0.5, a0, 0.12, 0.014, 0.022, 'carbon'); strip(a1, a2, 0.09, 0.018, 0.02, 'carbon'); strip(a3, -L - 0.5, 0.05, 0.018, 0.0, 'carbon');
    both((q) => { for (const [dx, dy] of [[0.62, 0.3], [0.56, 0.42]]) put(bag, 'carbon', bevelBox(0.2, 0.01, 0.13, 0.004), q * (W * s.noseW * dx + 0.3), info.sillY(L) + dy * 0.45, -(info.noseF(W * 0.8, 0.4) - 0.02), 0.28, q * -0.3, q * 0.1); });
  }
  if (kit === 3) {
    const y = info.sillY(L) + 0.08;
    put(bag, 'metal', tube([[-W * 0.62, y, -L + 0.02], [-W * 0.55, y + 0.04, -L - 0.12], [0, y + 0.05, -L - 0.16], [W * 0.55, y + 0.04, -L - 0.12], [W * 0.62, y, -L + 0.02]], 0.034, 30, 10));
    both((q) => put(bag, 'metal', tube([[q * W * 0.34, y + 0.04, -L - 0.14], [q * W * 0.34, y + 0.26, -L - 0.13], [q * W * 0.3, y + 0.36, -L + 0.02]], 0.026, 12, 8)));
    both((q) => { put(bag, 'metal', tube([[q * (W + 0.03), info.sillY(0) - 0.02, -a1 + 0.05], [q * (W + 0.07), info.sillY(0) - 0.02, 0], [q * (W + 0.03), info.sillY(0) - 0.02, -a2 - 0.05]], 0.034, 16, 10)); put(bag, 'white', new SphereGeometry(0.055, 14, 10).scale(1, 1, 0.5), q * W * 0.22, y + 0.17, -L - 0.17); put(bag, 'dark', new CylinderGeometry(0.07, 0.05, 0.07, 16), q * W * 0.22, y + 0.17, -L - 0.13, Math.PI / 2); });
  }
  {
    const y = info.sillY(-L) + 0.02, n = kit === 2 ? 6 : 4;
    for (let i = 0; i < n; i++) put(bag, kit === 2 ? 'carbon' : 'dark', bevelBox(0.014, kit === 2 ? 0.15 : 0.09, kit === 2 ? 0.36 : 0.22, 0.004), (i / (n - 1) - 0.5) * W * 1.05, y, L - 0.06, -0.12);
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
  if (look.exhaust === 4) pipe(0, exY + 0.09, 0.17, 0.36);

  // Aerofólio
  const tf = Math.max(-L + 0.2, Math.min(rd - 0.05, -L + 0.34)), hatch = rd < -L + 0.5, ty = hatch ? s.H - 0.03 : top(tf), tz = hatch ? -(rh - 0.1) : -tf, tw = hatch ? info.railX(rh - 0.05) * 1.9 : W * s.tailW * 1.72;
  const sp = look.spoiler;
  if (sp === 1 || (sp === 2 && hatch)) put(tail, sp === 2 ? 'paint' : 'carbon', wing(tw, sp === 2 ? 0.3 : 0.2, 0.02, 0.02), 0, ty + 0.01, tz + (hatch ? 0.14 : 0.08), -0.06);
  else if (sp === 2) put(tail, 'paint', wing(tw, 0.32, 0.05, 0.03), 0, ty + 0.0, tz + 0.02, -0.34);
  if (sp === 3 || sp === 4 || sp === 6) {
    const h = sp === 6 ? 0.36 : 0.3, span = W * 1.84, y = ty + h, z = (hatch ? L - 0.24 : tz + 0.1), base = hatch ? ty - 0.05 : ty;
    put(tail, 'carbon', wing(span, 0.3, 0.032, sp === 6 ? -0.03 : 0), 0, y, z, -0.1);
    if (sp === 4) put(tail, 'carbon', wing(span, 0.2, 0.024), 0, y - 0.15, z + 0.03, -0.14);
    both((q) => {
      put(tail, sp === 4 ? 'accent' : 'carbon', bevelBox(0.014, sp === 4 ? 0.3 : 0.17, 0.36, 0.005), (q * span) / 2, y - (sp === 4 ? 0.06 : 0.01), z);
      if (sp === 6) put(tail, 'metal', tube([[q * 0.34, base - 0.02, z - 0.34], [q * 0.34, y + 0.06, z - 0.26], [q * 0.34, y + 0.13, z - 0.06], [q * 0.34, y + 0.03, z]], 0.018, 20, 8));
      else put(tail, 'metal', bevelBox(0.02, h + 0.06, 0.13, 0.006), q * 0.4, base + h / 2 - 0.02, z - 0.02, 0.14);
    });
  }
  if (sp === 5) {
    const fin = new Path2();
    const a = rh + 0.2, yA = s.H - 0.06, b = -L + 0.14, yB = top(-L + 0.14) - 0.03;
    fin.moveTo(-a, yA); fin.quadraticCurveTo(-(a + b) / 2, s.H + 0.1, -b, s.H + 0.02); fin.lineTo(-b + 0.03, yB); fin.lineTo(-rd, top(rd) - 0.04); fin.closePath();
    const g = new ExtrudeGeometry(fin, { depth: 0.014, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 20 }).translate(0, 0, -0.007).rotateY(-Math.PI / 2);
    put(tail, 'paint', g);
  }

  // Capô
  const hf = (fc + L) / 2 - 0.1, hy = top(hf), slope = Math.atan2(top(hf - 0.2) - top(hf + 0.2), 0.4), short = fc > L - 0.5;
  if (!short) {
    if (look.hood === 1) both((q) => { for (let i = 0; i < 4; i++) put(bag, 'dark', bevelBox(0.2, 0.012, 0.028, 0.004), q * W * 0.36, hy + 0.004, -hf + (i - 1.5) * 0.065, slope + 0.3, q * 0.25); });
    if (look.hood === 2) { put(bag, 'paint', new SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.24, 0.12, 0.42), 0, hy - 0.01, -hf + 0.05, slope); put(bag, 'dark', bevelBox(0.3, 0.06, 0.04, 0.015), 0, hy + 0.042, -hf - 0.27, slope); }
    if (look.hood === 3) {
      put(bag, 'metal', bevelBox(0.34, 0.16, 0.42, 0.03), 0, hy + 0.06, -hf + 0.06, slope);
      for (let i = 0; i < 6; i++) put(bag, 'chrome', bevelBox(0.36, 0.02, 0.026, 0.006), 0, hy + 0.15, -hf + 0.06 + (i - 2.5) * 0.06, slope);
      both((q) => put(bag, 'chrome', new CylinderGeometry(0.05, 0.05, 0.05, 20), q * 0.1, hy + 0.08, -hf - 0.17, Math.PI / 2));
      put(bag, 'dark', bevelBox(0.32, 0.1, 0.26, 0.03), 0, hy + 0.22, -hf + 0.04, slope - 0.1); put(bag, 'red', bevelBox(0.26, 0.05, 0.02, 0.008), 0, hy + 0.225, -hf - 0.095, slope - 0.1);
    }
    if (look.hood === 4) { const f = L - 0.42; for (const q of [-1.5, -0.5, 0.5, 1.5]) { const y = top(f) + 0.07; put(bag, 'dark', new CylinderGeometry(0.075, 0.055, 0.08, 20), q * 0.2, y, -f, Math.PI / 2); put(bag, 'amber', new CircleGeometry(0.062, 20), q * 0.2, y, -f - 0.042, 0, Math.PI); } }
  }

  // Teto
  const ry = s.H, roofF = (fh + rh) / 2, rl = Math.max(0.5, fh - rh), rx = info.railX(roofF);
  if (look.roof === 1 || look.roof === 5 || look.roof === 6) {
    both((q) => { put(bag, 'metal', tube([[q * rx * 0.93, ry - 0.06, -(roofF + rl * 0.46)], [q * rx * 0.93, ry + 0.045, -(roofF + rl * 0.38)], [q * rx * 0.93, ry + 0.045, -(roofF - rl * 0.38)], [q * rx * 0.93, ry - 0.06, -(roofF - rl * 0.46)]], 0.014, 24, 8)); });
    for (const q of [-0.28, 0.28]) put(bag, 'metal', bevelBox(rx * 1.9, 0.02, 0.045, 0.008), 0, ry + 0.05, -(roofF + q * rl));
  }
  if (look.roof === 5) {
    const len = Math.min(2.1, rl + 0.7), y = ry + 0.085;
    both((q) => put(bag, 'wood', bevelBox(0.045, 0.03, len, 0.006), q * 0.2, y, -roofF));
    for (let i = 0; i < 8; i++) put(bag, 'wood', bevelBox(0.38, 0.024, 0.04, 0.006), 0, y, -roofF + (i / 7 - 0.5) * (len - 0.16));
    put(bag, 'red', bevelBox(0.3, 0.05, 0.01, 0.003), 0, y - 0.04, -roofF + len / 2 + 0.01);
  }
  if (look.roof === 6) { put(bag, 'accent', new SphereGeometry(1, 32, 12).scale(0.25, 0.03, Math.min(1.1, rl * 0.5 + 0.45)), 0, ry + 0.095, -roofF); put(bag, 'dark', bevelBox(0.02, 0.1, 0.13, 0.006), 0, ry + 0.15, -roofF + Math.min(0.9, rl * 0.45 + 0.2), 0.3); }
  if (look.roof === 2) { const f = fh - 0.16; put(bag, 'paint', new SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.2, 0.13, 0.38), 0, ry - 0.02, -f + 0.14); put(bag, 'dark', bevelBox(0.25, 0.075, 0.04, 0.02), 0, ry + 0.035, -f - 0.17); }
  if (look.roof === 3) { put(bag, 'dark', bevelBox(rx * 1.7, 0.055, 0.07, 0.015), 0, ry + 0.045, -fh + 0.08); for (let i = 0; i < 9; i++) put(bag, 'white', bevelBox(rx * 0.16, 0.036, 0.01, 0.003), (i / 8 - 0.5) * rx * 1.52, ry + 0.045, -fh + 0.042); both((q) => put(bag, 'dark', bevelBox(0.04, 0.05, 0.06, 0.01), q * rx * 0.7, ry + 0.005, -fh + 0.08)); }
  if (look.roof === 4) both((q) => { put(bag, 'dark', tube([[q * 0.3, ry - 0.04, -(rh + 0.1)], [q * 0.32, ry + 0.22, -(rh - 0.04)], [q * 0.35, ry + 0.52, -(rh - 0.26)]], 0.006, 12, 6)); put(bag, 'red', new SphereGeometry(0.014, 10, 8), q * 0.35, ry + 0.52, -(rh - 0.26)); });
  return { bag, exhausts };
}

