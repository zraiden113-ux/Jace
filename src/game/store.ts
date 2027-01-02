import { create } from 'zustand';
import type { RoomState } from '../net/room';
import { cleanName, type Rules } from '../net/room';
import { CARS } from '../sim/cars';
import { CIRCUITS } from '../sim/tracks';
import type { Quality } from '../three/stage';
import { factoryLook, packLook, readLook, type Look } from './look';

export type Screen = 'title' | 'garage' | 'track' | 'lobby' | 'race';
export interface Settings { quality: Quality; auto: boolean; fx: number; music: number; shake: number; fps: boolean; tags: boolean }
export interface RecordRow { lap: number; lapCar: number; race: Record<number, number> }
export interface ResultRow { seat: number; name: string; car: number; color: string; time: number; best: number; gone: boolean; bot: boolean; me: boolean }
export interface RoomView { code: string; me: number; host: boolean; state: RoomState; waiting: string[] }

interface State {
  screen: Screen;
  panel: null | 'settings' | 'pause' | 'join' | 'tracks' | 'controls';
  settings: Settings;
  name: string;
  look: Look;
  /** Cada carro lembra como foi montado. */
  looks: Record<number, number[]>;
  rules: Rules;
  records: Record<string, RecordRow>;
  room: RoomView | null;
  busy: string;
  toast: { text: string; bad: boolean; id: number } | null;
  loading: number | null;
  results: { rows: ResultRow[]; over: boolean; place: number; newLap: boolean; newRace: boolean } | null;
  /** Aba da garagem, para a câmera mostrar a peça certa. */
  tab: string;
  seenHelp: boolean;
  /** Jogando dentro de uma chamada do VeyVox: a sala é a da chamada, sem código. */
  call: boolean;
}

const KEY = 'jace-gp';
const num = (v: unknown, a: number, b: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
/** Celular e tablet começam mais leves. */
const weak = () => matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency ?? 8) <= 4;

/** Onde os ajustes ficam. No VeyVox a página não tem armazenamento próprio, e quem guarda é ele. */
let keep = (text: string): void => { localStorage.setItem(KEY, text); };
function load(text?: string): Partial<State> {
  let d: Record<string, unknown> = {};
  try { d = JSON.parse(text ?? localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>; } catch { /* sem armazenamento, começa do zero */ }
  const s = (d.settings ?? {}) as Partial<Settings>, r = (d.rules ?? {}) as Partial<Rules>, looks: Record<number, number[]> = {}, records: Record<string, RecordRow> = {};
  for (const [k, v] of Object.entries((d.looks ?? {}) as object)) if (CARS[Number(k)]) looks[Number(k)] = packLook({ ...readLook(v), car: Number(k) });
  for (const c of CIRCUITS) { const q = (d.records as Record<string, RecordRow> | undefined)?.[c.id]; if (q && typeof q.lap === 'number') records[c.id] = { lap: q.lap, lapCar: num(q.lapCar, 0, CARS.length - 1, 0), race: q.race && typeof q.race === 'object' ? q.race : {} }; }
  return {
    settings: { quality: (['low', 'medium', 'high'] as const).includes(s.quality as Quality) ? (s.quality as Quality) : weak() ? 'low' : 'high', auto: s.auto ?? true, fx: num(s.fx, 0, 1, 0.8), music: num(s.music, 0, 1, 0.5), shake: num(s.shake, 0, 1, 1), fps: !!s.fps, tags: s.tags ?? true },
    name: typeof d.name === 'string' ? cleanName(d.name) : '', look: d.look ? readLook(d.look) : factoryLook(5), looks, records, seenHelp: !!d.seenHelp,
    rules: { circuit: num(r.circuit, 0, CIRCUITS.length - 1, 2), laps: num(r.laps, 1, 9, 3), bots: num(r.bots, 0, 7, 7), level: num(r.level, 0, 2, 0) as Rules['level'], items: r.items ?? true },
  };
}

export const useGame = create<State>(() => ({
  screen: 'title', panel: null, room: null, busy: '', toast: null, loading: null, results: null, tab: 'car', call: false,
  ...(load() as Pick<State, 'settings' | 'name' | 'look' | 'looks' | 'rules' | 'records' | 'seenHelp'>),
}));
export const get = useGame.getState;
export const set = useGame.setState;
export function storeIn(text: string, save: (text: string) => void, name: string): void { keep = save; set({ ...load(text), name: cleanName(name), call: true }); }
export const STORE_KEY = KEY;

let saving: ReturnType<typeof setTimeout> | undefined;
useGame.subscribe((s, old) => {
  if (s.settings === old.settings && s.name === old.name && s.look === old.look && s.looks === old.looks && s.rules === old.rules && s.records === old.records && s.seenHelp === old.seenHelp) return;
  clearTimeout(saving);
  saving = setTimeout(() => {
    const { settings, name, look, looks, rules, records, seenHelp } = get();
    try { keep(JSON.stringify({ settings, name, look: packLook(look), looks, rules, records, seenHelp })); } catch { /* modo privado */ }
  }, 250);
});

let toastId = 0;
export function toast(text: string, bad = false): void {
  const id = ++toastId;
  set({ toast: { text, bad, id } });
  setTimeout(() => { if (get().toast?.id === id) set({ toast: null }); }, 4200);
}
export const pilot = () => get().name || 'Piloto';
