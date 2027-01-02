export type FrontLight = 'round' | 'quad' | 'rect' | 'slit' | 'claw' | 'bar' | 'almond' | 'blade' | 'split';
export type RearLight = 'round' | 'quadRound' | 'block' | 'slit' | 'bar' | 'hook' | 'column' | 'arrow';
export type Grille = 'none' | 'wide' | 'hex' | 'twin' | 'slots' | 'smile' | 'low' | 'vee' | 'badge';

/**
 * Medidas de uma carroceria, em metros. `f` é a distância do centro para a frente; alturas contam do ponto mais baixo
 * dos anéis. As curvas são pares [f, valor], de trás para a frente.
 */
export interface Shape {
  L: number;
  W: number;
  /** Largura da traseira e do bico em relação à maior. */
  tailW: number;
  noseW: number;
  sill: [number, number][];
  /** Linha de cintura: onde a lateral vira o vidro. */
  belt: [number, number][];
  /** Centro do capô e da tampa traseira. */
  deck: [number, number][];
  H: number;
  /** Base do para-brisa, topo dele, fim do teto e base do vidro traseiro. */
  cabin: [number, number, number, number];
  roofW: number;
  /** Quanto a cabine estreita para trás. */
  cabinTaper: number;
  /** Altura da parte mais larga, entre a soleira e a cintura. */
  widest: number;
  sillIn: number;
  shoulderIn: number;
  ledge: number;
  flare: number;
  haunch: number;
  ring: number;
  axles: [number, number];
  /** Raio dos cantos da seção. Pequeno dá chapa dobrada. */
  edge: number;
  soft: number;
  nose: { round: number; dome: number; sweep: number; rake: number };
  tail: { round: number; dome: number; sweep: number; rake: number };
  front: FrontLight;
  rear: RearLight;
  grille: Grille;
  doors: 2 | 4;
  /** Altura do plástico escuro na base. */
  clad: number;
  /** Janela traseira lateral: até onde vai o vidro. */
  glassEnd: number;
  hoodLines: number;
  exhaust: 1 | 2 | 3 | 4;
  crown: number;
  bow: number;
  spoiler: number;
  roof: number;
}

const base: Shape = {
  L: 2.2, W: 0.92, tailW: 0.9, noseW: 0.84,
  sill: [[-2.2, 0.36], [-1.6, 0.25], [1.6, 0.22], [2.2, 0.27]],
  belt: [[-2.2, 0.86], [-1, 0.9], [0.8, 0.84], [2.2, 0.66]],
  deck: [[-2.2, 0.94], [-1.4, 0.98], [0.9, 0.93], [1.6, 0.86], [2.2, 0.7]],
  H: 1.38, cabin: [0.95, 0.28, -0.85, -1.55], roofW: 0.66, cabinTaper: 0.92, widest: 0.5, sillIn: 0.93, shoulderIn: 0.95, ledge: 0.05,
  flare: 0.045, haunch: 0.03, ring: 0.36, axles: [1.38, -1.34], edge: 0.09, soft: 0.13,
  nose: { round: 0.16, dome: 0.05, sweep: 0.2, rake: 0.04 }, tail: { round: 0.12, dome: 0.03, sweep: 0.1, rake: -0.04 },
  front: 'almond', rear: 'slit', grille: 'wide', doors: 4, clad: 0, glassEnd: 0.9, hoodLines: 1, exhaust: 2, crown: 0.045, bow: 0.03, spoiler: 0, roof: 0,
};
type Part = Partial<Omit<Shape, 'nose' | 'tail'>> & { nose?: Partial<Shape['nose']>; tail?: Partial<Shape['tail']> };
const make = (s: Part): Shape => ({ ...base, ...s, nose: { ...base.nose, ...s.nose }, tail: { ...base.tail, ...s.tail } });

