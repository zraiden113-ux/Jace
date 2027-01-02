import { clamp } from '../sim/math';
import type { Racer } from '../sim/race';
import type { Track } from '../sim/track';
import type { Snapshot } from './wire';

/** Até quanto adivinhar o futuro de quem parou de mandar notícia. */
const GUESS = 0.45;

/**
 * Carro de outra pessoa. Em vez de mostrar o passado, calcula onde ele está agora: no eixo da pista, seguir reto já é
 * fazer a curva. Quando chega notícia nova, a diferença não vira salto: some aos poucos, e nunca rápido o bastante para
 * o carro andar para trás na tela.
 */
export class Remote {
  private last: Snapshot | null = null;
  private es = 0;
  private ex = 0;
  private epsi = 0;
  private shown = false;

  constructor(readonly racer: Racer, private readonly track: Track) {}

  /** Segundos desde a última notícia, para a interface avisar de conexão ruim. */
  silence(now: number): number { return this.last ? now - this.last.time : 0; }

  private guess(q: Snapshot, now: number): { s: number; x: number; psi: number; vs: number; vx: number } {
    const age = clamp(now - q.time, 0, GUESS), fade = (1 - Math.exp(-3 * age)) / 3;
    const kappa = this.track.kappaAt(q.s), x = q.x + q.vx * fade, lim = this.track.halfAt(q.s) - this.racer.tuning.halfWidth - 0.35;
    return { s: q.s + (q.vs * age) / Math.max(0.5, 1 - kappa * q.x), x: clamp(x, -lim, lim), psi: q.psi * Math.exp(-1.2 * age), vs: q.vs, vx: q.vx * Math.exp(-3 * age) };
  }

  receive(q: Snapshot, now: number): void {
    // Pacote atrasado: já existe notícia mais nova.
    if (this.last && q.time <= this.last.time) return;
    const before = this.racer.body;
    this.last = q;
    const g = this.guess(q, now);
    if (!this.shown || Math.abs(before.s - g.s) > 45) { this.es = this.ex = this.epsi = 0; this.shown = true; }
    else { this.es = before.s - g.s; this.ex = before.x - g.x; this.epsi = before.psi - g.psi; }
  }

  step(now: number, dt: number): void {
    const q = this.last, { body: b, input } = this.racer;
    if (!q) return;
    const g = this.guess(q, now), silent = now - q.time > GUESS;
    const ease = 1 - Math.exp(-5 * dt), pull = Math.max(0.4, Math.abs(g.vs)) * 0.45 * dt;
    this.es -= clamp(this.es * ease, -pull, pull);
    this.ex -= clamp(this.ex * ease, -12 * dt, 12 * dt);
    this.epsi *= 1 - ease;
    const s = g.s + this.es;
    // Só recua se o dono mandou que está de ré.
    b.s = q.vs >= 0 ? Math.max(b.s, s) : s;
    b.x = g.x + this.ex; b.psi = g.psi + this.epsi;
    b.vs = silent ? 0 : g.vs; b.vx = silent ? 0 : g.vx; b.yaw = q.yaw;
    b.h += (q.h - b.h) * (1 - Math.exp(-14 * dt));
    const age = now - q.time, left = (v: number) => Math.max(0, v - age);
    b.boost = left(q.boost); b.stun = left(q.stun); b.dead = left(q.dead); b.shield = left(q.shield);
    b.drift = q.drift; b.charge = q.charge;
    input.steer = q.steer; input.throttle = q.throttle; input.brake = q.brake ? 1 : 0;
    this.racer.lap = Math.max(this.racer.lap, Math.floor(b.s / this.track.length) + 1);
  }
}
