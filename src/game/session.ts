import { Color } from 'three';
import { sound } from '../audio/sound';
import { NET_TEXT, NetError } from '../net/link';
import { hostPeers, joinPeer } from '../net/peer';
import { cleanCode, fillBots, Room, type Net } from '../net/room';
import { driftLevel, speedOf } from '../sim/car';
import { clamp01 } from '../sim/math';
import type { RaceEvent, Racer } from '../sim/race';
import { CIRCUITS, trackOf } from '../sim/tracks';
import { Garage } from '../three/garage';
import { Stage } from '../three/stage';
import { RaceView } from '../three/view';
import { World } from '../three/world/world';
import { controls } from './input';
import { PAINTS, type Look } from './look';
import { Match, type Setup } from './match';
import type { Call } from '../veyvox/call';
import { get, pilot, set, toast, useGame, type ResultRow } from './store';

const NET: Net = { host: hostPeers, join: joinPeer };
const SHOT: Record<string, string> = { car: 'car', paint: 'car', livery: 'car', pods: 'pods', glow: 'pods', body: 'rear', roof: 'top', exhaust: 'rear', sound: 'sound', number: 'car' };

/** Toca o jogo: é dona da tela 3D, do laço e da sala. A interface só lê o estado e chama estas funções. */
export class Session {
  readonly stage: Stage;
  garage: Garage;
  match: Match | null = null;
  view: RaceView | null = null;
  world: World | null = null;
  room: Room | null = null;
  paused = false;
  fps = 60;
  /** O painel da corrida se liga aqui: um quadro por vez, sem passar pelo React. */
  onHud: ((s: Session, dt: number) => void) | null = null;
  onRaceEvent: ((e: RaceEvent) => void) | null = null;
  private setup: Setup | null = null;
  private last = performance.now();
  private time = 0;
  private counted = 9;
  private ended = 0;
  private charge = 0;
  private lastResults = 0;
  private ticker: Worker | null = null;

  constructor(canvas: HTMLCanvasElement, private readonly call: Call | null = null) {
    this.stage = new Stage(canvas);
    const { settings } = get();
    this.stage.setQuality(settings.quality); this.stage.auto = settings.auto;
    this.garage = new Garage(this.stage);
    sound.volume(settings.fx, settings.music);
    sound.play('menu');
    const size = () => this.stage.resize(innerWidth, innerHeight);
    size(); addEventListener('resize', size);
    for (const e of ['pointerdown', 'keydown', 'touchend']) addEventListener(e, () => sound.unlock(), { passive: true });
    controls.onPause = () => this.pause();
    useGame.subscribe((s, o) => {
      if (s.settings !== o.settings) this.applySettings(s.settings, o.settings);
      if (s.look !== o.look || s.screen !== o.screen || s.tab !== o.tab || s.room !== o.room || s.name !== o.name) this.dress();
    });
    document.addEventListener('visibilitychange', () => this.onHide());
    this.dress();
    const loop = (now: number) => { requestAnimationFrame(loop); const dt = Math.min(0.25, Math.max(0, (now - this.last) / 1000)); this.last = now; if (dt > 0) this.frame(dt); };
    requestAnimationFrame(loop);
  }

  private applySettings(s: ReturnType<typeof get>['settings'], o: typeof s): void {
    sound.volume(s.fx, s.music);
    this.stage.auto = s.auto;
    if (s.quality !== o.quality) {
      this.stage.setQuality(s.quality);
      if (!this.match) { this.garage.leave(); this.dress(); }
    }
    if (this.view) this.view.shakeLevel = s.shake;
  }
  /** Põe na garagem os carros que a tela de agora pede. */
  private dress(): void {
    const s = get();
    if (this.match || s.screen === 'race') return;
    if (s.screen === 'lobby' && s.room) this.garage.show(s.room.state.players.map((p) => ({ look: p.look, name: p.name })), 'lobby');
    else this.garage.show([{ look: s.look, name: pilot() }], s.screen === 'garage' ? SHOT[s.tab] ?? 'car' : 'title');
  }

  private frame(dt: number): void {
    this.fps += (1 / dt - this.fps) * 0.05;
    this.time += dt;
    controls.poll();
    const { match, view } = this;
    if (!match || !view) {
      this.garage.beat = sound.beat();
      if (get().screen !== 'track' && get().screen !== 'race') { this.garage.update(dt, this.time, innerWidth, innerHeight); this.stage.render(dt, this.time); }
      return;
    }
    if (!this.paused) match.advance(dt);
    this.news(match);
    view.lookBack = controls.lookBack;
    view.render(this.paused ? 1 : match.alpha, this.paused ? 1e-4 : dt);
    this.noise(match, dt);
    this.onHud?.(this, dt);
    this.finish(match, dt);
  }