export const SHAPES: Record<string, Shape> = {
  kard: make({
    L: 2.06, W: 0.93, H: 1.56, sill: [[-2.06, 0.44], [-1.4, 0.34], [1.4, 0.33], [2.06, 0.4]], belt: [[-2.06, 1.04], [-0.8, 1.02], [0.8, 0.96], [2.06, 0.84]],
    deck: [[-2.06, 1.08], [-1.5, 1.1], [0.85, 1.05], [1.6, 1.0], [2.06, 0.88]], cabin: [1.0, 0.32, -1.3, -1.92], roofW: 0.68, ring: 0.38, axles: [1.28, -1.24],
    clad: 0.15, flare: 0.06, haunch: 0.04, front: 'split', rear: 'hook', grille: 'hex', glassEnd: 1.45, tail: { rake: -0.1, sweep: 0.16 }, roof: 1, exhaust: 2,
  }),
  tigr: make({
    L: 2.3, W: 0.98, H: 1.66, sill: [[-2.3, 0.46], [-1.5, 0.33], [1.5, 0.32], [2.3, 0.38]], belt: [[-2.3, 1.1], [-0.8, 1.08], [0.9, 1.04], [2.3, 0.94]],
    deck: [[-2.3, 1.14], [-1.6, 1.16], [1.0, 1.14], [1.7, 1.1], [2.3, 0.99]], cabin: [1.12, 0.45, -1.5, -2.14], roofW: 0.7, ring: 0.42, axles: [1.42, -1.42],
    noseW: 0.9, tailW: 0.93, flare: 0.05, front: 'blade', rear: 'bar', grille: 'vee', glassEnd: 1.7, nose: { rake: -0.03, round: 0.14, sweep: 0.16 }, exhaust: 4, roof: 0,
  }),
  dust: make({
    L: 2.15, W: 0.97, H: 1.72, sill: [[-2.15, 0.52], [-1.4, 0.4], [1.4, 0.4], [2.15, 0.5]], belt: [[-2.15, 1.14], [-0.8, 1.12], [0.9, 1.1], [2.15, 1.04]],
    deck: [[-2.15, 1.18], [-1.6, 1.18], [0.95, 1.18], [1.6, 1.16], [2.15, 1.08]], cabin: [0.96, 0.56, -1.86, -2.08], roofW: 0.78, cabinTaper: 0.98, ring: 0.44, axles: [1.34, -1.34],
    noseW: 0.94, tailW: 0.97, flare: 0.1, haunch: 0.02, edge: 0.06, clad: 0.22, front: 'claw', rear: 'column', grille: 'slots', glassEnd: 1.72,
    nose: { rake: 0, round: 0.1, sweep: 0.08, dome: 0.02 }, tail: { round: 0.07, rake: 0, sweep: 0.03, dome: 0.01 }, roof: 1, exhaust: 2,
  }),
  citr: make({
    L: 2.4, W: 0.91, H: 1.33, sill: [[-2.4, 0.35], [-1.6, 0.24], [1.7, 0.21], [2.4, 0.26]], belt: [[-2.4, 0.9], [-1, 0.9], [0.9, 0.82], [2.4, 0.62]],
    deck: [[-2.4, 0.97], [-1.9, 0.99], [1.0, 0.9], [1.8, 0.8], [2.4, 0.65]], cabin: [1.18, 0.34, -0.82, -1.86], axles: [1.5, -1.42], roofW: 0.64,
    front: 'blade', rear: 'slit', grille: 'low', glassEnd: 1.35, nose: { sweep: 0.3, round: 0.18 }, tail: { rake: 0.07, sweep: 0.16 }, soft: 0.2, exhaust: 2,
  }),
  pulse: make({
    L: 1.9, W: 0.89, H: 1.46, sill: [[-1.9, 0.42], [-1.3, 0.3], [1.3, 0.28], [1.9, 0.34]], belt: [[-1.9, 1.02], [-0.8, 0.96], [0.8, 0.88], [1.9, 0.72]],
    deck: [[-1.9, 1.06], [-1.4, 1.08], [0.85, 0.96], [1.45, 0.88], [1.9, 0.76]], cabin: [1.02, 0.28, -1.02, -1.74], axles: [1.18, -1.16], flare: 0.07, haunch: 0.05,
    front: 'almond', rear: 'arrow', grille: 'smile', glassEnd: 1.25, tail: { rake: -0.08, sweep: 0.2, round: 0.16 }, nose: { sweep: 0.26, round: 0.2 }, spoiler: 1, exhaust: 2, clad: 0.08,
  }),
  vortex: make({
    L: 2.25, W: 1.0, H: 1.13, sill: [[-2.25, 0.32], [-1.5, 0.19], [1.5, 0.16], [2.25, 0.2]], belt: [[-2.25, 0.84], [-1.2, 0.86], [0.2, 0.7], [1.1, 0.72], [2.25, 0.46]],
    deck: [[-2.25, 0.9], [-1.6, 0.92], [0.9, 0.7], [1.6, 0.62], [2.25, 0.48]], cabin: [1.12, 0.22, -0.42, -1.75], roofW: 0.58, cabinTaper: 0.8, ring: 0.37, axles: [1.3, -1.38],
    flare: 0.09, haunch: 0.07, noseW: 0.84, tailW: 0.97, ledge: 0.1, doors: 2, front: 'claw', rear: 'quadRound', grille: 'twin', glassEnd: 0.82,
    nose: { sweep: 0.24, round: 0.16, rake: 0.08 }, tail: { rake: 0.06, sweep: 0.12 }, spoiler: 2, exhaust: 4, soft: 0.18, hoodLines: 2, widest: 0.55,
  }),
  glide: make({
    L: 2.0, W: 0.89, H: 1.42, sill: [[-2, 0.38], [-1.3, 0.27], [1.3, 0.25], [2, 0.3]], belt: [[-2, 0.92], [-0.8, 0.9], [0.8, 0.86], [2, 0.72]],
    deck: [[-2, 0.98], [-1.5, 1.0], [0.85, 0.94], [1.5, 0.88], [2, 0.75]], cabin: [1.06, 0.34, -1.18, -1.84], axles: [1.27, -1.2], roofW: 0.69,
    front: 'rect', rear: 'block', grille: 'low', glassEnd: 1.32, tail: { rake: -0.06, sweep: 0.12 }, nose: { sweep: 0.18, round: 0.16 }, exhaust: 2,
  }),
  flex: make({
    L: 2.03, W: 0.9, H: 1.4, sill: [[-2.03, 0.4], [-1.3, 0.25], [1.3, 0.22], [2.03, 0.26]], belt: [[-2.03, 0.98], [-0.8, 0.94], [0.8, 0.84], [2.03, 0.66]],
    deck: [[-2.03, 1.03], [-1.5, 1.05], [0.9, 0.92], [1.5, 0.84], [2.03, 0.69]], cabin: [1.12, 0.26, -0.92, -1.84], axles: [1.3, -1.22], flare: 0.07, haunch: 0.05,
    front: 'slit', rear: 'hook', grille: 'wide', glassEnd: 1.25, spoiler: 1, tail: { rake: -0.04, sweep: 0.2, round: 0.15 }, nose: { sweep: 0.28, round: 0.17 }, exhaust: 3,
  }),
  hrx: make({
    L: 2.16, W: 0.95, H: 1.52, sill: [[-2.16, 0.46], [-1.4, 0.34], [1.4, 0.33], [2.16, 0.38]], belt: [[-2.16, 1.1], [-0.8, 1.04], [0.8, 0.98], [2.16, 0.84]],
    deck: [[-2.16, 1.14], [-1.8, 1.16], [0.95, 1.06], [1.6, 1.0], [2.16, 0.87]], cabin: [1.14, 0.36, -0.7, -1.98], ring: 0.41, axles: [1.36, -1.3], clad: 0.13, flare: 0.06,
    haunch: 0.05, front: 'bar', rear: 'bar', grille: 'hex', glassEnd: 1.32, soft: 0.2, tail: { rake: -0.05, sweep: 0.15 }, spoiler: 1, exhaust: 2,
  }),
  h20: make({
    L: 1.98, W: 0.88, H: 1.42, sill: [[-1.98, 0.4], [-1.3, 0.27], [1.3, 0.25], [1.98, 0.3]], belt: [[-1.98, 0.96], [-0.8, 0.92], [0.8, 0.84], [1.98, 0.68]],
    deck: [[-1.98, 1.0], [-1.5, 1.02], [0.85, 0.92], [1.5, 0.84], [1.98, 0.71]], cabin: [1.08, 0.3, -1.06, -1.8], axles: [1.25, -1.2],
    front: 'almond', rear: 'hook', grille: 'hex', glassEnd: 1.28, tail: { rake: -0.06, sweep: 0.2, round: 0.16 }, nose: { sweep: 0.28, round: 0.2, dome: 0.08 }, exhaust: 1,
  }),
  scort: make({
    L: 2.08, W: 0.88, H: 1.34, sill: [[-2.08, 0.34], [-1.4, 0.26], [1.4, 0.24], [2.08, 0.28]], belt: [[-2.08, 0.87], [-0.8, 0.86], [0.8, 0.84], [2.08, 0.76]],
    deck: [[-2.08, 0.93], [-1.9, 0.94], [0.9, 0.9], [1.5, 0.87], [2.08, 0.79]], cabin: [0.92, 0.3, -0.92, -1.72], roofW: 0.72, edge: 0.05, axles: [1.34, -1.2], noseW: 0.94, tailW: 0.94,
    flare: 0.05, haunch: 0, doors: 2, front: 'rect', rear: 'block', grille: 'badge', glassEnd: 1.3, nose: { round: 0.08, sweep: 0.06, dome: 0.01, rake: 0.05 },
    tail: { round: 0.07, sweep: 0.04, dome: 0.01, rake: -0.02 }, spoiler: 3, soft: 0.07, crown: 0.025, exhaust: 2, clad: 0.05,
  }),
  sentr: make({
    L: 2.45, W: 0.94, H: 1.38, sill: [[-2.45, 0.36], [-1.7, 0.25], [1.7, 0.22], [2.45, 0.27]], belt: [[-2.45, 0.95], [-1, 0.92], [0.9, 0.86], [2.45, 0.72]],
    deck: [[-2.45, 1.01], [-1.9, 1.03], [1.05, 0.95], [1.8, 0.89], [2.45, 0.75]], cabin: [1.2, 0.42, -0.9, -1.74], axles: [1.52, -1.48], roofW: 0.66,
    front: 'blade', rear: 'arrow', grille: 'vee', glassEnd: 1.3, nose: { sweep: 0.24, round: 0.16, rake: 0 }, tail: { rake: 0.05 }, exhaust: 4, soft: 0.17,
  }),
  kadet: make({
    L: 2.1, W: 0.9, H: 1.27, sill: [[-2.1, 0.34], [-1.4, 0.23], [1.4, 0.2], [2.1, 0.22]], belt: [[-2.1, 0.88], [-0.8, 0.84], [0.8, 0.76], [2.1, 0.55]],
    deck: [[-2.1, 0.96], [-1.8, 0.97], [0.95, 0.82], [1.5, 0.72], [2.1, 0.57]], cabin: [1.14, 0.3, -0.72, -1.78], roofW: 0.68, edge: 0.05, axles: [1.36, -1.24], noseW: 0.94, tailW: 0.95,
    flare: 0.05, haunch: 0.01, doors: 2, front: 'slit', rear: 'slit', grille: 'none', glassEnd: 1.25, nose: { round: 0.07, sweep: 0.08, rake: 0.1, dome: 0.01 },
    tail: { round: 0.07, sweep: 0.05, rake: 0.02 }, spoiler: 3, soft: 0.09, crown: 0.025, exhaust: 2,
  }),
  fusk: make({
    L: 2.0, W: 0.84, H: 1.5, sill: [[-2, 0.44], [-1.3, 0.3], [1.3, 0.28], [2, 0.4]], belt: [[-2, 0.64], [-1.4, 0.92], [-0.6, 0.98], [0.7, 0.96], [1.4, 0.86], [2, 0.58]],
    deck: [[-2, 0.68], [-1.75, 0.86], [-1.3, 1.02], [0.8, 1.06], [1.4, 0.98], [1.78, 0.82], [2, 0.64]], cabin: [0.84, 0.36, -0.36, -1.48], roofW: 0.62, cabinTaper: 0.78, ring: 0.37,
    axles: [1.24, -1.2], noseW: 0.7, tailW: 0.72, flare: 0.17, haunch: 0.03, edge: 0.2, soft: 0.3, doors: 2, front: 'round', rear: 'round', grille: 'none', glassEnd: 0.98,
    nose: { round: 0.3, sweep: 0.2, dome: 0.1, rake: 0 }, tail: { round: 0.3, sweep: 0.2, dome: 0.1, rake: 0 }, crown: 0.1, bow: 0.06, exhaust: 2, ledge: 0.04, widest: 0.6,
  }),
  opal: make({
    L: 2.36, W: 0.95, H: 1.3, sill: [[-2.36, 0.36], [-1.6, 0.26], [1.6, 0.25], [2.36, 0.32]], belt: [[-2.36, 0.88], [-1.3, 0.94], [-0.4, 0.86], [0.8, 0.86], [2.36, 0.8]],
    deck: [[-2.36, 0.92], [-1.9, 0.95], [0.7, 0.94], [1.5, 0.94], [2.36, 0.86]], cabin: [0.72, 0.16, -0.66, -1.86], roofW: 0.66, cabinTaper: 0.86, edge: 0.07, axles: [1.52, -1.34],
    noseW: 0.93, tailW: 0.93, flare: 0.05, haunch: 0.06, doors: 2, front: 'quad', rear: 'quadRound', grille: 'badge', glassEnd: 0.95, nose: { round: 0.08, sweep: 0.05, rake: -0.07, dome: 0.01 },
    tail: { round: 0.08, sweep: 0.05, rake: 0.06 }, soft: 0.16, exhaust: 2, hoodLines: 2, spoiler: 2, widest: 0.62,
  }),
  unno: make({
    L: 1.84, W: 0.85, H: 1.46, sill: [[-1.84, 0.36], [-1.2, 0.28], [1.2, 0.26], [1.84, 0.3]], belt: [[-1.84, 0.91], [-0.8, 0.9], [0.8, 0.87], [1.84, 0.76]],
    deck: [[-1.84, 0.96], [-1.6, 0.97], [0.9, 0.95], [1.4, 0.89], [1.84, 0.79]], cabin: [1.0, 0.44, -1.5, -1.78], roofW: 0.76, cabinTaper: 0.97, edge: 0.05, axles: [1.17, -1.14],
    noseW: 0.95, tailW: 0.97, flare: 0.03, haunch: 0, doors: 2, front: 'rect', rear: 'column', grille: 'badge', glassEnd: 1.42, nose: { round: 0.07, sweep: 0.05, rake: 0.07, dome: 0.01 },
    tail: { round: 0.06, sweep: 0.03, rake: -0.02, dome: 0.01 }, soft: 0.05, crown: 0.02, ring: 0.33, exhaust: 1, roof: 5, clad: 0.06,
  }),
  komb: make({
    L: 2.15, W: 0.9, H: 1.84, sill: [[-2.15, 0.42], [-1.4, 0.32], [1.5, 0.32], [2.15, 0.38]], belt: [[-2.15, 1.14], [0, 1.16], [1.4, 1.16], [2.15, 1.06]],
    deck: [[-2.15, 1.2], [0, 1.22], [1.7, 1.22], [2.15, 1.1]], cabin: [2.02, 1.7, -1.88, -2.06], roofW: 0.8, cabinTaper: 0.98, edge: 0.15, axles: [1.28, -1.26], noseW: 0.9, tailW: 0.94,
    flare: 0.03, haunch: 0, doors: 2, front: 'round', rear: 'round', grille: 'none', glassEnd: 1.82, nose: { round: 0.24, sweep: 0.2, rake: 0, dome: 0.1 },
    tail: { round: 0.18, sweep: 0.08, rake: 0, dome: 0.03 }, soft: 0.1, crown: 0.09, bow: 0.04, ledge: 0.025, exhaust: 2, roof: 1, hoodLines: 0, ring: 0.37,
  }),
  zebu: make({
    L: 2.28, W: 1.03, H: 1.08, sill: [[-2.28, 0.36], [-1.5, 0.18], [1.5, 0.15], [2.28, 0.17]], belt: [[-2.28, 0.88], [-1.2, 0.88], [0.2, 0.68], [1.1, 0.62], [2.28, 0.34]],
    deck: [[-2.28, 0.92], [-1.7, 0.96], [1.1, 0.66], [1.7, 0.52], [2.28, 0.36]], cabin: [1.42, 0.12, -0.3, -1.78], roofW: 0.54, cabinTaper: 0.78, ring: 0.38, axles: [1.28, -1.36],
    edge: 0.035, flare: 0.07, haunch: 0.03, noseW: 0.9, tailW: 0.98, ledge: 0.12, doors: 2, front: 'claw', rear: 'arrow', grille: 'twin', glassEnd: 0.72,
    nose: { sweep: 0.26, round: 0.06, rake: 0.1, dome: 0 }, tail: { rake: 0.1, round: 0.06, sweep: 0.06, dome: 0 }, soft: 0.08, crown: 0.015, bow: 0.01, spoiler: 4, exhaust: 3, hoodLines: 2, widest: 0.5,
  }),
  suprr: make({
    L: 2.2, W: 0.96, H: 1.24, sill: [[-2.2, 0.36], [-1.5, 0.21], [1.5, 0.19], [2.2, 0.24]], belt: [[-2.2, 0.9], [-1.2, 0.9], [0, 0.78], [1.2, 0.78], [2.2, 0.56]],
    deck: [[-2.2, 0.97], [-1.9, 0.98], [0.7, 0.82], [1.5, 0.77], [2.2, 0.58]], cabin: [0.86, 0.1, -0.5, -1.7], roofW: 0.6, cabinTaper: 0.82, ring: 0.37, axles: [1.32, -1.28],
    flare: 0.1, haunch: 0.09, noseW: 0.84, tailW: 0.92, doors: 2, front: 'slit', rear: 'hook', grille: 'smile', glassEnd: 0.82, nose: { sweep: 0.26, round: 0.18, rake: 0.06, dome: 0.06 },
    tail: { rake: 0.05, round: 0.16, sweep: 0.18 }, soft: 0.2, spoiler: 2, exhaust: 2, hoodLines: 2, ledge: 0.08,
  }),
  bruto: make({
    L: 2.45, W: 1.02, H: 1.66, sill: [[-2.45, 0.5], [-1.5, 0.42], [1.5, 0.42], [2.45, 0.48]], belt: [[-2.45, 1.08], [0, 1.08], [1.2, 1.06], [2.45, 0.96]],
    deck: [[-2.45, 1.12], [-1.9, 1.14], [1.5, 1.12], [2.45, 0.98]], cabin: [1.62, 0.18, 0.12, -2.3], roofW: 0.72, cabinTaper: 0.96, edge: 0.012, soft: 0.012, axles: [1.52, -1.5], ring: 0.44,
    noseW: 0.97, tailW: 0.98, flare: 0.05, haunch: 0, clad: 0.13, front: 'bar', rear: 'bar', grille: 'none', glassEnd: 1.0, nose: { round: 0.02, sweep: 0.05, rake: -0.05, dome: 0 },
    tail: { round: 0.02, sweep: 0.02, rake: 0.05, dome: 0 }, crown: 0.0, bow: 0, ledge: 0.02, exhaust: 2, hoodLines: 0, shoulderIn: 0.93,
  }),
};
