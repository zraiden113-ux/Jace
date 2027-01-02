import { describe, expect, it } from 'vitest';
import { CARS } from '../src/sim/cars';
import { DT, Race, type Entry } from '../src/sim/race';
import { CIRCUITS, trackOf } from '../src/sim/tracks';
import type { Level } from '../src/sim/bot';

const grid = (n: number, first = 0): Entry[] => Array.from({ length: n }, (_, i) => ({ seat: i, name: 'B' + i, car: (first + i) % CARS.length, bot: true, mine: true }));
function run(track: number, level: Level, n = 6, first = 0) {
  const race = new Race(trackOf(track), 3, grid(n, first), level, 5, true);
  const count: Record<string, number> = {};
  let steps = 0, drift = 0, slow = 0;
  while (!race.over && race.time < 400) {
    race.step(DT);
    steps++;
    for (const r of race.racers) {
      if (!Number.isFinite(r.body.s + r.body.x + r.body.psi)) throw new Error('NaN');
      if (r.body.drift) drift++;
      if (race.time > 8 && r.body.vs < 30) slow++;
    }
    for (const e of race.events) count[e.type] = (count[e.type] ?? 0) + 1;
    race.events.length = 0;
  }
  return { race, count, drift: drift / steps / n, slow: slow / steps / n };
}

describe.each(CIRCUITS.map((c, i) => [c.name, i] as const))('bots em %s', (name, i) => {
  it.each([0, 1, 2] as Level[])('terminam no nível %i', (level) => {
    const { race, count, drift, slow } = run(i, level, 6, i * 3);
    const o = race.order();
    console.log(name, level, o.map((r) => r.time.toFixed(1)).join(' '), 'volta', Math.min(...o.map((r) => r.best)).toFixed(1), 'deriva', drift.toFixed(2), 'lento', slow.toFixed(3), JSON.stringify(count));
    expect(o.every((r) => r.time > 0)).toBe(true);
    expect(slow).toBeLessThan(0.06);
  });
});

it('todos os carros somam os mesmos pontos', () => {
  for (const c of CARS) expect([c.name, Object.values(c.stats).reduce((a, b) => a + b, 0)]).toEqual([c.name, 30]);
});
