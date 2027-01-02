import { BufferAttribute, BufferGeometry } from 'three';

/** Distância com sinal até a borda de uma região: negativa dentro. Recebe x, y, f (para a frente), v e a tampa. */
export type Field = (x: number, y: number, f: number, v: number, cap: number) => number;

const S = 8; // x, y, f, nx, ny, nf, v, cap

/** Triângulos soltos da metade direita do carro. `f` cresce para a frente; na malha final, frente é -z. */
export class Soup {
  data: number[] = [];

  get triangles(): number { return this.data.length / (S * 3); }

  push(other: Soup): this {
    for (let i = 0; i < other.data.length; i++) this.data.push(other.data[i]);
    return this;
  }

  /**
   * Recorta pela borda do campo. Os triângulos cortados são divididos exatamente nela, então a borda sai lisa seja qual
   * for a grade. `edges` traz os pares de vértices do corte.
   */
  carve(field: Field): { inside: Soup; outside: Soup; edges: number[] } {
    const inside = new Soup(), outside = new Soup(), edges: number[] = [], d = this.data;
    const dist = [0, 0, 0];
    for (let t = 0; t < d.length; t += S * 3) {
      let neg = 0;
      for (let k = 0; k < 3; k++) {
        const o = t + k * S;
        dist[k] = field(d[o], d[o + 1], d[o + 2], d[o + 6], d[o + 7]);
        if (dist[k] < 0) neg++;
      }
      if (neg === 0 || neg === 3) {
        const to = neg ? inside.data : outside.data;
        for (let i = 0; i < S * 3; i++) to.push(d[t + i]);
        continue;
      }
      // Gira para o vértice sozinho ficar em a.
      const lone = neg === 1 ? dist.findIndex((q) => q < 0) : dist.findIndex((q) => q >= 0);
      const a = t + lone * S, b = t + ((lone + 1) % 3) * S, c = t + ((lone + 2) % 3) * S;
      const da = dist[lone], ab = mix(d, a, b, da / (da - dist[(lone + 1) % 3])), ac = mix(d, a, c, da / (da - dist[(lone + 2) % 3]));
      const [one, two] = neg === 1 ? [inside.data, outside.data] : [outside.data, inside.data];
      add(one, d, a); one.push(...ab, ...ac);
      two.push(...ab); add(two, d, b); add(two, d, c);
      two.push(...ab); add(two, d, c); two.push(...ac);
      if (neg === 1) edges.push(...ab, ...ac); else edges.push(...ac, ...ab);
    }
    return { inside, outside, edges };
  }

  /**
   * Divide os triângulos perto das linhas do desenho até nenhuma aresta passar de `size`, para curvas pequenas saírem
   * redondas. `line` é a distância até a linha mais próxima; longe delas a malha fica como está.
   * Cada aresta decide sozinha se divide, então os vizinhos concordam e não sobra fresta.
   */
  refine(line: Field, size: number): this {
    const out: number[] = [], split = (p: number[], q: number[]): number[] | null => {
      const l = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      if (l <= size) return null;
      const m = mix([...p, ...q], 0, S, 0.5);
      return line(m[0], m[1], m[2], m[6], m[7]) < l / 2 ? m : null;
    };
    const walk = (a: number[], b: number[], c: number[]): void => {
      const ab = split(a, b), bc = split(b, c), ca = split(c, a), n = +!!ab + +!!bc + +!!ca;
      if (!n) { out.push(...a, ...b, ...c); return; }
      if (ab && bc && ca) { walk(a, ab, ca); walk(ab, b, bc); walk(ca, bc, c); walk(ab, bc, ca); return; }
      // Gira para a primeira aresta dividida ser a→b.
      if (!ab) { walk(b, c, a); return; }
      if (n === 1) { walk(a, ab, c); walk(ab, b, c); return; }
      if (bc) { walk(ab, b, bc); walk(a, ab, bc); walk(a, bc, c); return; }
      walk(a, ab, ca!); walk(ab, b, c); walk(ab, c, ca!);
    };
    const d = this.data;
    for (let t = 0; t < d.length; t += S * 3) {
      // Triângulo pequeno ou longe das linhas passa direto.
      const b = t + S, c = b + S, e = Math.max(Math.hypot(d[t] - d[b], d[t + 1] - d[b + 1], d[t + 2] - d[b + 2]), Math.hypot(d[b] - d[c], d[b + 1] - d[c + 1], d[b + 2] - d[c + 2]), Math.hypot(d[c] - d[t], d[c + 1] - d[t + 1], d[c + 2] - d[t + 2]));
      if (e <= size || line(d[t], d[t + 1], d[t + 2], d[t + 6], d[t + 7]) > e * 2) { for (let i = 0; i < S * 3; i++) out.push(d[t + i]); continue; }
      walk(d.slice(t, b), d.slice(b, c), d.slice(c, c + S));
    }
    this.data = out;
    return this;
  }

