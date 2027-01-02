import { Bot, type Level } from './bot';
import { idle, newBody, speedOf, stepBody, type Body, type Input } from './car';
import { tuningOf, type Tuning } from './cars';
import { clamp, lerp, mod, rng } from './math';
import { PAD_HALF_WIDTH, PAD_LENGTH, type Track } from './track';

export const DT = 1 / 120;
export const MAX_CARS = 8;
export type Item = 'turbo' | 'missil' | 'mina' | 'escudo' | 'pulso';
export const ITEMS: Item[] = ['turbo', 'missil', 'mina', 'escudo', 'pulso'];
export const BOX_RESPAWN = 4;
export const PULSE_RANGE = 75;
/** Segundos para os outros terminarem depois do primeiro. */
export const LAST_CALL = 40;

export interface Racer {
  seat: number;
  name: string;
  car: number;
  tuning: Tuning;
  bot: Bot | null;
  /** Quem calcula este carro: esta página ou outra. */
  mine: boolean;
  body: Body;
  input: Input;
  item: Item | null;
  rolling: number;
  /** Tempo de chegada, ou 0 enquanto corre. */
  time: number;
  gone: boolean;
  lap: number;
  lapStart: number;
  best: number;
  lastLap: number;
  lastPad: number;
  held: boolean;
  /** Última batida com outro carro, para não repetir o som. */
  bumped: number;
}

export interface Shot {
  id: number;
  kind: 'missil' | 'mina';
  seat: number;
  target: number;
  s: number;
  x: number;
  born: number;
}

/** O que acontece e precisa ser visto, ouvido ou contado para os outros. */
export type RaceEvent =
  | { type: 'take'; seat: number; box: number; item: Item }
  | { type: 'fire'; seat: number; item: Item; id: number; target: number; s: number; x: number; t: number }
  | { type: 'hit'; seat: number; by: number; id: number; blocked: boolean }
  | { type: 'finish'; seat: number; time: number; best: number }
  | { type: 'wall'; seat: number; power: number; side: number }
  | { type: 'bump'; seat: number; other: number; power: number }
  | { type: 'pad'; seat: number }
  | { type: 'drift'; seat: number; level: number }
  | { type: 'lap'; seat: number; lap: number; time: number; best: boolean }
  | { type: 'start'; seat: number; good: boolean };
/** Só estes vão pela rede. O resto cada página deduz do que vê. */
export const SHARED: ReadonlySet<RaceEvent['type']> = new Set(['take', 'fire', 'hit', 'finish']);

export interface Entry {
  seat: number;
  name: string;
  car: number;
  bot: boolean;
  mine: boolean;
}

/** De onde cada carro larga, em duas filas. */
export function gridSlot(seat: number): { s: number; x: number } {
  return { s: -9 - seat * 7.5, x: seat % 2 ? 4.6 : -4.6 };
}

export class Race {
  readonly racers: Racer[];
  readonly shots: Shot[] = [];
  readonly boxReady: number[];
  readonly events: RaceEvent[] = [];
  /** Segundos desde a largada. Negativo na contagem. */
  time: number;
  /** Quando a corrida acaba para quem não chegou. */
  deadline = Infinity;
  private shotId: number;
  private readonly rand: () => number;
  private readonly early = new Map<number, number>();

  constructor(readonly track: Track, readonly laps: number, entries: Entry[], level: Level, seed: number, readonly items: boolean, countdown = 4) {
    this.rand = rng(seed);
    this.time = -countdown;
    this.boxReady = track.boxes.map(() => -Infinity);
    this.shotId = Math.floor(this.rand() * 1000) * 1000;
    this.racers = entries.map((e) => {
      const body = newBody(), slot = gridSlot(e.seat);
      body.s = slot.s;
      body.x = slot.x;
      return {
        seat: e.seat, name: e.name, car: e.car, tuning: tuningOf(e.car), bot: e.bot ? new Bot(seed + e.seat, level) : null, mine: e.mine, body, input: idle(),
        item: null, rolling: 0, time: 0, gone: false, lap: 1, lapStart: 0, best: 0, lastLap: 0, lastPad: -1, held: false, bumped: -1,
      };
    });
  }

