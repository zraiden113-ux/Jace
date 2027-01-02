import type { Racer } from '../sim/race';

/** O estado de um carro em 24 bytes. */
export interface Snapshot {
  seat: number; time: number;
  s: number; x: number; h: number; psi: number; vs: number; vx: number; yaw: number;
  drift: number; brake: boolean; throttle: number; steer: number;
  boost: number; charge: number; stun: number; dead: number; shield: number;
}
const HEAD = 8, CAR = 24, STATE = 1;
const i16 = (v: number) => Math.max(-32767, Math.min(32767, Math.round(v)));
const u8 = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

export function packStates(racers: Racer[], time: number): Uint8Array {
  const bytes = new Uint8Array(HEAD + racers.length * CAR), d = new DataView(bytes.buffer);
  d.setUint8(0, STATE); d.setUint8(1, racers.length); d.setFloat32(4, time);
  racers.forEach((r, i) => {
    const o = HEAD + i * CAR, b = r.body;
    d.setUint8(o, r.seat);
    d.setUint8(o + 1, (b.drift > 0 ? 1 : b.drift < 0 ? 2 : 0) | (r.input.brake > 0.1 ? 4 : 0) | (Math.round(r.input.throttle * 7) << 3));
    d.setFloat32(o + 2, b.s);
    [b.x * 1000, b.h * 1e4, b.psi * 1e4, b.vs * 100, b.vx * 100, b.yaw * 1000].forEach((v, k) => d.setInt16(o + 6 + k * 2, i16(v)));
    d.setUint8(o + 18, u8(b.boost * 50)); d.setUint8(o + 19, u8(b.charge * 50)); d.setUint8(o + 20, u8(b.stun * 100)); d.setUint8(o + 21, u8(b.dead * 100)); d.setUint8(o + 22, u8(b.shield * 25));
    d.setInt8(o + 23, Math.max(-100, Math.min(100, Math.round(r.input.steer * 100))));
  });
  return bytes;
}

/** Nulo se o pacote não fizer sentido: ele vem de outra máquina. */
export function readStates(bytes: Uint8Array): Snapshot[] | null {
  if (bytes.length < HEAD || bytes[0] !== STATE || bytes.length !== HEAD + bytes[1] * CAR) return null;
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), time = d.getFloat32(4), out: Snapshot[] = [];
  for (let i = 0; i < bytes[1]; i++) {
    const o = HEAD + i * CAR, f = d.getUint8(o + 1), q = (k: number) => d.getInt16(o + 6 + k * 2), s = d.getFloat32(o + 2);
    if (!Number.isFinite(s) || !Number.isFinite(time)) return null;
    out.push({
      seat: d.getUint8(o), time, s, x: q(0) / 1000, h: q(1) / 1e4, psi: q(2) / 1e4, vs: q(3) / 100, vx: q(4) / 100, yaw: q(5) / 1000,
      drift: f & 1 ? 1 : f & 2 ? -1 : 0, brake: !!(f & 4), throttle: ((f >> 3) & 7) / 7, steer: d.getInt8(o + 23) / 100,
      boost: d.getUint8(o + 18) / 50, charge: d.getUint8(o + 19) / 50, stun: d.getUint8(o + 20) / 100, dead: d.getUint8(o + 21) / 100, shield: d.getUint8(o + 22) / 25,
    });
  }
  return out;
}
