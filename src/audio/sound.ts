import type { RaceEvent } from '../sim/race';

/** Motor, efeitos e música. Os efeitos são sintetizados na hora; a música é MP3 feito por `tools/music.mjs`. */
export interface Ride { speed: number; throttle: number; boost: number; drift: number; charge: number; dead: boolean; tunnel: number }

class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private fx!: GainNode;
  private music!: GainNode;
  private noise!: AudioBuffer;
  private ear: AnalyserNode | null = null;
  private bins = new Uint8Array(64);
  private avg = 0;
  private hit = 0;
  private engine: { out: GainNode; a: OscillatorNode; b: OscillatorNode; sub: OscillatorNode; filter: BiquadFilterNode; wind: GainNode; windF: BiquadFilterNode; jet: GainNode; jetF: BiquadFilterNode; skid: GainNode; skidF: BiquadFilterNode; whine: OscillatorNode; whineG: GainNode; duck: BiquadFilterNode } | null = null;
  private song: { name: string; node: AudioBufferSourceNode; gain: GainNode } | null = null;
  private want = '';
  private readonly songs = new Map<string, Promise<AudioBuffer>>();
  private levels = { fx: 0.8, music: 0.5 };
  private last = new Map<string, number>();

  /** O navegador só libera som depois de um toque ou tecla. */
  unlock(): void {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const C = window.AudioContext;
    if (!C) return;
    const c = (this.ctx = new C());
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.16;
    this.master = c.createGain(); this.master.connect(comp).connect(c.destination);
    this.fx = c.createGain(); this.fx.connect(this.master);
    this.music = c.createGain(); this.music.connect(this.master);
    this.ear = c.createAnalyser(); this.ear.fftSize = 512; this.ear.smoothingTimeConstant = 0.3; this.music.connect(this.ear);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.volume(this.levels.fx, this.levels.music);
    this.level();
    if (this.want) this.play(this.want);
  }
  volume(fx: number, music: number): void {
    if (this.outside && this.levels.music !== music) this.outside.musicVolume(music * 0.6);
    this.levels = { fx, music };
    if (!this.ctx) return;
    this.fx.gain.setTargetAtTime(fx * 0.9, this.ctx.currentTime, 0.05);
    this.music.gain.setTargetAtTime(music * 0.62, this.ctx.currentTime, 0.05);
  }
  /** No VeyVox a música toca por ele, e o volume geral é o dele. */
  outside: { music(name: string, volume: number): void; musicVolume(v: number): void; level(): number } | null = null;
  private muted = false;
  mute(on: boolean): void { this.muted = on; this.level(); }
  level(): void { if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.outside?.level() ?? 1, this.ctx.currentTime, 0.04); }

  /** Força do grave da música agora, de 0 a 1. */
  beat(): number {
    if (this.outside) return (0.5 + 0.5 * Math.cos(performance.now() * 0.0131)) ** 8 * Math.min(1, this.levels.music * 2);
    if (!this.ear || !this.song) return 0;
    this.ear.getByteFrequencyData(this.bins);
    const v = (this.bins[0] + this.bins[1]) / 510;
    this.avg += (v - this.avg) * 0.04;
    this.hit = Math.max(this.hit * 0.82, Math.min(1, Math.max(0, (v - this.avg) * 5)));
    return this.hit;
  }

  // ---- Música
  play(name: string): void {
    if (this.outside) { if (this.want !== name) this.outside.music(name, this.levels.music * 0.6); this.want = name; return; }
    this.want = name;
    const c = this.ctx;
    if (!c || this.song?.name === name) return;
    this.fade();
    let p = this.songs.get(name);
    if (!p) { p = fetch(`${import.meta.env.BASE_URL}music/${name}.mp3`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }).then((b) => c.decodeAudioData(b)); this.songs.clear(); this.songs.set(name, p); }
    p.then((buffer) => {
      if (this.want !== name || this.song?.name === name) return;
      const node = c.createBufferSource(), gain = c.createGain();
      node.buffer = buffer; node.loop = true; node.loopStart = 0.2; node.loopEnd = 60.2;
      gain.gain.setValueAtTime(0, c.currentTime); gain.gain.linearRampToValueAtTime(1, c.currentTime + 0.8);
      node.connect(gain).connect(this.music); node.start(0, 0.06);
      this.song = { name, node, gain };
    }).catch(() => { this.songs.delete(name); });
  }
  private fade(): void {
    const s = this.song, c = this.ctx;
    if (!s || !c) return;
    s.gain.gain.cancelScheduledValues(c.currentTime); s.gain.gain.setTargetAtTime(0, c.currentTime, 0.18); s.node.stop(c.currentTime + 1);
    this.song = null;
  }

  // ---- Motor
  startEngine(): void {
    const c = this.ctx;
    if (!c || this.engine) return;
    const osc = (type: OscillatorType, f: number) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
    const hiss = (type: BiquadFilterType, f: number, q: number, to: AudioNode) => { const n = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); n.buffer = this.noise; n.loop = true; n.start(0, Math.random()); b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; n.connect(b).connect(g).connect(to); return [g, b] as const; };
    const out = c.createGain(), filter = c.createBiquadFilter(), duck = c.createBiquadFilter(), mix = c.createGain(), shape = c.createWaveShaper(), curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) curve[i] = Math.tanh(((i / 255) * 2 - 1) * 2.6);
    shape.curve = curve; filter.type = 'lowpass'; filter.Q.value = 3; duck.type = 'lowpass'; duck.frequency.value = 18000; mix.gain.value = 0.24; out.gain.value = 0;
    const a = osc('sawtooth', 60), b = osc('sawtooth', 60.7), sub = osc('triangle', 30), whine = osc('sine', 400), whineG = c.createGain();
    whineG.gain.value = 0;
    a.connect(mix); b.connect(mix); sub.connect(mix); mix.connect(shape).connect(filter).connect(out); whine.connect(whineG).connect(out);
    const [wind, windF] = hiss('bandpass', 700, 0.5, out), [jet, jetF] = hiss('lowpass', 900, 1, out), [skid, skidF] = hiss('bandpass', 2400, 6, out);
    out.connect(duck).connect(this.fx);
    out.gain.linearRampToValueAtTime(1, c.currentTime + 0.5);
    this.engine = { out, a, b, sub, filter, wind, windF, jet, jetF, skid, skidF, whine, whineG, duck };
  }
  ride(r: Ride): void {
    const e = this.engine, c = this.ctx;
    if (!e || !c) return;
    const t = c.currentTime, k = Math.min(1.35, r.speed / 105), to = (p: AudioParam, v: number, q = 0.05) => p.setTargetAtTime(v, t, q);
    // Marchas de mentira: o tom sobe, cai um pouco e sobe de novo.
    const gear = Math.min(4, Math.floor(k * 4.2)), within = k * 4.2 - gear, f = 48 + gear * 15 + within * 46 + r.boost * 26;
    to(e.a.frequency, f); to(e.b.frequency, f * 1.012 + 0.6); to(e.sub.frequency, f / 2);
    to(e.filter.frequency, 260 + k * 1500 + r.throttle * 700 + r.boost * 1600);
    to(e.wind.gain, 0.02 + k * k * 0.16); to(e.windF.frequency, 420 + k * 1300);
    to(e.jet.gain, r.dead ? 0 : r.throttle * 0.12 + r.boost * 0.55, r.boost ? 0.03 : 0.12); to(e.jetF.frequency, 500 + k * 900 + r.boost * 2200);
    to(e.skid.gain, r.drift ? 0.05 + Math.min(0.12, r.charge * 0.045) : 0, 0.06); to(e.skidF.frequency, 1700 + r.charge * 900);
    to(e.whine.frequency, 380 + k * 1150 + r.boost * 500); to(e.whineG.gain, r.dead ? 0 : 0.012 + k * 0.016);
    to(e.duck.frequency, r.dead ? 420 : 18000, 0.06);
  }
  stopEngine(): void {
    const e = this.engine, c = this.ctx;
    if (!e || !c) return;
    e.out.gain.cancelScheduledValues(c.currentTime); e.out.gain.setTargetAtTime(0, c.currentTime, 0.12);
    setTimeout(() => e.out.disconnect(), 900);
    for (const o of [e.a, e.b, e.sub, e.whine]) o.stop(c.currentTime + 0.8);
    this.engine = null;
  }

  // ---- Peças dos efeitos
  private tone(type: OscillatorType, from: number, to: number, time: number, gain: number, at = 0, attack = 0.004): void {
    const c = this.ctx;
    if (!c || gain <= 0.001) return;
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(12, to), t + time);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + time);
    o.connect(g).connect(this.fx); o.start(t); o.stop(t + time + 0.02);
  }
  private burst(type: BiquadFilterType, from: number, to: number, time: number, gain: number, q = 0.8, at = 0, attack = 0.004): void {
    const c = this.ctx;
    if (!c || gain <= 0.001) return;
    const n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + at;
    n.buffer = this.noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + time);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + time);
    n.connect(f).connect(g).connect(this.fx); n.start(t, Math.random() * 1.2, time + 0.05);
  }
  /** Não repete o mesmo som dentro do intervalo. */
  private free(key: string, gap: number): boolean { const t = performance.now() / 1000; if (t - (this.last.get(key) ?? -9) < gap) return false; this.last.set(key, t); return true; }

  explosion(v: number): void {
    this.tone('sine', 150, 26, 1.0, v * 1.1); this.tone('triangle', 90, 30, 0.5, v * 0.6);
    this.burst('lowpass', 5200, 90, 1.5, v * 1.15, 0.5); this.burst('highpass', 3000, 900, 0.16, v * 0.5); this.burst('bandpass', 900, 200, 0.8, v * 0.35, 1.2, 0.09);
    for (let i = 0; i < 5; i++) this.burst('bandpass', 2600 + Math.random() * 3000, 1500, 0.07, v * 0.14, 5, 0.25 + Math.random() * 0.6);
  }

  event(e: RaceEvent, near: number, me: boolean): void {
    if (!this.ctx) return;
    const v = me ? 1 : near * near * 0.55;
    if (v < 0.02) return;
    switch (e.type) {
      case 'take': if (me) { [660, 880, 1320].forEach((f, i) => this.tone('triangle', f, f, 0.16, 0.2, i * 0.055)); this.burst('highpass', 5000, 9000, 0.3, 0.12); for (let i = 0; i < 8; i++) this.tone('square', 900 + (i % 4) * 160, 900 + (i % 4) * 160, 0.035, 0.035, 0.1 + i * 0.1); } break;
      case 'pad': this.burst('bandpass', 400, 3200, 0.55, v * 0.55, 1.1, 0, 0.05); this.tone('sawtooth', 120, 620, 0.35, v * 0.12); break;
      case 'drift': this.burst('bandpass', 700, 4200, 0.4, v * (0.25 + e.level * 0.12), 1.2); this.tone('sawtooth', 200 + e.level * 90, 900 + e.level * 260, 0.26, v * 0.1); break;
      case 'start': if (e.good) this.burst('bandpass', 500, 4000, 0.7, v * 0.6, 1); else { this.tone('square', 90, 30, 0.6, v * 0.25); this.burst('lowpass', 900, 120, 0.6, v * 0.4); } break;
      case 'lap': if (me) [784, 988, 1175, e.best ? 1568 : 1175].forEach((f, i) => this.tone('triangle', f, f, 0.24, 0.2, i * 0.09)); break;
      case 'finish': if (me) { this.cheer(); [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => { this.tone('sawtooth', f, f, 0.34, 0.11, i * 0.13); this.tone('triangle', f / 2, f / 2, 0.34, 0.16, i * 0.13); }); } break;
      case 'wall': if (e.power > 0.04 && this.free('wall' + e.seat, 0.11)) { this.burst('bandpass', 1900, 500, 0.16 + e.power * 0.3, v * (0.18 + e.power * 0.7), 1); this.tone('triangle', 170, 46, 0.2 + e.power * 0.2, v * e.power * 0.9); } break;
      case 'bump': if (this.free('bump', 0.08)) { this.tone('triangle', 210, 60, 0.18, v * (0.15 + e.power * 0.6)); this.burst('bandpass', 2400, 700, 0.12, v * (0.1 + e.power * 0.5), 1.4); } break;
      case 'fire':
        if (e.item === 'turbo') { this.burst('lowpass', 600, 5200, 1.1, v * 0.75, 1, 0, 0.03); this.tone('sawtooth', 80, 420, 0.7, v * 0.2); this.tone('sine', 120, 38, 0.5, v * 0.7); }
        else if (e.item === 'missil') { this.burst('bandpass', 3800, 500, 0.9, v * 0.6, 0.8); this.tone('sawtooth', 900, 130, 0.5, v * 0.13); this.tone('sine', 190, 50, 0.25, v * 0.5); }
        else if (e.item === 'mina') { this.tone('square', 320, 210, 0.09, v * 0.12); this.tone('sine', 900, 900, 0.06, v * 0.2, 0.16); this.tone('sine', 900, 900, 0.06, v * 0.2, 0.3); }
        else if (e.item === 'escudo') { [392, 587, 784].forEach((f, i) => this.tone('sine', f, f * 1.01, 0.7, v * 0.16, i * 0.05, 0.05)); this.burst('bandpass', 900, 3600, 0.6, v * 0.18, 4); }
        else { this.tone('sine', 420, 28, 1.1, v * 0.9); this.tone('sawtooth', 1600, 90, 0.7, v * 0.14); this.burst('bandpass', 300, 5200, 0.8, v * 0.4, 1.6); for (let i = 0; i < 7; i++) this.burst('highpass', 5000, 3000, 0.04, v * 0.25, 1, 0.08 + Math.random() * 0.5); }
        break;
      case 'hit':
        if (e.blocked) { this.burst('highpass', 3200, 6400, 0.5, v * 0.4); [1900, 2500, 3300, 4100].forEach((f, i) => this.tone('sine', f, f * 0.8, 0.3, v * 0.1, i * 0.03)); this.tone('sine', 240, 60, 0.3, v * 0.6); }
        else if (e.id) this.explosion(v);
        else for (let i = 0; i < 9; i++) this.burst('bandpass', 3000 + Math.random() * 3000, 900, 0.05, v * 0.35, 3, i * 0.055);
    }
  }
  /** Contagem da largada: três bipes e o agudo do verde. */
  count(go: boolean): void { if (go) { this.tone('square', 1046, 1046, 0.6, 0.11); this.tone('triangle', 1568, 1568, 0.7, 0.24); this.tone('sine', 130, 40, 0.5, 0.6); } else { this.tone('square', 523, 523, 0.2, 0.09); this.tone('triangle', 523, 523, 0.26, 0.24); } }
  driftLevel(level: number): void { this.tone('triangle', 500 + level * 260, 700 + level * 340, 0.14, 0.16); }
  lockOn(): void { if (this.free('lock', 0.22)) this.tone('square', 1300, 1300, 0.06, 0.07); }
  private cheer(): void { this.burst('bandpass', 900, 1300, 2.6, 0.35, 0.7, 0, 0.4); this.burst('bandpass', 2000, 1500, 2.2, 0.14, 0.9, 0.2, 0.4); }
  ui(kind: 'move' | 'ok' | 'back' | 'paint' | 'no'): void {
    if (kind === 'move') this.tone('triangle', 620, 740, 0.05, 0.07);
    else if (kind === 'ok') { this.tone('triangle', 520, 780, 0.1, 0.15); this.burst('bandpass', 1200, 3400, 0.14, 0.09, 1.5); }
    else if (kind === 'back') this.tone('triangle', 560, 330, 0.1, 0.13);
    else if (kind === 'paint') { this.burst('highpass', 4200, 6800, 0.16, 0.1); this.tone('sine', 880, 1180, 0.06, 0.06); }
    else this.tone('square', 190, 150, 0.14, 0.08);
  }
}
export const sound = new Sound();
