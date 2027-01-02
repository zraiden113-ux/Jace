import { describe, expect, it } from 'vitest';
import { factoryLook } from '../src/game/look';
import type { Link } from '../src/net/link';
import { Room, type Net } from '../src/net/room';
import { Match, type Setup, type Wire } from '../src/game/match';
import { packStates, readStates } from '../src/net/wire';
import { DT, type RaceEvent } from '../src/sim/race';
import { rng } from '../src/sim/math';
import { trackOf } from '../src/sim/tracks';

/** Duas páginas ligadas por uma rede ruim: atraso, variação, perda e relógios diferentes. */
function play(latency: number, jitter: number, loss: number, seconds: number, circuit = 0) {
  const rand = rng(11), setup: Setup = { circuit, laps: 2, level: 2, items: true, seed: 5, cars: [0, 1, 2, 3].map((seat) => ({ seat, name: 'P' + seat, look: factoryLook(seat), owner: seat % 2, bot: true })) };
  let now = 0;
  const queue: { at: number; fn: () => void }[] = [], matches: Match[] = [], later: number[] = [0, 0];
  const wire = (me: number): Wire => ({
    me, host: me === 0, clock: () => now,
    sendStates: (b) => { if (rand() > loss) queue.push({ at: now + latency + rand() * jitter, fn: () => matches[1 - me].receiveStates(readStates(b)!) }); },
    sendEvent: (e: RaceEvent) => { later[me] = Math.max(later[me], now + latency + rand() * jitter); queue.push({ at: later[me], fn: () => matches[1 - me].receiveEvent(e) }); },
  });
  for (const me of [0, 1]) { const m = new Match(trackOf(circuit), setup, wire(me)); m.startAt = 4; matches.push(m); }
  let back = 0, worst = 0, lateral = 0, own = 0, n = 0, sum = 0;
  const prev = new Map<string, { s: number; x: number; real: number }>();
  while (now < seconds) {
    now += 1 / 60;
    queue.filter((q) => q.at <= now).sort((a, b) => a.at - b.at).forEach((q) => { queue.splice(queue.indexOf(q), 1); q.fn(); });
    for (const m of matches) m.advance(1 / 60);
    matches.forEach((m, i) => m.remotes.forEach((_r, seat) => {
      const b = m.race.bySeat(seat)!.body, real = matches[1 - i].race.bySeat(seat)!.body, k = i + '/' + seat, p = prev.get(k);
      if (p && m.race.time > 1) { back = Math.max(back, p.s - b.s); lateral = Math.max(lateral, Math.abs(b.x - p.x)); own = Math.max(own, Math.abs(real.x - p.real)); const d = Math.abs(b.s - real.s); worst = Math.max(worst, d); sum += d; n++; }
      prev.set(k, { s: b.s, x: b.x, real: real.x });
    }));
  }
  return { back, worst, lateral, own, mean: sum / n, matches };
}

describe('rede', () => {
  it('guarda o estado de um carro em 24 bytes sem perder precisão visível', () => {
    const { matches } = play(0.02, 0, 0, 8), r = matches[0].race.racers[0], q = readStates(packStates([r], 3.5))![0];
    expect(q.s).toBeCloseTo(r.body.s, 2); expect(q.x).toBeCloseTo(r.body.x, 2); expect(q.vs).toBeCloseTo(r.body.vs, 1); expect(q.time).toBe(3.5);
  });
  it('recusa pacote torto', () => { expect(readStates(new Uint8Array([1, 9, 0]))).toBeNull(); expect(readStates(new Uint8Array(0))).toBeNull(); });
  for (const [name, a, b, c] of [['boa', 0.03, 0.01, 0], ['comum', 0.08, 0.04, 0.03], ['ruim', 0.15, 0.1, 0.12]] as const)
    it(`rede ${name}: o carro dos outros nunca volta para trás nem pula`, () => {
      const r = play(a, b, c, 45, 1);
      console.log(name, 'volta', r.back.toFixed(3), 'erro médio', r.mean.toFixed(2), 'pior', r.worst.toFixed(1), 'lado', r.lateral.toFixed(3), 'do dono', r.own.toFixed(3));
      expect(r.back).toBe(0);
      expect(r.mean).toBeLessThan(c > 0.1 ? 2.5 : 1.5);
      expect(r.lateral).toBeLessThan(r.own + 0.3);
    });
  it('as duas páginas concordam no resultado', () => {
    const { matches } = play(0.08, 0.04, 0.03, 130), times = matches.map((m) => m.race.racers.map((r) => +r.time.toFixed(3)));
    expect(times[0].every((t) => t > 0)).toBe(true);
    expect(times[1]).toEqual(times[0]);
    void DT;
  });
});

describe('sala', () => {
  const pair = (): [Link, Link] => {
    const make = (): Link => ({ send: () => {}, sendFast: () => {}, onMessage: () => {}, onFast: () => {}, onClose: () => {}, close: () => {} });
    const a = make(), b = make();
    const tie = (x: Link, y: Link) => { x.send = (m) => { const c = JSON.parse(JSON.stringify(m)) as unknown; setTimeout(() => y.onMessage(c), 1); }; x.sendFast = (m) => setTimeout(() => y.onFast(m), 1); x.close = () => setTimeout(() => y.onClose(), 1); };
    tie(a, b); tie(b, a);
    return [a, b];
  };
  const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
  it('leva a aparência certa, separa nomes iguais, larga junto e avisa quem sai', async () => {
    let door: (l: Link) => void = () => {};
    const net: Net = { host: async (_c, on) => { door = on; return { close: () => {} }; }, join: async () => { const [a, b] = pair(); door(a); return b; } };
    const rules = { circuit: 0, laps: 2, bots: 2, level: 1 as const, items: true }, look = { ...factoryLook(13), sound: 5, paint: 9 };
    const host = await Room.create(net, { name: 'Ana', look: factoryLook(3) }, rules), guest = await Room.join(net, host.code, { name: 'Ana', look }, rules);
    await wait();
    expect(guest.state.players.map((p) => p.name)).toEqual(['Ana', 'Ana 2']);
    expect(host.state.players[1].look).toEqual(look);
    expect(host.canStart).toBe(false);
    guest.setMe({ ready: true }); await wait();
    const setups: Setup[] = [], starts: number[] = [], left: string[] = [];
    for (const r of [host, guest]) { r.onSetup = (s) => { setups.push(s); r.loaded(); }; r.onGo = (t) => starts.push(t); }
    host.onLeft = (_i, n) => left.push(n);
    host.start(); await wait(60);
    expect(setups).toHaveLength(2); expect(setups[1]).toEqual(setups[0]); expect(setups[0].cars).toHaveLength(4);
    expect(setups[0].cars.find((c) => c.owner === 1)?.look).toEqual(look);
    expect(starts[0]).toBe(starts[1]);
    // Quem chega com a corrida andando entra na sala, mas não segura nem recebe a largada.
    const late = await Room.join(net, host.code, { name: 'Bia', look }, rules); let called = false;
    late.onGo = () => { called = true; };
    await wait();
    expect(host.waiting).toEqual([]); expect(called).toBe(false); expect(late.state.racing).toBe(true);
    late.close(); await wait(); left.length = 0;
    guest.close(); await wait();
    expect(left).toEqual(['Ana 2']); expect(host.state.players).toHaveLength(1);
    host.close();
  });
});
