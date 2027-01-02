import type { Knot } from './track';

/**
 * Transforma cantos (x, z, altura, raio da curva, giro extra) em pontos de controle: retas ligadas por arcos, um ponto
 * a cada 34 m. A spline da pista arredonda as passagens entre reta e curva.
 */
export function design(...corners: number[][]): Knot[] {
  const n = corners.length;
  const marks: Required<Omit<Knot, 'w'>>[] = [];
  for (let i = 0; i < n; i++) {
    const [ax, az] = corners[(i + n - 1) % n], [bx, bz, y, r = 0, roll = 0] = corners[i], [cx, cz] = corners[(i + 1) % n];
    const la = Math.hypot(bx - ax, bz - az), lc = Math.hypot(cx - bx, cz - bz);
    const u = [(bx - ax) / la, (bz - az) / la], w = [(cx - bx) / lc, (cz - bz) / lc];
    const turn = Math.atan2(u[0] * w[1] - u[1] * w[0], u[0] * w[0] + u[1] * w[1]);
    if (r === 0 || Math.abs(turn) < 0.02) {
      marks.push({ x: bx, z: bz, y, roll });
      continue;
    }
    const cut = r * Math.tan(Math.abs(turn) / 2), side = Math.sign(turn), steps = Math.max(2, Math.ceil((Math.abs(turn) * r) / 9));
    if (cut > Math.min(la, lc)) throw new Error(`A curva ${i} não cabe: precisa de ${Math.round(cut)} m`);
    for (let k = 0; k <= steps; k++) {
      const a = (Math.abs(turn) * k) / steps;
      const along = Math.sin(a) * r - cut, out = (1 - Math.cos(a)) * r * side;
      marks.push({ x: bx + u[0] * along - u[1] * out, z: bz + u[1] * along + u[0] * out, y, roll });
    }
  }
  const at = [0];
  for (let i = 1; i <= marks.length; i++) {
    const a = marks[i - 1], b = marks[i % marks.length];
    at.push(at[i - 1] + Math.hypot(b.x - a.x, b.z - a.z));
  }
  const total = at[marks.length], count = Math.round(total / 34), last = corners[n - 1][4] ?? 0;
  const knots: Required<Omit<Knot, 'w'>>[] = [];
  for (let i = 0, j = 0; i < count; i++) {
    const s = (i * total) / count;
    while (at[j + 1] < s) j++;
    const a = marks[j], b = marks[(j + 1) % marks.length], f = (s - at[j]) / Math.max(1e-6, at[j + 1] - at[j]);
    const rollB = j + 1 === marks.length ? last : b.roll;
    knots.push({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, y: a.y + (b.y - a.y) * f, roll: a.roll + (rollB - a.roll) * f });
  }
  ease(knots, 'y', 2, 0);
  ease(knots, 'roll', 1, last);
  return knots;
}

/** Subidas e giros suaves: cada ponto vira a média dos vizinhos. */
function ease(knots: Required<Omit<Knot, 'w'>>[], key: 'y' | 'roll', reach: number, around: number): void {
  const n = knots.length;
  for (let pass = 0; pass < 2; pass++) {
    const old = knots.map((k) => k[key]);
    knots.forEach((k, i) => {
      let sum = 0;
      for (let d = -reach; d <= reach; d++) sum += old[(i + d + n) % n] + Math.floor((i + d) / n) * around;
      k[key] = sum / (reach * 2 + 1);
    });
  }
}
