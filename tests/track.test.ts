import { describe, expect, it } from 'vitest';
import { CIRCUITS, trackOf } from '../src/sim/tracks';

describe.each(CIRCUITS.map((c, i) => [c.name, i] as const))('%s', (_, i) => {
  const t = trackOf(i);
  it('tem tamanho e curvas jogáveis', () => {
    const tight = 1 / Math.max(...t.kappa.map(Math.abs));
    const slow = Math.min(...t.lineSpeed);
    console.log(CIRCUITS[i].name, Math.round(t.length), 'm  raio', Math.round(tight), 'linha mais lenta', Math.round(slow));
    expect(t.length).toBeGreaterThan(2600);
    expect(tight).toBeGreaterThan(t.spec.half * 2.2);
  });
  it('fecha sem emenda', () => {
    const n = t.count - 1;
    for (const a of [t.t, t.r, t.u]) for (let c = 0; c < 3; c++) expect(Math.abs(a[c] - a[n * 3 + c])).toBeLessThan(0.08);
  });
  it('não passa por dentro de si mesma', () => {
    for (let a = 0; a < t.count; a += 3)
      for (let b = a + 60; b < t.count; b += 3) {
        if (t.count - b + a < 60) continue;
        const d = Math.hypot(t.p[a * 3] - t.p[b * 3], t.p[a * 3 + 2] - t.p[b * 3 + 2]);
        const dy = Math.abs(t.p[a * 3 + 1] - t.p[b * 3 + 1]);
        if (d < t.spec.half * 2 + 8) expect(dy).toBeGreaterThan(14);
      }
  });
  it('tem turbinas e caixas dentro da pista', () => {
    expect(t.pads.length).toBeGreaterThan(4);
    for (const q of [...t.pads, ...t.boxes]) expect(Math.abs(q.x)).toBeLessThan(t.halfAt(q.s) - 2);
  });
});
