import { readLook, type Look } from '../game/look';
import type { Car, Setup, Wire } from '../game/match';
import type { Level } from '../sim/bot';
import { botLook } from '../game/look';
import { rng } from '../sim/math';
import { ITEMS, MAX_CARS, SHARED, type RaceEvent } from '../sim/race';
import { CIRCUITS } from '../sim/tracks';
import { Clock } from './clock';
import { NetError, type Link, type NetErrorReason } from './link';
import { readStates, type Snapshot } from './wire';

/** Muda quando duas versões do jogo não conseguem mais correr juntas. */
const VERSION = 1;
export interface Player { id: number; name: string; look: Look; ready: boolean; ping: number }
export interface Rules { circuit: number; laps: number; bots: number; level: Level; items: boolean }
export interface RoomState { rules: Rules; players: Player[]; racing: boolean }
/** Quem faz a ponte entre as páginas. Trocável nos testes. */
export interface Net {
  /** Um pacote rápido já chega a todos: quem criou a sala não repassa. */
  shared?: boolean;
  host(code: string, onLink: (l: Link) => void): Promise<{ close(): void }>; join(code: string): Promise<Link>;
}

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const newCode = () => Array.from({ length: 5 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
export const cleanCode = (v: string) => v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
export const cleanName = (v: unknown) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 14) || 'Piloto';
const now = () => performance.now() / 1000;
const int = (v: unknown, a: number, b: number, d: number) => (Number.isFinite(v) ? Math.max(a, Math.min(b, Math.round(v as number))) : d);
export const BOT_NAMES = ['Tonho', 'Zefa', 'Juvenal', 'Cida', 'Waldir', 'Neide', 'Genival', 'Marlene', 'Osmar', 'Lurdes', 'Edilson', 'Dalva'];

export function fillBots(rules: Rules, people: { id: number; name: string; look: Look }[], seed: number, host: number): Car[] {
  const rand = rng(seed), used = new Set(people.map((p) => p.look.car)), names = [...BOT_NAMES].sort(() => rand() - 0.5);
  const cars: Omit<Car, 'seat'>[] = [];
  const total = Math.min(MAX_CARS, people.length + rules.bots);
  for (let i = 0; i < total - people.length; i++) cars.push({ name: names[i], look: botLook(rand, used), owner: host, bot: true });
  // Gente larga atrás dos bots, em ordem sorteada.
  for (const p of [...people].sort(() => rand() - 0.5)) cars.push({ name: p.name, look: p.look, owner: p.id, bot: false });
  return cars.map((c, seat) => ({ ...c, seat }));
}

function readEvent(v: unknown): RaceEvent | null {
  const e = v as Record<string, unknown> | null;
  if (!e || typeof e.type !== 'string' || !SHARED.has(e.type as RaceEvent['type']) || !Number.isInteger(e.seat)) return null;
  if ((e.type === 'take' || e.type === 'fire') && !ITEMS.includes(e.item as never)) return null;
  for (const [k, q] of Object.entries(e)) if (k !== 'type' && k !== 'item' && typeof q !== 'boolean' && !Number.isFinite(q)) return null;
  return e as unknown as RaceEvent;
}
function readRules(v: unknown, old: Rules): Rules {
  const r = (v ?? {}) as Partial<Rules>;
  return { circuit: int(r.circuit, 0, CIRCUITS.length - 1, old.circuit), laps: int(r.laps, 1, 9, old.laps), bots: int(r.bots, 0, MAX_CARS - 1, old.bots), level: int(r.level, 0, 2, old.level) as Level, items: typeof r.items === 'boolean' ? r.items : old.items };
}
function readState(v: unknown, old: RoomState): RoomState {
  const s = (v ?? {}) as Partial<RoomState>;
  return {
    rules: readRules(s.rules, old.rules), racing: !!s.racing,
    players: Array.isArray(s.players) ? s.players.slice(0, MAX_CARS).map((p) => ({ id: int(p?.id, 0, 255, 0), name: cleanName(p?.name), look: readLook(p?.look), ready: !!p?.ready, ping: int(p?.ping, 0, 9999, 0) })) : old.players,
  };
}
function readSetup(v: unknown): Setup | null {
  const s = v as Setup | null;
  if (!s || !Array.isArray(s.cars) || !s.cars.length || s.cars.length > MAX_CARS) return null;
  return {
    circuit: int(s.circuit, 0, CIRCUITS.length - 1, 0), laps: int(s.laps, 1, 9, 3), level: int(s.level, 0, 2, 1) as Level, items: !!s.items, seed: int(s.seed, 0, 2 ** 31, 1),
    cars: s.cars.map((c, i) => ({ seat: i, name: cleanName(c?.name), look: readLook(c?.look), owner: int(c?.owner, 0, 255, 0), bot: !!c?.bot })),
  };
}

/** Dois pilotos iguais na sala viram "Nome" e "Nome 2". */
function unique(name: unknown, others: string[]): string {
  const base = cleanName(name);
  let out = base;
  for (let n = 2; others.includes(out); n++) out = `${base.slice(0, 12)} ${n}`;
  return out;
}
interface Guest { id: number; link: Link; seats: Set<number>; loaded: boolean }

/** Uma sala. Quem cria é o centro: recebe de todos e repassa. Cada um manda no próprio carro. */
export class Room implements Wire {
  state: RoomState;
  me = 0;
  onState: () => void = () => {};
  /** Carregar a pista e avisar com `loaded()`. */
  onSetup: (s: Setup) => void = () => {};
  /** Todos prontos: a largada é nesta hora do relógio da sala. */
  onGo: (at: number) => void = () => {};
  onStates: (list: Snapshot[]) => void = () => {};
  onEvent: (e: RaceEvent) => void = () => {};
  onLeft: (id: number, name: string) => void = () => {};
  onClosed: (why: NetErrorReason) => void = () => {};
  /** Quem ainda está carregando. */
  waiting: string[] = [];
  private readonly guests: Guest[] = [];
  private link: Link | null = null;
  private door: { close(): void } | null = null;
  private readonly time = new Clock();
  private timer: ReturnType<typeof setInterval> | undefined;
  private late: ReturnType<typeof setTimeout> | undefined;
  private hostLoaded = false;
  private starting = false;
  private nextId = 1;
  private closed = false;
  private shared = false;

  private constructor(readonly code: string, readonly host: boolean, me: { name: string; look: Look }, rules: Rules) {
    this.state = { rules, racing: false, players: host ? [{ id: 0, name: cleanName(me.name), look: me.look, ready: true, ping: 0 }] : [] };
  }

  static async create(net: Net, me: { name: string; look: Look }, rules: Rules): Promise<Room> {
    for (let tries = 0; ; tries++) {
      const room = new Room(newCode(), true, me, rules);
      room.shared = !!net.shared;
      try { room.door = await net.host(room.code, (l) => room.welcome(l)); } catch (e) {
        if (e instanceof NetError && e.reason === 'code-taken' && tries < 4) continue;
        throw e;
      }
      room.timer = setInterval(() => { for (const g of room.guests) g.link.send({ type: 'sync', a: now() }); }, 1000);
      return room;
    }
  }

  static async join(net: Net, code: string, me: { name: string; look: Look }, rules: Rules): Promise<Room> {
    const room = new Room(code, false, me, rules), link = await net.join(code);
    room.link = link;
    await new Promise<void>((ok, fail) => {
      const t = setTimeout(() => { link.close(); fail(new NetError('offline')); }, 8000), stop = (why: NetErrorReason) => { clearTimeout(t); link.close(); fail(new NetError(why)); };
      link.onClose = () => stop('no-room');
      link.onMessage = (raw) => {
        const m = raw as { type?: string; id?: number; state?: unknown; why?: NetErrorReason };
        if (m?.type === 'no') return stop(m.why === 'full' ? 'full' : 'old');
        if (m?.type !== 'welcome') return;
        clearTimeout(t);
        room.me = int(m.id, 1, 255, 1);
        room.state = readState(m.state, room.state);
        ok();
      };
      link.send({ type: 'hello', v: VERSION, name: me.name, look: me.look });
    });
    link.onMessage = (raw) => room.fromHost(raw as Record<string, unknown>);
    link.onFast = (b) => { const list = readStates(b); if (list) room.onStates(list); };
    link.onClose = () => room.end('host-left');
    const ask = () => link.send({ type: 'time', a: now() });
    for (let i = 0; i < 6; i++) setTimeout(ask, i * 120);
    room.timer = setInterval(ask, 1500);
    return room;
  }

  get player(): Player | undefined { return this.state.players.find((p) => p.id === this.me); }
  clock(): number { return now() + (this.host ? 0 : this.time.offset); }
  get ping(): number { return Math.round(this.time.ping * 1000); }

  // ---- Quem cria a sala
  private welcome(link: Link): void {
    let g: Guest | null = null;
    link.onMessage = (raw) => {
      const m = raw as Record<string, unknown>;
      if (!g) {
        if (m?.type !== 'hello') return;
        const why = m.v !== VERSION ? 'old' : this.state.players.length >= MAX_CARS ? 'full' : null;
        if (why) { link.send({ type: 'no', why }); setTimeout(() => link.close(), 400); return; }
        g = { id: this.nextId++, link, seats: new Set(), loaded: true };
        this.guests.push(g);
        this.state.players.push({ id: g.id, name: unique(m.name, this.state.players.map((q) => q.name)), look: readLook(m.look), ready: false, ping: 0 });
        link.send({ type: 'welcome', id: g.id, state: this.state });
        this.share();
        return;
      }
      this.fromGuest(g, m);
    };
    link.onFast = (b) => {
      if (!g) return;
      const list = readStates(b);
      // Só o dono fala pelo próprio carro.
      if (!list || list.some((q) => !g!.seats.has(q.seat))) return;
      if (!this.shared) for (const o of this.guests) if (o !== g) o.link.sendFast(b);
      this.onStates(list);
    };
    link.onClose = () => { if (g) this.drop(g); };
  }
  private fromGuest(g: Guest, m: Record<string, unknown>): void {
    const p = this.state.players.find((q) => q.id === g.id);
    if (!p) return;
    if (m.type === 'time') g.link.send({ type: 'time', a: m.a, h: now() });
    else if (m.type === 'sync') { const r = now() - Number(m.a); if (r >= 0 && r < 5) p.ping = Math.round(r * 1000); }
    else if (m.type === 'me') { if (m.name !== undefined) p.name = unique(m.name, this.state.players.filter((q) => q !== p).map((q) => q.name)); if (m.look !== undefined) p.look = readLook(m.look); if (m.ready !== undefined) p.ready = !!m.ready; this.share(); }
    else if (m.type === 'loaded') { g.loaded = true; this.tryGo(); }
    else if (m.type === 'ev') {
      const e = readEvent(m.e);
      if (!e || !g.seats.has(e.seat)) return;
      for (const o of this.guests) if (o !== g) o.link.send({ type: 'ev', e });
      this.onEvent(e);
    }
  }
  private drop(g: Guest): void {
    const i = this.guests.indexOf(g);
    if (i < 0) return;
    this.guests.splice(i, 1);
    const name = this.state.players.find((p) => p.id === g.id)?.name ?? '';
    this.state.players = this.state.players.filter((p) => p.id !== g.id);
    for (const o of this.guests) o.link.send({ type: 'left', id: g.id, name });
    this.onLeft(g.id, name);
    this.share();
    this.tryGo();
  }
  private share(): void { for (const g of this.guests) g.link.send({ type: 'room', state: this.state }); this.onState(); }
  kick(id: number): void { const g = this.guests.find((q) => q.id === id); if (!this.host || !g) return; g.link.send({ type: 'kick' }); setTimeout(() => g.link.close(), 300); this.drop(g); }
  setRules(r: Partial<Rules>): void { if (this.host) { this.state.rules = readRules({ ...this.state.rules, ...r }, this.state.rules); this.share(); } }

  get canStart(): boolean { return this.host && !this.starting && !this.state.racing && this.state.players.every((p) => p.ready) && (this.state.players.length > 1 || this.state.rules.bots > 0); }
  start(): void {
    if (!this.canStart) return;
    const seed = Math.floor(Math.random() * 1e9), { rules } = this.state, setup: Setup = { circuit: rules.circuit, laps: rules.laps, level: rules.level, items: rules.items, seed, cars: fillBots(rules, this.state.players, seed, 0) };
    this.state.racing = this.starting = true;
    this.hostLoaded = false;
    for (const g of this.guests) { g.loaded = false; g.seats = new Set(setup.cars.filter((c) => c.owner === g.id).map((c) => c.seat)); g.link.send({ type: 'setup', setup }); }
    this.share();
    // Quem demora demais larga atrasado, mas não segura a sala.
    clearTimeout(this.late);
    this.late = setTimeout(() => { for (const g of this.guests) g.loaded = true; this.tryGo(); }, 20_000);
    this.onSetup(setup);
  }
  private tryGo(): void {
    if (!this.host || !this.starting) return;
    this.waiting = [...(this.hostLoaded ? [] : [this.player?.name ?? '']), ...this.guests.filter((g) => !g.loaded).map((g) => this.state.players.find((p) => p.id === g.id)?.name ?? '')];
    for (const g of this.guests) g.link.send({ type: 'wait', names: this.waiting });
    this.onState();
    if (this.waiting.length) return;
    clearTimeout(this.late);
    this.starting = false;
    const at = now() + 4.6;
    // Quem entrou com a corrida já largando espera a próxima na sala.
    for (const g of this.guests) if (g.seats.size) g.link.send({ type: 'go', at });
    this.onGo(at);
  }
  /** A corrida acabou: a sala volta a aceitar outra. */
  finished(): void { if (this.host && this.state.racing && !this.starting) { this.state.racing = false; for (const p of this.state.players) p.ready = p.id === 0; this.share(); } }

  // ---- Quem entra
  private fromHost(m: Record<string, unknown>): void {
    if (m.type === 'sync') this.link?.send({ type: 'sync', a: m.a });
    else if (m.type === 'time') { if (Number.isFinite(m.a) && Number.isFinite(m.h)) this.time.add(m.a as number, m.h as number, now()); }
    else if (m.type === 'room') { this.state = readState(m.state, this.state); this.onState(); }
    else if (m.type === 'setup') { const s = readSetup(m.setup); if (s) { this.waiting = []; this.onSetup(s); } }
    else if (m.type === 'wait') { this.waiting = Array.isArray(m.names) ? m.names.map(cleanName) : []; this.onState(); }
    else if (m.type === 'go') { if (Number.isFinite(m.at)) this.onGo(m.at as number); }
    else if (m.type === 'ev') { const e = readEvent(m.e); if (e) this.onEvent(e); }
    else if (m.type === 'left') this.onLeft(int(m.id, 0, 255, 0), cleanName(m.name));
    else if (m.type === 'kick') this.end('kicked');
  }

  // ---- Os dois lados
  setMe(v: { name?: string; look?: Look; ready?: boolean }): void {
    const p = this.player;
    if (p) Object.assign(p, v, v.name === undefined ? {} : { name: cleanName(v.name) });
    if (this.host) this.share(); else { this.link?.send({ type: 'me', ...v }); this.onState(); }
  }
  loaded(): void { if (this.host) { this.hostLoaded = true; this.tryGo(); } else this.link?.send({ type: 'loaded' }); }
  sendStates(b: Uint8Array): void { if (!this.host) this.link?.sendFast(b); else for (const g of this.shared ? this.guests.slice(0, 1) : this.guests) g.link.sendFast(b); }
  sendEvent(e: RaceEvent): void { if (this.host) for (const g of this.guests) g.link.send({ type: 'ev', e }); else this.link?.send({ type: 'ev', e }); }
  private end(why: NetErrorReason): void { if (!this.closed) { this.close(); this.onClosed(why); } }
  close(): void {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.timer); clearTimeout(this.late);
    for (const g of this.guests) g.link.close();
    this.link?.close(); this.door?.close();
  }
}