  get distance(): number { return this.laps * this.track.length; }
  bySeat(seat: number): Racer | undefined { return this.racers.find((r) => r.seat === seat); }

  /** Classificação do momento. */
  order(): Racer[] {
    return [...this.racers].sort((a, b) => (a.time || Infinity) - (b.time || Infinity) || b.body.s - a.body.s);
  }
  get over(): boolean {
    return this.time >= this.deadline || this.racers.every((r) => r.time > 0 || r.gone);
  }

  step(dt = DT): void {
    this.time += dt;
    const going = this.time >= 0;
    const mineLead = this.racers.reduce((m, r) => (r.bot ? m : Math.max(m, r.body.s)), -Infinity);
    const bodies = this.racers.map((r) => r.body);
    for (const r of this.racers) {
      if (!r.mine) continue;
      if (!going) { this.warmUp(r); continue; }
      if (r.bot) r.bot.think(r.body, r.tuning, this.track, r.item !== null && r.rolling <= 0, bodies, mineLead > -Infinity ? r.body.s - mineLead : 0, dt, r.input);
      this.launch(r);
      r.body.slip = clamp(r.body.slip + (this.drafting(r) ? dt * 1.6 : -dt * 2.5), 0, 1);
      const before = r.body.s;
      stepBody(r.body, r.input, r.tuning, this.track, dt, {
        onWall: (power, side) => this.events.push({ type: 'wall', seat: r.seat, power, side }),
        onPad: () => {},
        onDriftBoost: (level) => this.events.push({ type: 'drift', seat: r.seat, level }),
      });
      this.pads(r, before);
      if (this.items) this.itemsOf(r, before, dt);
      this.laps_(r, before, dt);
    }
    if (going) this.bumps();
    this.moveShots(dt);
  }

  /** Acelerar um instante antes do verde dá um empurrão; segurar cedo demais afoga o motor. */
  private warmUp(r: Racer): void {
    if (r.bot) return;
    if (r.input.throttle > 0.5) { if (!this.early.has(r.seat)) this.early.set(r.seat, this.time); }
    else this.early.delete(r.seat);
  }
  private launch(r: Racer): void {
    if (this.early.get(r.seat) === undefined) return;
    const at = this.early.get(r.seat)!;
    this.early.delete(r.seat);
    if (at > -1.05) { r.body.boost = 1.1; this.events.push({ type: 'start', seat: r.seat, good: true }); }
    else if (at < -2.4) { r.body.dead = 0.7; this.events.push({ type: 'start', seat: r.seat, good: false }); }
  }

  private drafting(r: Racer): boolean {
    return speedOf(r.body) > 60 && this.racers.some((o) => {
      const d = o.body.s - r.body.s;
      return o !== r && !o.gone && d > 5 && d < 32 && Math.abs(o.body.x - r.body.x) < 2.4;
    });
  }

  private pads(r: Racer, before: number): void {
    const b = r.body, L = this.track.length;
    this.track.pads.forEach((pad, i) => {
      const d = mod(b.s - pad.s, L), moved = b.s - before;
      if (d < PAD_LENGTH + moved && Math.abs(b.x - pad.x) < PAD_HALF_WIDTH + 0.5 && b.h < 0.9) {
        const id = Math.floor(b.s / L) * 1000 + i;
        if (r.lastPad === id) return;
        r.lastPad = id;
        b.boost = Math.max(b.boost, 1.05 * r.tuning.boost);
        this.events.push({ type: 'pad', seat: r.seat });
      }
    });
  }

