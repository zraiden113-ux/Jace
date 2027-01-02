import { NetError, type Link } from '../net/link';
import type { Net } from '../net/room';

/**
 * O jogo dentro de uma chamada do VeyVox. Lá a página vive num iframe sem rede: tudo passa pela página de fora, por
 * postMessage, e as mensagens entre os jogadores vão pelo canal de tempo real dele.
 * Contrato: docs/systems/games-platform.md do VeyVox.
 */
interface Init { user: { id: string; displayName: string }; audio: { deafened: boolean; sfxVolume: number }; features?: { realtime?: unknown; realtimePort?: unknown } }
interface PeerRow { userId: string; connected: boolean }
type Message = { type?: string } & Record<string, unknown>;
/** `c` separa uma entrada da outra: o que sobrou de uma conexão antiga não entra na nova. */
interface Envelope { c: string; k: 'm' | 'bye'; m?: unknown }

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Quanto uma queda pode durar antes de valer como saída. */
const GRACE = 6000;
const MOST_FAST = 1100;

export const insideVeyvox = (): boolean => window.parent !== window && new URLSearchParams(location.search).has('r');

export class Call {
  hostId = '';
  /** Volume do VeyVox, ou "ensurdecer", mudou. */
  onAudio: () => void = () => {};
  /** Quem manda na sala mudou, e é preciso entrar de novo com a pessoa nova. */
  onHost: () => void = () => {};
  private port: MessagePort | null = null;
  private state = '';
  private downAt = 0;
  private lostAt = 0;
  private peers = new Map<string, { connected: boolean; since: number }>();
  private door: ((l: Link) => void) | null = null;
  private guests = new Map<string, { c: string; link: Link }>();
  private host: { id: string; c: string; link: Link } | null = null;
  private readonly asked = new Map<string, (m: Message) => void>();
  private n = 0;
  private left = false;

  private constructor(readonly init: Init) {
    addEventListener('message', (e) => { if (e.source === window.parent) this.hear(e.data as Message, e.ports); });
    for (const t of ['keydown', 'keyup'] as const) addEventListener(t, (e) => { if (!e.repeat) this.post('key_event', { code: e.code, down: t === 'keydown' }); }, true);
    this.post('set_keys', { codes: ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyE', 'KeyX', 'KeyC', 'KeyQ', 'KeyP', 'Enter', 'Escape'] });
    this.post('set_presentation', { immersive: true, orientation: 'landscape', keepAwake: true });
    // O navegador segura os relógios de uma página escondida, mas não os de um Worker.
    let k = 0;
    new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),1000)']))).onmessage = () => { this.sweep(); if (++k % 4 === 0) void this.look().catch(() => {}); };
  }

  static open(): Promise<Call> {
    return new Promise((ok, fail) => {
      const t = setTimeout(() => { removeEventListener('message', first); fail(new Error('o VeyVox não respondeu')); }, 10_000);
      const first = (e: MessageEvent) => {
        if (e.source !== window.parent || (e.data as Message | null)?.type !== 'host:init') return;
        clearTimeout(t); removeEventListener('message', first);
        ok(new Call(e.data as Init));
      };
      addEventListener('message', first);
      window.parent.postMessage({ type: 'game:ready', protocolVersion: 1 }, '*');
    });
  }

  get me(): string { return this.init.user.id; }
  get isHost(): boolean { return this.hostId === this.me; }
  private post(type: string, fields: object = {}): void { window.parent.postMessage({ type: 'game:' + type, ...fields }, '*'); }
  private ask(type: string, fields: object, limit = 12_000): Promise<Message> {
    const requestId = 'j' + ++this.n;
    return new Promise((ok) => {
      const t = setTimeout(() => { this.asked.delete(requestId); ok({ ok: false }); }, limit);
      this.asked.set(requestId, (m) => { clearTimeout(t); this.asked.delete(requestId); ok(m); });
      this.post(type, { requestId, ...fields });
    });
  }