  /** Afunda (ou levanta, com valor negativo) ao longo da normal. */
  sink(depth: number): this {
    const d = this.data;
    for (let i = 0; i < d.length; i += S) {
      d[i] -= d[i + 3] * depth; d[i + 1] -= d[i + 4] * depth; d[i + 2] -= d[i + 5] * depth;
    }
    return this;
  }

  /** Parede entre a borda de um recorte e o fundo dele. */
  static wall(edges: number[], move: (p: number[]) => [number, number, number]): Soup {
    const out = new Soup();
    for (let i = 0; i < edges.length; i += S * 2) {
      const a = edges.slice(i, i + S), b = edges.slice(i + S, i + S * 2), a2 = move(a), b2 = move(b);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = a2[0] - a[0], wy = a2[1] - a[1], wz = a2[2] - a[2];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const V = (p: number[]) => [p[0], p[1], p[2], nx, ny, nz, 0, 0];
      out.data.push(...V(a), ...V(a2), ...V(b), ...V(b), ...V(a2), ...V(b2));
      out.data.push(...V(a), ...V(b), ...V(a2), ...V(b), ...V(b2), ...V(a2));
    }
    return out;
  }

  /** Malha final dos dois lados. Junta vértices iguais, para a placa de vídeo processar menos. */
  geometry(): BufferGeometry {
    const d = this.data, pos: number[] = [], nor: number[] = [], index: number[] = [], seen = new Map<string, number>();
    for (const side of [1, -1]) {
      for (let t = 0; t < d.length; t += S * 3)
        for (let k = 0; k < 3; k++) {
          // Trocar o sinal de f inverte a ordem dos vértices; o lado esquerdo inverte de novo.
          const o = t + (side === 1 ? [0, 2, 1][k] : k) * S;
          const x = d[o] * side, y = d[o + 1], z = -d[o + 2], nx = d[o + 3] * side, ny = d[o + 4], nz = -d[o + 5];
          const key = `${(x * 5e3) | 0},${(y * 5e3) | 0},${(z * 5e3) | 0},${(nx * 60) | 0},${(ny * 60) | 0},${(nz * 60) | 0}`;
          let at = seen.get(key);
          if (at === undefined) {
            at = pos.length / 3;
            pos.push(x, y, z);
            nor.push(nx, ny, nz);
            seen.set(key, at);
          }
          index.push(at);
        }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
    g.setIndex(index);
    return g;
  }
}

function mix(d: number[], a: number, b: number, t: number): number[] {
  const out = new Array<number>(S);
  for (let i = 0; i < S; i++) out[i] = d[a + i] + (d[b + i] - d[a + i]) * t;
  const l = Math.hypot(out[3], out[4], out[5]) || 1;
  out[3] /= l; out[4] /= l; out[5] /= l;
  return out;
}
function add(to: number[], d: number[], o: number): void {
  for (let i = 0; i < S; i++) to.push(d[o + i]);
}

/** Interpolação cúbica que não passa dos valores dados. */
export function curve(...keys: [number, number][]): (x: number) => number {
  const n = keys.length, xs = keys.map((k) => k[0]), ys = keys.map((k) => k[1]);
  const m = new Array<number>(n).fill(0), dy = (i: number) => (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  for (let i = 1; i < n - 1; i++) {
    const a = dy(i - 1), b = dy(i);
    m[i] = a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  }
  if (n > 1) { m[0] = dy(0); m[n - 1] = dy(n - 2); }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return ys[i] * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + ys[i + 1] * (3 * t2 - 2 * t3) + m[i + 1] * h * (t3 - t2);
  };
}

// Campos básicos
export const smax = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
};
export const box = (px: number, py: number, hx: number, hy: number, r: number) => {
  const x = Math.abs(px) - hx + r, y = Math.abs(py) - hy + r;
  return Math.hypot(Math.max(x, 0), Math.max(y, 0)) + Math.min(Math.max(x, y), 0) - r;
};
/** Polígono convexo ou côncavo com cantos arredondados por `r`. */
export function polygon(points: [number, number][], r = 0): (x: number, y: number) => number {
  const n = points.length;
  return (x, y) => {
    let d = Infinity, s = 1;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [ax, ay] = points[i], [bx, by] = points[j];
      const ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay;
      const t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey)));
      d = Math.min(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2);
      const c1 = y >= ay, c2 = y < by, c3 = ex * wy > ey * wx;
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
    }
    return s * Math.sqrt(d) - r;
  };
}
