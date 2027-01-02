import { Remote } from '../net/remote';
import { packStates, type Snapshot } from '../net/wire';
import { Bot, type Level } from '../sim/bot';
import { clamp } from '../sim/math';
import { DT, Race, SHARED, type RaceEvent } from '../sim/race';
import type { Input } from '../sim/car';
import type { Track } from '../sim/track';
import type { Look } from './look';

export interface Car { seat: number; name: string; look: Look; /** Quem calcula este carro. Bots são de quem criou a sala. */ owner: number; bot: boolean }
export interface Setup { circuit: number; laps: number; level: Level; items: boolean; seed: number; cars: Car[] }
/** O que a corrida precisa da sala. */
export interface Wire {
  me: number; host: boolean;
  /** Relógio de quem criou a sala, em segundos. */
  clock(): number;
  sendStates(bytes: Uint8Array): void;
  sendEvent(e: RaceEvent): void;
}
const SEND_EVERY = 1 / 30;

/** Uma corrida andando, sozinha ou em sala. Não sabe nada de tela. */
export class Match {
  readonly race: Race;
  /** Acontecimentos para a tela e o som consumirem. */
  readonly feed: RaceEvent[] = [];
  readonly mySeat: number;
  readonly remotes = new Map<number, Remote>();
  /** Chamado antes de cada passo, para o desenho guardar de onde interpolar. */
  before: () => void = () => {};
  input: () => Input = () => ({ throttle: 0, brake: 0, steer: 0, drift: false, fire: false });
  /** Hora da largada no relógio da sala. */
  startAt: number | null = null;
  private acc = 0;
  private since = 0;

  constructor(track: Track, readonly setup: Setup, private readonly wire: Wire | null, countdown = 4) {
    const me = wire?.me ?? 0;
    this.mySeat = setup.cars.find((c) => c.owner === me && !c.bot)?.seat ?? 0;
    this.race = new Race(track, setup.laps, setup.cars.map((c) => ({ seat: c.seat, name: c.name, car: c.look.car, bot: c.bot, mine: c.owner === me })), setup.level, setup.seed + me * 7919, setup.items, countdown);
    for (const r of this.race.racers) if (!r.mine) this.remotes.set(r.seat, new Remote(r, track));
  }

  /** Fração do passo seguinte que já passou, para o desenho. */
  get alpha(): number { return this.acc / DT; }

  advance(dt: number): void {
    const { race, wire } = this;
    if (wire) {
      if (this.startAt === null) return;
      // O relógio de cada página escorrega um pouco; corrige esticando o tempo, sem pular.
      const off = wire.clock() - this.startAt - (race.time + this.acc + dt);
      if (Math.abs(off) > 0.6) dt = Math.max(0, dt + off); else dt *= 1 + clamp(off * 0.6, -0.06, 0.06);
    }
    this.acc += Math.min(dt, 3);
    while (this.acc >= DT) {
      this.acc -= DT;
      this.before();
      const me = race.bySeat(this.mySeat);
      if (me && !me.bot) Object.assign(me.input, this.input());
      for (const r of this.remotes.values()) r.step(race.time + DT, DT);
      race.step();
      this.drain();
      this.since += DT;
      if (wire && this.since >= SEND_EVERY && race.time > -1) { this.since %= SEND_EVERY; wire.sendStates(packStates(race.racers.filter((r) => r.mine && !r.gone), race.time)); }
    }
  }

  private drain(): void {
    for (const e of this.race.events.splice(0)) {
      if (this.wire && SHARED.has(e.type)) this.wire.sendEvent(e);
      this.feed.push(e);
    }
  }

  receiveStates(list: Snapshot[]): void { for (const q of list) this.remotes.get(q.seat)?.receive(q, this.race.time); }
  receiveEvent(e: RaceEvent): void {
    const r = this.race.bySeat(e.seat);
    if (!r || r.mine) return;
    this.race.apply(e);
    this.feed.push(e);
  }

  /** Alguém saiu: quem criou a sala assume o carro dele com um bot. */
  left(owner: number): void {
    for (const c of this.setup.cars) {
      if (c.owner !== owner || c.bot) continue;
      const r = this.race.bySeat(c.seat);
      if (!r || r.mine) continue;
      if (this.wire?.host) { r.mine = true; r.bot = new Bot(c.seat + 31, this.setup.level); r.lapStart = Math.max(0, this.race.time - 20); r.lap = Math.floor(Math.max(0, r.body.s) / this.race.track.length) + 1; this.remotes.delete(c.seat); }
    }
  }
}