  // ---- Guardar ajustes, tocar música, sair
  async recall(key: string): Promise<string> { const { value } = await this.ask('storage_get', { key }, 4000); return typeof value === 'string' ? value : '{}'; }
  remember(key: string, value: string): void { this.post('storage_set', { requestId: 'j' + ++this.n, key, value }); }
  music(name: string, volume: number): void { this.post('audio_music_play', { assetPath: `music/${name}.mp3`, volume, loop: true }); }
  musicVolume(volume: number): void { this.post('audio_music_volume', { volume }); }
  private told = '';
  phase(phase: 'lobby' | 'playing'): void { if (!this.isHost || this.told === phase) return; this.told = phase; void this.command({ type: 'phase', phase }); }
  private command(body: object): Promise<Message> { return this.ask('api_request', { endpoint: 'command', method: 'POST', body }); }
  async leave(): Promise<void> {
    if (this.left) return;
    this.left = true;
    this.hang();
    await Promise.race([this.command({ type: 'leave' }), wait(800)]);
    this.port?.postMessage({ type: 'game:realtime_close' });
    this.post('leave_room');
  }

  // ---- A sala no servidor: só diz quem manda
  private async look(): Promise<void> {
    if (this.left) return;
    const a = await this.ask('api_request', { endpoint: 'state', method: 'GET' });
    const id = (a.data as { hostId?: unknown } | undefined)?.hostId;
    if (a.ok !== true || typeof id !== 'string') throw new NetError('no-room');
    if (id === this.hostId) return;
    const first = !this.hostId;
    this.hostId = id;
    this.told = '';
    if (!first) { this.hang(); this.onHost(); }
  }

  /** Deixa o canal aberto e descobre quem manda. Falha se ainda não deu; é só tentar de novo. */
  async connect(): Promise<void> {
    if (!this.hostId) await this.look();
    if (!this.init.features?.realtime) throw new NetError('unsupported');
    if (!this.state) { this.state = 'asked'; this.post('realtime_open', { requestId: 'canal', port: !!this.init.features.realtimePort }); }
    for (let i = 0; i < 80 && this.state !== 'open'; i++) await wait(100);
    if (this.state !== 'open') { if (this.state === 'asked') this.state = ''; throw new NetError('offline'); }
  }

  /** O que a sala usa no lugar do PeerJS. */
  readonly net: Net = {
    shared: true,
    host: async (_code, onLink) => { this.door = onLink; return { close: () => { if (this.door === onLink) this.door = null; } }; },
    join: async () => {
      const id = this.hostId;
      if (!this.peers.get(id)?.connected) throw new NetError('no-room');
      const c = crypto.getRandomValues(new Uint32Array(2)).join('-'), link = this.link(id, c, () => { if (this.host?.c === c) this.host = null; });
      this.host = { id, c, link };
      return link;
    },
  };
  private link(to: string, c: string, gone: () => void): Link {
    let open = true;
    return {
      send: (m) => { if (open) this.say(to, { c, k: 'm', m }); },
      // Um só vai para todos: assim ninguém precisa repassar, e a cota de mensagens sobra.
      sendFast: (b) => { if (open && b.length <= MOST_FAST) this.out('all', 'fast', b.slice().buffer); },
      onMessage: () => {}, onFast: () => {}, onClose: () => {},
      close: () => { if (open) { open = false; this.say(to, { c, k: 'bye' }); gone(); } },
    };
  }
  private say(to: string, e: Envelope): void { this.out([to], 'reliable', JSON.stringify(e)); }
  private out(to: string[] | 'all', channel: 'fast' | 'reliable', data: string | ArrayBuffer): void {
    const m = { type: 'game:realtime_send', to, channel, data }, move = typeof data === 'string' ? [] : [data];
    if (this.port) this.port.postMessage(m, move); else window.parent.postMessage(m, '*', move);
  }

