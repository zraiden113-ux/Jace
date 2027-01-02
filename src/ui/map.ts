import { newFrame } from '../sim/track';
import { trackOf } from '../sim/tracks';

/** O traçado visto de cima, já enquadrado em 0 a 100. */
export interface Outline { path: string; at(s: number): [number, number] }
const made = new Map<number, Outline>();
export function outlineOf(circuit: number): Outline {
  const old = made.get(circuit);
  if (old) return old;
  const t = trackOf(circuit), f = newFrame(), n = 260, pts: [number, number][] = [];
  let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
  for (let i = 0; i < n; i++) { t.frame((i / n) * t.length, f); pts.push([f.px, f.pz]); a = Math.min(a, f.px); b = Math.max(b, f.px); c = Math.min(c, f.pz); d = Math.max(d, f.pz); }
  const k = 88 / Math.max(b - a, d - c), ox = 50 - ((a + b) / 2) * k, oy = 50 - ((c + d) / 2) * k, to = (x: number, z: number): [number, number] => [x * k + ox, z * k + oy];
  const out: Outline = { path: 'M' + pts.map(([x, z]) => to(x, z).map((v) => v.toFixed(1)).join(' ')).join('L') + 'Z', at: (s) => { t.frame(s, f); return to(f.px, f.pz); } };
  made.set(circuit, out);
  return out;
}
export const clock = (t: number) => { if (!(t > 0)) return '–:––.–––'; const ms = Math.round(t * 1000), m = Math.floor(ms / 60000); return `${m}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`; };