  private news(m: Match): void {
    for (const e of m.feed) {
      this.onRaceEvent?.(e);
      if (e.seat === m.mySeat && (e.type === 'lap' || e.type === 'finish')) this.record(e);
    }
    m.race.events.push(...m.feed.splice(0));
  }
  private noise(m: Match, dt: number): void {
    const r = m.race.bySeat(this.view!.follow), t = m.race.time;
    if (!r) return;
    const b = r.body, level = driftLevel(b.charge);
    if (b.drift && level > this.charge) sound.driftLevel(level);
    this.charge = b.drift ? level : 0;
    sound.ride({ speed: this.paused ? 0 : speedOf(b), throttle: this.paused ? 0 : r.input.throttle, boost: clamp01(b.boost * 3), drift: b.drift, charge: b.charge, dead: b.dead > 0, tunnel: 0 });
    const n = Math.ceil(-t);
    if (n !== this.counted && t > -3.02 && n >= 0 && (!this.room || m.startAt !== null)) { this.counted = n; sound.count(n === 0); }
    if (m.race.shots.some((q) => q.kind === 'missil' && q.target === m.mySeat && b.s - q.s < 130 && b.s > q.s)) sound.lockOn();
    void dt;
  }

  private newLap = false;
  private newRace = false;
  private record(e: RaceEvent): void {
    const c = CIRCUITS[this.setup!.circuit].id, { records, look } = get(), old = records[c] ?? { lap: 0, lapCar: 0, race: {} };
    const r = this.match!.race.bySeat(this.match!.mySeat)!;
    const next = { ...old, race: { ...old.race } };
    const lap = e.type === 'lap' ? e.time : e.type === 'finish' ? r.best : 0;
    if (lap > 0 && (!old.lap || lap < old.lap)) { next.lap = lap; next.lapCar = look.car; this.newLap = true; }
    if (e.type === 'finish') { const k = this.setup!.laps; if (!old.race[k] || e.time < old.race[k]) { next.race[k] = e.time; this.newRace = true; } }
    set({ records: { ...records, [c]: next } });
  }
  private rows(): ResultRow[] {
    const m = this.match!;
    return m.race.order().map((r: Racer) => { const c = m.setup.cars[r.seat]; return { seat: r.seat, name: r.name, car: r.car, color: PAINTS[c.look.paint][1], time: r.time, best: r.best, gone: r.gone, bot: c.bot, me: r.seat === m.mySeat }; });
  }
  private finish(m: Match, dt: number): void {
    const me = m.race.bySeat(m.mySeat);
    if (!me || !(me.time > 0 || m.race.over)) return;
    this.ended += dt; this.lastResults += dt;
    controls.active = false;
    if (this.ended > 2.6 && this.lastResults > 0.5) {
      this.lastResults = 0;
      const rows = this.rows();
      set({ panel: get().panel === 'pause' ? null : get().panel, results: { rows, over: m.race.over, place: rows.findIndex((r) => r.me) + 1, newLap: this.newLap, newRace: this.newRace } });
      if (m.race.over) this.room?.finished();
    }
  }

  // ---- Corrida
  /** Sozinho, contra os bots. */
  solo(): void {
    const { rules, look } = get(), seed = Math.floor(Math.random() * 1e9);
    void this.begin({ ...rules, seed, cars: fillBots(rules, [{ id: 0, name: pilot(), look }], seed, 0) });
  }
  private async begin(setup: Setup): Promise<void> {
    this.clear();
    this.setup = setup;
    set({ screen: 'race', panel: null, results: null, loading: setup.circuit });
    sound.play(CIRCUITS[setup.circuit].id);
    // Deixa a tela de carregamento aparecer antes do trabalho pesado.
    await new Promise((r) => setTimeout(r, 90));
    if (this.setup !== setup) return;
    this.garage.leave();
    const s = get().settings, world = new World(setup.circuit, this.stage), match = new Match(trackOf(setup.circuit), setup, this.room, 4.6);
    const looks = new Map<number, Look>(setup.cars.map((c) => [c.seat, c.look]));
    const view = new RaceView(this.stage, world, match.race, looks, match.mySeat, s.tags);
    view.shakeLevel = s.shake; view.heard = sound;
    match.before = () => view.remember();
    match.input = () => controls.read();
    this.stage.scene = world.scene;
    view.render(1, 1e-4);
    await this.stage.renderer.compileAsync(world.scene, this.stage.camera).catch(() => {});
    if (this.setup !== setup) { view.dispose(); world.dispose(); return; }
    view.render(1, 1e-4);
    this.world = world; this.view = view; this.match = match;
    this.counted = 9; this.ended = 0; this.lastResults = 1; this.newLap = this.newRace = false; this.paused = false;
    this.last = performance.now();
    if (this.room) this.keepGoing();
    controls.held.clear(); controls.active = true;
    sound.startEngine();
    if (this.goAt !== null) match.startAt = this.goAt + 0;
    if (this.room) this.room.loaded(); else set({ loading: null });
  }
  private goAt: number | null = null;

  pause(): void {
    const s = get();
    if (!this.match || s.results || s.loading !== null) return;
    if (s.panel) { this.resume(); return; }
    if (!this.room) { this.paused = true; sound.mute(true); }
    controls.active = !!this.room;
    set({ panel: 'pause' });
  }
  resume(): void { this.paused = false; sound.mute(false); controls.held.clear(); controls.active = true; set({ panel: null }); }
  restart(): void { if (this.setup && !this.room) { sound.mute(false); this.solo(); } }

