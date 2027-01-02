import { Vector3 } from 'three';
import type { BodyInfo } from './body';

/** O recorte do porta-malas: o que vira tampa, a largura em cada altura, a dobradiça e quanto abre. */
export interface Boot {
  front: number;
  floor: number;
  half(y: number): number;
  hinge: Vector3;
  open: number;
  /** Altura livre embaixo da tampa aberta, entre duas distâncias do centro. */
  room(from: number, to: number): number;
}

/** A tampa leva o vidro de trás junto, como num liftback: aberta ela fica deitada, e o aerofólio continua em pé. */
export function bootOf(info: BodyInfo): Boot {
  const { shape: s } = info, { L, W } = s, rh = s.cabin[2];
  const front = Math.min(rh - 0.045, -0.33 * L), floor = info.plate + 0.078;
  const low = 0.72 * W * Math.min(1, s.tailW / 0.93), high = Math.min(low, info.railX(Math.min(rh, front)) - 0.035), y1 = info.beltY(-L + 0.35), y2 = Math.max(y1 + 0.1, info.height(0, front) - 0.05);
  const half = (y: number) => (y > y1 ? low + (high - low) * Math.min(1, (y - y1) / (y2 - y1)) : low);
  const hinge = new Vector3(0, info.height(0, front) - 0.01, -front), tail = -info.tailF(0, floor), open = Math.atan2(hinge.y - floor, tail - hinge.z) + 0.2;
  const room = (from: number, to: number) => {
    let y = Infinity;
    const c = Math.cos(open), n = Math.sin(open), test = (z: number, h: number) => { const a = z - hinge.z, b = h - hinge.y, q = hinge.z + a * c + b * -n, v = hinge.y + b * c + a * n; if (-q <= Math.max(from, to) + 0.06 && -q >= Math.min(from, to) - 0.06) y = Math.min(y, v); };
    for (let i = 0; i <= 60; i++) { const z = hinge.z + ((tail - hinge.z) * i) / 60, h = info.height(0, -z); if (h) test(z, h); test(tail, floor + ((info.height(0, -tail + 0.1) - floor) * i) / 60); }
    return y;
  };
  return { front, floor, half, hinge, open, room };
}