  private itemsOf(r: Racer, before: number, dt: number): void {
    const b = r.body, L = this.track.length;
    r.rolling = Math.max(0, r.rolling - dt);
    if (!r.item && !r.time) {
      for (let i = 0; i < this.track.boxes.length; i++) {
        if (this.boxReady[i] > this.time) continue;
        const box = this.track.boxes[i], d = mod(b.s - box.s + 1.6, L);
        if (d < 3.2 + (b.s - before) && Math.abs(b.x - box.x) < 2.3) {
          const e: RaceEvent = { type: 'take', seat: r.seat, box: i, item: this.draw(r) };
          this.apply(e);
          this.events.push(e);
          break;
        }
      }
    }
    const fire = r.input.fire;
    if (fire && !r.held && r.item && r.rolling <= 0 && b.stun <= 0 && !r.time) {
      const e: RaceEvent = { type: 'fire', seat: r.seat, item: r.item, id: ++this.shotId * 10 + r.seat, target: this.targetOf(r), s: b.s, x: b.x, t: this.time };
      this.apply(e);
      this.events.push(e);
    }
    r.held = fire && !r.bot;
  }

  /** Quem está atrás recebe mais ataque e turbo; quem lidera, mais defesa. */
  private draw(r: Racer): Item {
    const order = this.order(), place = order.indexOf(r) / Math.max(1, order.length - 1);
    const weights = [lerp(1, 3.4, place), lerp(0.4, 2.6, place), lerp(2.6, 0.9, place), lerp(2.4, 0.9, place), lerp(0.2, 1.4, place)];
    let pick = this.rand() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < weights.length; i++) if ((pick -= weights[i]) <= 0) return ITEMS[i];
    return 'turbo';
  }
  private targetOf(r: Racer): number {
    let best = -1, gap = 420;
    for (const o of this.racers) {
      const d = o.body.s - r.body.s;
      if (o !== r && !o.time && !o.gone && d > 2 && d < gap) { gap = d; best = o.seat; }
    }
    return best;
  }

  /** Aplica um acontecimento, daqui ou da rede. */
  apply(e: RaceEvent): void {
    const r = this.bySeat(e.seat);
    if (!r) return;
    if (e.type === 'take') {
      if (this.track.boxes[e.box]) this.boxReady[e.box] = this.time + BOX_RESPAWN;
      r.item = e.item;
      r.rolling = 0.9;
    } else if (e.type === 'fire') {
      r.item = null;
      if (e.item === 'turbo') r.body.boost = Math.max(r.body.boost, 1.9 * r.tuning.boost);
      else if (e.item === 'escudo') r.body.shield = 7;
      else if (e.item === 'pulso') {
        for (const o of this.racers) {
          const d = o.body.s - r.body.s;
          if (o !== r && o.mine && !o.time && d > -18 && d < PULSE_RANGE) this.strike(o, r.seat, 0, true);
        }
      } else {
        const ahead = e.item === 'missil' ? 4.5 : -4.5;
        this.shots.push({ id: e.id, kind: e.item, seat: e.seat, target: e.target, s: e.s + ahead + (e.item === 'missil' ? Math.max(0, this.time - e.t) * 170 : 0), x: e.x, born: this.time });
      }
    } else if (e.type === 'hit') {
      if (e.id) {
        const i = this.shots.findIndex((q) => q.id === e.id);
        if (i >= 0) this.shots.splice(i, 1);
      }
    } else if (e.type === 'finish') {
      r.time = e.time;
      r.best = e.best;
      this.deadline = Math.min(this.deadline, e.time + LAST_CALL);
    }
  }

  private strike(r: Racer, by: number, id: number, soft: boolean): void {
    const b = r.body, blocked = b.shield > 0;
    if (blocked) b.shield = 0;
    else {
      b.boost = 0;
      b.drift = 0;
      b.charge = 0;
      if (soft) b.dead = Math.max(b.dead, 1.3);
      else { b.stun = 1.05; b.vh = 5; }
      const keep = soft ? 0.78 : 0.45;
      b.vs *= keep;
      b.vx *= keep;
    }
    const e: RaceEvent = { type: 'hit', seat: r.seat, by, id, blocked };
    this.apply(e);
    this.events.push(e);
  }

  private moveShots(dt: number): void {
    const L = this.track.length;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const q = this.shots[i], age = this.time - q.born;
      if (age > (q.kind === 'missil' ? 4.5 : 30)) { this.shots.splice(i, 1); continue; }
      const old = q.s;
      if (q.kind === 'missil') {
        q.s += 172 * dt;
        const t = this.bySeat(q.target);
        const goal = t && t.body.s > q.s - 4 ? t.body.x : this.track.lineAt(q.s + 30) * 0.6;
        q.x += clamp(goal - q.x, -20 * dt, 20 * dt);
      }
      for (const r of this.racers) {
        // Cada página só decide o que acerta os carros dela.
        if (!r.mine || r.time || (r.seat === q.seat && age < 1)) continue;
        const reach = r.tuning.halfLength + 1.1;
        // A mina fica na pista volta após volta; o míssil segue a distância total.
        const d = mod(r.body.s - q.s + L / 2, L) - L / 2;
        if (d > -reach - (r.body.vs * dt) && d < reach + (q.s - old) && Math.abs(r.body.x - q.x) < r.tuning.halfWidth + 1) {
          this.strike(r, q.seat, q.id, false);
          break;
        }
      }
    }
  }

  private laps_(r: Racer, before: number, dt: number): void {
    const L = this.track.length, b = r.body;
    if (r.time || b.s < r.lap * L) return;
    const over = (b.s - r.lap * L) / Math.max(0.001, b.s - before);
    const at = this.time - over * dt, time = at - r.lapStart;
    r.lapStart = at;
    r.lastLap = time;
    const best = !r.best || time < r.best;
    if (best) r.best = time;
    this.events.push({ type: 'lap', seat: r.seat, lap: r.lap, time, best });
    if (r.lap >= this.laps) {
      const e: RaceEvent = { type: 'finish', seat: r.seat, time: at, best: r.best };
      this.apply(e);
      this.events.push(e);
      // Depois da chegada o carro segue sozinho.
      r.bot ??= new Bot(r.seat + 1, 0);
      r.item = null;
    } else r.lap++;
  }

  /** Contato entre carros. Cada página empurra só os seus; do outro lado, a outra faz o mesmo com os dela. */
  private bumps(): void {
    const list = this.racers;
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (a.gone || b.gone || (!a.mine && !b.mine)) continue;
        const A = a.body, B = b.body, along = B.s - A.s, side = B.x - A.x;
        const pz = a.tuning.halfLength + b.tuning.halfLength - Math.abs(along);
        const px = a.tuning.halfWidth + b.tuning.halfWidth - Math.abs(side);
        if (pz <= 0 || px <= 0) continue;
        const total = a.tuning.mass + b.tuning.mass, wa = b.tuning.mass / total, wb = a.tuning.mass / total;
        let power: number;
        if (px < pz * 0.8) {
          const n = side >= 0 ? 1 : -1, closing = (A.vx - B.vx) * n, kick = Math.max(0, closing) * 1.35 + 1.1;
          // Separa aos poucos: a correção inteira em um passo apareceria como um salto.
          const push = Math.min(px, 0.05);
          if (a.mine) { A.x -= n * push * wa; A.vx -= n * kick * wa; }
          if (b.mine) { B.x += n * push * wb; B.vx += n * kick * wb; }
          power = closing / 22;
        } else {
          const n = along >= 0 ? 1 : -1, closing = (A.vs - B.vs) * n, kick = Math.max(0, closing) * 1.25 + 0.5;
          const push = Math.min(pz, 0.06);
          if (a.mine) { A.s -= n * push * wa; A.vs -= n * kick * wa; }
          if (b.mine) { B.s += n * push * wb; B.vs += n * kick * wb; }
          power = closing / 34;
        }
        if (power > 0.06 && this.time - Math.max(a.bumped, b.bumped) > 0.22) {
          a.bumped = b.bumped = this.time;
          this.events.push({ type: 'bump', seat: a.seat, other: b.seat, power: clamp(power, 0.1, 1) });
        }
      }
  }
}