  private clear(): void {
    this.view?.dispose(); this.world?.dispose();
    this.ticker?.terminate(); this.ticker = null;
    this.view = null; this.world = null; this.match = null; this.setup = null; this.paused = false;
    controls.active = false;
    sound.stopEngine(); sound.mute(false);
    this.stage.fade = 0;
  }
  /** Sai da corrida para o menu ou de volta para a sala. */
  leave(): void {
    this.clear();
    sound.play('menu');
    if (this.room) { this.room.finished(); set({ screen: 'lobby', panel: null, results: null, loading: null }); this.share(); }
    else set({ screen: 'track', panel: null, results: null, loading: null });
    this.dress();
  }

  // ---- Sala
  async createRoom(): Promise<void> { await this.enter('Abrindo a sala…', () => Room.create(NET, { name: pilot(), look: get().look }, { ...get().rules, bots: Math.min(get().rules.bots, 4) })); }
  async joinRoom(raw: string): Promise<void> {
    const code = cleanCode(raw);
    if (code.length < 5) { toast('O código tem 5 letras.', true); return; }
    await this.enter('Entrando na sala…', () => Room.join(NET, code, { name: pilot(), look: get().look }, get().rules));
  }
  private async enter(busy: string, open: () => Promise<Room>): Promise<void> {
    if (get().busy) return;
    set({ busy });
    try { this.adopt(await open()); history.replaceState(null, '', `#sala=${this.room!.code}`); }
    catch (e) { set({ busy: '' }); toast(NET_TEXT[e instanceof NetError ? e.reason : 'offline'], true); }
  }
  /** Liga a sala ao jogo e mostra o lobby. */
  private adopt(room: Room): void {
    this.room?.close();
    this.room = room;
    room.onState = () => this.share();
    room.onSetup = (s) => { this.goAt = null; void this.begin(s); };
    room.onGo = (at) => { this.goAt = at; if (this.match) this.match.startAt = at; this.counted = 9; set({ loading: null }); };
    room.onStates = (l) => this.match?.receiveStates(l);
    room.onEvent = (e) => this.match?.receiveEvent(e);
    room.onLeft = (id, name) => { toast(`${name} saiu da sala.`); this.match?.left(id); };
    room.onClosed = (why) => { this.room = null; this.clear(); sound.play('menu'); set({ screen: 'title', panel: null, room: null, results: null, loading: null }); this.dress(); if (!this.call) toast(NET_TEXT[why], true); else if (why === 'kicked') void this.call.leave(); else void this.enterCall(); };
    set({ screen: 'lobby', panel: null, busy: '' });
    this.share();
  }
  /** Na chamada do VeyVox ninguém digita código: entra na sala da chamada e insiste até conseguir. */
  private entering = false;
  async enterCall(): Promise<void> {
    const { call } = this;
    if (!call || this.entering) return;
    this.entering = true;
    call.onHost = () => void this.enterCall();
    for (let told = ''; ; ) {
      try {
        await call.connect();
        const me = { name: pilot(), look: get().look }, { rules } = get();
        const room = call.isHost ? await Room.create(call.net, me, { ...rules, bots: Math.min(rules.bots, 4) }) : await Room.join(call.net, '', me, rules);
        if (this.match) { this.clear(); sound.play('menu'); }
        set({ results: null, loading: null });
        this.adopt(room);
        break;
      } catch (e) {
        const why = e instanceof NetError ? e.reason : 'offline';
        if (why !== told && (why === 'full' || why === 'old' || why === 'unsupported')) toast(NET_TEXT[why], true);
        told = why;
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    this.entering = false;
  }
  private share(): void {
    const r = this.room;
    if (r?.host) this.call?.phase(r.state.racing ? 'playing' : 'lobby');
    if (r) set({ room: { code: r.code, me: r.me, host: r.host, state: structuredClone(r.state), waiting: [...r.waiting] } });
  }
  leaveRoom(): void { if (this.call) { void this.call.leave(); return; } this.room?.close(); this.room = null; this.clear(); sound.play('menu'); history.replaceState(null, '', location.pathname + location.search); set({ room: null, screen: 'title', panel: null, results: null, loading: null }); this.dress(); }

  /** Aba escondida: sozinho, pausa; em sala, continua (ver `keepGoing`). */
  private onHide(): void {
    if (document.hidden && !this.room && this.match && !this.paused && !get().results) this.pause();
  }
  /** O navegador para de desenhar a aba escondida ou coberta. Numa sala, os outros não podem ver o carro congelar. */
  private keepGoing(): void {
    this.ticker?.terminate();
    this.ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)'])));
    this.ticker.onmessage = () => {
      const m = this.match, t = performance.now(), dt = (t - this.last) / 1000;
      if (!m || dt < 0.1) return;
      this.last = t;
      m.advance(dt);
      this.news(m);
      m.race.events.length = 0;
      this.finish(m, dt);
    };
  }
}
void Color;
