import { driftLevel, speedOf, type Body, type Input } from './car';
import type { Tuning } from './cars';
import { clamp, rng } from './math';
import type { Track } from './track';

export type Level = 0 | 1 | 2;
export const LEVEL_NAMES = ['Fácil', 'Médio', 'Difícil'];

/** Dirige pelo mesmo `Input` de uma pessoa, sem atalho na física. */
export class Bot {
  private readonly rand: () => number;
  private readonly lane: number;
  private wander = 0;
  private fireIn = 0;
  private stuck = 0;
  constructor(seed: number, private readonly level: Level) {
    this.rand = rng(seed * 7919 + 13);
    this.lane = this.rand() * 2 - 1;
  }

  think(b: Body, car: Tuning, track: Track, hasItem: boolean, rivals: readonly Body[], lead: number, dt: number, out: Input): Input {
    const v = Math.max(8, speedOf(b));
    const skill = [0.8, 0.92, 1.02][this.level];
    // Quem está muito na frente alivia um pouco, e quem ficou para trás aperta.
    const pace = skill * clamp(1 - lead * 0.00022, 0.93, 1.06);
    this.wander += (this.rand() - 0.5) * dt * 1.2;
    this.wander = clamp(this.wander, -1, 1);

    const look = 10 + v * 0.3;
    const half = track.halfAt(b.s + look) - 3;
    let goal = track.lineAt(b.s + look) + (this.lane * 2.4 + this.wander * 2) * (this.level === 2 ? 0.6 : 1);
    const here = ((b.s % track.length) + track.length) % track.length;
    for (const pad of track.pads) {
      const d = pad.s - here;
      if (d > 4 && d < 90 && Math.abs(pad.x - goal) < 9) goal = pad.x;
    }
    if (!hasItem)
      for (const box of track.boxes) {
        const d = box.s - here;
        if (d > 4 && d < 70 && Math.abs(box.x - b.x) < 3.6) goal = box.x;
      }
    for (const r of rivals) {
      const d = r.s - b.s;
      if (r !== b && d > 0 && d < 24 && Math.abs(r.x - b.x) < 2.8 && r.vs < b.vs + 2) goal += r.x > b.x ? -4 : 4;
    }
    goal = clamp(goal, -half, half);

    // Mira num ponto adiante, na curvatura da pista, e soma o giro que a própria curva pede.
    const kappa = track.kappaAt(b.s + v * 0.14);
    const drift = Math.atan2(b.vx, Math.max(10, b.vs));
    const aim = Math.atan2(goal - b.x, look);
    const want = kappa * v * 0.78 + (aim - drift) * 2.5 + (aim - b.psi) * 0.9;
    const agility = car.turn * 0.95;
    out.steer = clamp(want / agility, -1, 1);

    const safe = Math.min(track.lineSpeedAt(b.s + v * 0.12), track.lineSpeedAt(b.s + v * 0.3)) * pace * (car.turn / 1.1);
    out.throttle = v < safe ? clamp(pace * 0.99, 0, 1) : 0;
    out.brake = v > safe + 7 ? clamp((v - safe) / 24, 0, 1) : 0;
    const tight = Math.abs(want) > agility * 1.12 && v > 48 && this.level > 0;
    out.drift = b.drift !== 0 ? Math.sign(want) === b.drift && (Math.abs(want) > agility * 0.45 || driftLevel(b.charge) === 0 && b.charge > 0.3) : tight;

    this.stuck = v < 12 ? this.stuck + dt : 0;
    if (this.stuck > 1.2) out.steer = -Math.sign(b.x || 1);

    if (!hasItem) this.fireIn = 1 + this.rand() * 3.5;
    else this.fireIn -= dt;
    out.fire = hasItem && this.fireIn <= 0;
    return out;
  }
}