  // ---- O que chega
  private hear(m: Message | null, ports: readonly MessagePort[] = []): void {
    switch (m?.type) {
      case 'host:api_response': case 'host:storage_response': this.asked.get(String(m.requestId))?.(m); break;
      case 'host:ws_invalidated': void this.look().catch(() => {}); break;
      case 'host:audio_changed': this.init.audio = { deafened: m.deafened === true, sfxVolume: Number(m.sfxVolume) }; this.onAudio(); break;
      case 'host:realtime_opened':
        if (m.ok !== true) { this.state = ''; break; }
        if (ports[0] && ports[0] !== this.port) { this.port?.close(); this.port = ports[0]; this.port.onmessage = (e: MessageEvent<Message>) => this.hear(e.data); }
        break;
      case 'host:realtime_state': {
        const was = this.state;
        this.state = String(m.state);
        if (this.state === 'reconnecting' && was === 'open') this.downAt = performance.now();
        if (this.state === 'closed') { this.state = ''; this.port?.close(); this.port = null; this.hang(); }
        break;
      }
      case 'host:realtime_peers': {
        const old = this.peers, now = performance.now();
        this.peers = new Map((Array.isArray(m.peers) ? (m.peers as PeerRow[]) : []).map((p) => [p.userId, { connected: !!p.connected, since: !p.connected && old.get(p.userId)?.connected === false ? old.get(p.userId)!.since : now }]));
        this.sweep();
        break;
      }
      case 'host:realtime_message': this.receive(String(m.from), m.channel === 'fast', m.data); break;
    }
  }
  private receive(from: string, fast: boolean, data: unknown): void {
    if (fast) {
      if (!(data instanceof ArrayBuffer)) return;
      const link = this.isHost ? this.guests.get(from)?.link : this.host?.link;
      link?.onFast(new Uint8Array(data));
      return;
    }
    let e: Envelope;
    try { e = JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data as ArrayBuffer)) as Envelope; } catch { return; }
    if (!e || typeof e.c !== 'string') return;
    if (this.host && from === this.host.id && e.c === this.host.c) {
      if (e.k === 'bye') { const { link } = this.host; this.host = null; link.onClose(); } else this.host.link.onMessage(e.m);
      return;
    }
    let g = this.guests.get(from);
    if (e.k === 'bye') { if (g?.c === e.c) this.lose(from); return; }
    if (g?.c !== e.c) {
      const hello = (e.m as { type?: string } | null)?.type === 'hello';
      // Ainda abrindo, ou sobra de uma conexão antiga: quem mandou tenta de novo.
      if (!hello || !this.door) { this.say(from, { c: e.c, k: 'bye' }); return; }
      this.lose(from);
      g = { c: e.c, link: this.link(from, e.c, () => { if (this.guests.get(from)?.c === e.c) this.guests.delete(from); }) };
      this.guests.set(from, g);
      this.door(g.link);
    }
    g!.link.onMessage(e.m);
  }

  // ---- Quem sumiu
  private lose(id: string): void { const g = this.guests.get(id); this.guests.delete(id); g?.link.onClose(); }
  private hang(): void {
    for (const id of [...this.guests.keys()]) this.lose(id);
    const h = this.host; this.host = null; h?.link.onClose();
  }
  private sweep(): void {
    const now = performance.now(), gone = (id: string) => { const p = this.peers.get(id); return !p || (!p.connected && now - p.since > GRACE); };
    if (this.state === 'reconnecting') { if (now - this.downAt > GRACE && (this.host || this.guests.size)) this.hang(); return; }
    if (this.state !== 'open') return;
    for (const id of [...this.guests.keys()]) if (gone(id)) this.lose(id);
    if (this.hostId && !this.isHost && gone(this.hostId)) {
      const h = this.host; this.host = null; h?.link.onClose();
      // O servidor confere se a pessoa sumiu mesmo e passa a sala adiante.
      if (now - this.lostAt < 4000) return;
      this.lostAt = now;
      void this.command({ type: 'lost' }).then(() => this.look()).catch(() => {});
    }
  }
}
