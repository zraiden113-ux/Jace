import type { ThemeId } from '../../sim/tracks';

export interface SkyLook {
  top: string;
  mid: string;
  horizon: string;
  ground: string;
  sun: [number, number, number];
  sunColor: string;
  sunSize: number;
  glow: number;
  stars: number;
  clouds: number;
  cloudColor: string;
  aurora: number;
  nebula: number;
}
export interface RoadLook {
  base: string;
  line: string;
  accent: string;
  accent2: string;
  rough: number;
  wet: number;
  /** 0 asfalto, 1 placas hexagonais, 2 concreto em lajes, 3 metal. */
  pattern: number;
  wall: string;
  /** Força do brilho dos filetes. */
  power: number;
}
export type Ambient = 'none' | 'rain' | 'snow' | 'embers' | 'dust' | 'fireflies' | 'stars';
export interface Theme {
  sky: SkyLook;
  road: RoadLook;
  fog: string;
  /** Densidade: 0,0004 ainda deixa ver 2 km. */
  fogDensity: number;
  light: string;
  lightPower: number;
  hemi: [string, string, number];
  env: number;
  exposure: number;
  bloom: number;
  ambient: Ambient;
  /** Cor de destaque nos menus. */
  ui: string;
}

export const THEMES: Record<ThemeId, Theme> = {
  orbita: {
    sky: { top: '#02030a', mid: '#050818', horizon: '#0b1230', ground: '#02030a', sun: [0.5, 0.42, 0.62], sunColor: '#fff3df', sunSize: 0.9994, glow: 0.35, stars: 1, clouds: 0, cloudColor: '#000000', aurora: 0, nebula: 0.9 },
    road: { base: '#2a2f3a', line: '#eaf3ff', accent: '#4f8dff', accent2: '#ffb02e', rough: 0.42, wet: 0, pattern: 1, wall: '#c9cfd8', power: 2.4 },
    fog: '#050814', fogDensity: 0.00005, light: '#fff4e4', lightPower: 3.6, hemi: ['#5f86d8', '#1b2030', 0.6], env: 0.7, exposure: 1.0, bloom: 0.55, ambient: 'stars', ui: '#6fa0ff',
  },
  neon: {
    sky: { top: '#070618', mid: '#120c2e', horizon: '#3b1b52', ground: '#0a0714', sun: [-0.4, 0.5, 0.5], sunColor: '#9fb4ff', sunSize: 0.9996, glow: 0.12, stars: 0.25, clouds: 0.55, cloudColor: '#3a2250', aurora: 0, nebula: 0 },
    road: { base: '#15171d', line: '#f4f0ff', accent: '#ff2f92', accent2: '#21d9ff', rough: 0.3, wet: 1, pattern: 0, wall: '#20222c', power: 3 },
    fog: '#170d2b', fogDensity: 0.0006, light: '#a9b6ff', lightPower: 1.9, hemi: ['#8a96e8', '#5a2a58', 0.7], env: 0.6, exposure: 1.1, bloom: 0.42, ambient: 'rain', ui: '#ff4fa3',
  },
  baia: {
    sky: { top: '#1b63c4', mid: '#4f9fe6', horizon: '#c9e9f5', ground: '#2e7f95', sun: [0.45, 0.62, 0.42], sunColor: '#fff6dc', sunSize: 0.9993, glow: 0.3, stars: 0, clouds: 0.5, cloudColor: '#ffffff', aurora: 0, nebula: 0 },
    road: { base: '#9a9fa2', line: '#ffffff', accent: '#ffc61a', accent2: '#00b3a4', rough: 0.7, wet: 0, pattern: 2, wall: '#f1f0ea', power: 1.1 },
    fog: '#bfe3ee', fogDensity: 0.00021, light: '#fff3d6', lightPower: 3.5, hemi: ['#e4eefa', '#7fa6a8', 1.1], env: 0.6, exposure: 0.92, bloom: 0.22, ambient: 'none', ui: '#ffc61a',
  },
  canion: {
    sky: { top: '#2b2a63', mid: '#b2526a', horizon: '#ffb267', ground: '#7a3a26', sun: [-0.72, 0.2, 0.5], sunColor: '#ffcf8a', sunSize: 0.9988, glow: 0.5, stars: 0.12, clouds: 0.5, cloudColor: '#ff9a72', aurora: 0, nebula: 0 },
    road: { base: '#5d504c', line: '#fff0d8', accent: '#ff7a1f', accent2: '#ffd24a', rough: 0.78, wet: 0, pattern: 0, wall: '#8d5a42', power: 1.7 },
    fog: '#e8935f', fogDensity: 0.00036, light: '#ffb871', lightPower: 3.7, hemi: ['#d3a6c0', '#9a5238', 1.5], env: 0.95, exposure: 1.02, bloom: 0.35, ambient: 'dust', ui: '#ff8b3d',
  },
  geleira: {
    sky: { top: '#050b22', mid: '#0d2746', horizon: '#3b7f99', ground: '#7fa6bb', sun: [0.55, 0.34, -0.5], sunColor: '#d5eaff', sunSize: 0.9996, glow: 0.2, stars: 0.9, clouds: 0.15, cloudColor: '#35546a', aurora: 1, nebula: 0 },
    road: { base: '#3c4f5e', line: '#f4fcff', accent: '#4dffd2', accent2: '#8a7dff', rough: 0.34, wet: 0.35, pattern: 1, wall: '#a9c9d8', power: 2.3 },
    fog: '#3f7186', fogDensity: 0.00036, light: '#c9e4ff', lightPower: 2.3, hemi: ['#6fd0d8', '#7f9fb4', 1.25], env: 0.95, exposure: 1.0, bloom: 0.32, ambient: 'snow', ui: '#5ff0d0',
  },
  mata: {
    sky: { top: '#3f86a4', mid: '#93c6c2', horizon: '#f8e9b4', ground: '#3d5a35', sun: [0.6, 0.36, 0.45], sunColor: '#fff0b8', sunSize: 0.9989, glow: 0.42, stars: 0, clouds: 0.45, cloudColor: '#fffbe6', aurora: 0, nebula: 0 },
    road: { base: '#474b43', line: '#f5f4dc', accent: '#b9ff3a', accent2: '#ffb52e', rough: 0.62, wet: 0.4, pattern: 2, wall: '#6f7460', power: 1.6 },
    fog: '#cfd9ac', fogDensity: 0.0008, light: '#ffe5a4', lightPower: 3.9, hemi: ['#d2ecd0', '#3b5230', 1.2], env: 0.8, exposure: 0.95, bloom: 0.35, ambient: 'fireflies', ui: '#a8e83a',
  },
  forja: {
    sky: { top: '#0a0709', mid: '#1d1013', horizon: '#6b230f', ground: '#ff5a12', sun: [0.3, 0.7, -0.4], sunColor: '#ff9a5a', sunSize: 1.1, glow: 0, stars: 0, clouds: 0.9, cloudColor: '#3a0f07', aurora: 0, nebula: 0 },
    road: { base: '#3b3b3e', line: '#ffe0c0', accent: '#ff4a10', accent2: '#ffc02e', rough: 0.46, wet: 0, pattern: 3, wall: '#3a3330', power: 2.8 },
    fog: '#2c100c', fogDensity: 0.00066, light: '#ffe0c4', lightPower: 2.3, hemi: ['#6d6270', '#ff7a36', 1.0], env: 0.75, exposure: 1.12, bloom: 0.42, ambient: 'embers', ui: '#ff6a2a',
  },
};
