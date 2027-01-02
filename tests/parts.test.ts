import { Matrix4, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { CARS } from '../src/sim/cars';
import { EXHAUSTS, factoryLook, HOODS, KITS, ROOFS, SOUNDS, SPOILERS, type Look } from '../src/game/look';
import { buildBody } from '../src/three/car/body';
import { bootOf } from '../src/three/car/boot';
import { buildBoom, cutLid } from '../src/three/car/boom';
import { buildParts, type Bag } from '../src/three/car/parts';
import { SHAPES } from '../src/three/car/shapes';

// O carro inteiro numa caixa de quadradinhos de 1,4 cm
const CELL = 0.014, NX = 300, NY = 220, NZ = 480;
const key = (x: number, y: number, z: number) => ((Math.round(x / CELL) + NX / 2) * NY + Math.round(y / CELL) + 10) * NZ + Math.round(z / CELL) + NZ / 2;
const a = new Vector3(), b = new Vector3(), c = new Vector3(), p = new Vector3();
/** Pontos espalhados pela superfície, a menos de um quadradinho um do outro. */
function each(g: BufferGeometry, fn: (p: Vector3) => void, m?: Matrix4): void {
  const q = g.attributes.position, n = g.index ? g.index.count : q.count, at = (i: number) => (g.index ? g.index.getX(i) : i);
  for (let i = 0; i < n; i += 3) {
    [a, b, c].forEach((v, k) => { v.fromBufferAttribute(q, at(i + k)); if (m) v.applyMatrix4(m); });
    const k = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / CELL));
    for (let u = 0; u <= k; u++) for (let v = 0; v <= k - u; v++) fn(p.set(0, 0, 0).addScaledVector(a, 1 - (u + v) / k).addScaledVector(b, u / k).addScaledVector(c, v / k));
  }
}
const cells = (g: BufferGeometry, m?: Matrix4) => { const s = new Set<number>(); each(g, (q) => s.add(key(q.x, q.y, q.z)), m); return s; };
/** Marca a peça e a vizinhança dela: quem cair numa marca está encostado. */
const mark = (grid: Uint8Array, s: Set<number>) => { for (const k of s) for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) grid[k + (x * NY + y) * NZ + z] = 1; };
const touches = (grid: Uint8Array, s: Set<number>) => { for (const k of s) if (grid[k]) return true; return false; };
const pieces = (bag: Bag) => [...bag].flatMap(([mat, list]) => list.map((g, i) => ({ name: `${mat} ${i}`, g })));

/** Cada rodada troca todas as peças de uma vez; juntas passam por todas as opções. */
const rounds = Array.from({ length: Math.max(SPOILERS.length, ROOFS.length) }, (_, i): Partial<Look> => ({ spoiler: i % SPOILERS.length, roof: i % ROOFS.length, hood: i % HOODS.length, kit: i % KITS.length, exhaust: i % EXHAUSTS.length }));

describe.each(CARS.map((car, i) => [car.name, i, car.id] as const))('%s', (_, index, id) => {
  const { parts, info } = buildBody(SHAPES[id], 0.6), body = new Uint8Array(NX * NY * NZ);
  for (const g of parts.values()) mark(body, cells(g));
  // Bancos, painel e piloto ficam dentro da cabine, fora desta conta.
  const inside = (g: BufferGeometry) => { g.computeBoundingBox(); const o = g.boundingBox!, [fc, , , rd] = info.shape.cabin; return o.min.z > -fc - 0.3 && o.max.z < -rd + 0.3 && Math.max(o.max.x, -o.min.x) < info.beltX(0) - 0.02 && o.min.y > 0.3 && o.max.y < info.height(0, -(o.min.z + o.max.z) / 2) - 0.03; };

  it('toda peça encosta na lataria ou em outra peça presa nela', () => {
    const loose: string[] = [];
    rounds.forEach((r) => {
      let rest = pieces(buildParts(info, { ...factoryLook(index), ...r }, 0.6).bag).filter((q) => !inside(q.g)).map((q) => ({ ...q, s: cells(q.g) }));
      const grid = body.slice();
      for (let n = -1; n !== rest.length;) { n = rest.length; rest = rest.filter((q) => { const t = touches(grid, q.s); if (t) mark(grid, q.s); return !t; }); }
      loose.push(...rest.map((q) => { q.g.computeBoundingBox(); const m = q.g.boundingBox!.getCenter(new Vector3()); return `${JSON.stringify(r)}: ${q.name} em ${m.toArray().map((v) => v.toFixed(2))}`; }));
    });
    expect(loose).toEqual([]);
  });

  it('o som cabe no porta-malas e a tampa aberta não bate em nada', () => {
    const boot = bootOf(info), open = new Matrix4().makeTranslation(boot.hinge).multiply(new Matrix4().makeRotationX(-boot.open)).multiply(new Matrix4().makeTranslation(boot.hinge.clone().negate())), bad: string[] = [];
    const cut = [...parts.values()].map((g) => cutLid(g, info)), lid = new Set<number>();
    for (const q of cut) if (q.lid) for (const k of cells(q.lid, open)) lid.add(k);
    const area = (g: BufferGeometry | null) => { let s = 0; if (g) { const q = g.attributes.position, n = g.index ? g.index.count : q.count; for (let i = 0; i < n; i += 3) { [a, b, c].forEach((v, k) => v.fromBufferAttribute(q, g.index ? g.index.getX(i + k) : i + k)); s += b.sub(a).cross(c.sub(a)).length() / 2; } } return s; };
    [...parts.values()].forEach((g, i) => expect(area(cut[i].lid) + area(cut[i].rest)).toBeCloseTo(area(g), 3));
    for (let style = 1; style < SOUNDS.length; style++) for (const { name, g } of pieces(buildBoom(style, info).bag)) { let hits = 0; each(g, (q) => { if (q.z > boot.hinge.z + 0.1 && lid.has(key(q.x, q.y, q.z))) hits++; }); if (hits) bad.push(`som ${style}: ${name} na tampa (${hits})`); }
    for (let spoiler = 1; spoiler < SPOILERS.length; spoiler++) {
      const tail: Bag = new Map(), { bag } = buildParts(info, { ...factoryLook(index), spoiler, roof: 0 }, 0.6, tail);
      for (const { name, g } of pieces(bag)) { let hits = 0; each(g, (q) => { if (q.y > boot.floor + 0.2 && q.z > boot.hinge.z + 0.1 && lid.has(key(q.x, q.y, q.z))) hits++; }); if (hits) bad.push(`aerofólio ${spoiler}: ${name} na tampa (${hits})`); }
    }
    expect(bad).toEqual([]);
  });
});
