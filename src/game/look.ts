import { CARS } from '../sim/cars';

/** A aparência de um carro: uma lista curta de números, para salvar e mandar pela rede. Opção nova entra no fim da lista. */
export interface Look {
  car: number;
  paint: number;
  finish: number;
  livery: number;
  accent: number;
  pod: number;
  podColor: number;
  glow: number;
  spoiler: number;
  kit: number;
  hood: number;
  roof: number;
  exhaust: number;
  flame: number;
  tint: number;
  number: number;
  /** Som no porta-malas: só aparece na garagem e no lobby. */
  sound: number;
}

export const PAINTS: [string, string][] = [
  ['Amarelo Interlagos', '#f5c400'], ['Vermelho Largada', '#d0121b'], ['Azul Piquet', '#1238b8'], ['Verde Capacete', '#04803f'], ['Branco Polar', '#eef1f2'],
  ['Preto Asfalto', '#0b0c0e'], ['Prata Estelar', '#a9b1ba'], ['Grafite', '#3a4048'], ['Laranja Cone', '#f2590c'], ['Vinho', '#5c0a1c'], ['Rosa Choque', '#ec2a80'],
  ['Roxo Açaí', '#43157a'], ['Lilás', '#9a86dc'], ['Turquesa', '#0aa8a0'], ['Azul Bebê', '#86bce6'], ['Azul Noite', '#0a1a3e'], ['Verde Limão', '#8fd400'],
  ['Verde Oliva', '#4d5a2a'], ['Verde Menta', '#8fd9b6'], ['Cobre', '#a3532a'], ['Dourado', '#b98a2e'], ['Areia', '#c9b48c'], ['Marrom Café', '#3f2415'], ['Ciano', '#08b4e8'],
  ['Coral', '#f4684c'], ['Magenta', '#b0107a'], ['Champanhe', '#d9cbb4'], ['Cinza Nardo', '#7d8286'], ['Azul Elétrico', '#1f5cff'], ['Vermelho Brasa', '#ff3a1f'],
];
export const FINISHES = ['Brilhante', 'Metálica', 'Perolada', 'Acetinada', 'Fosca', 'Cromada', 'Fibra de carbono', 'Camaleão'];
export const LIVERIES = ['Lisa', 'Faixas duplas', 'Faixa lateral', 'Saia e blusa', 'Teto pintado', 'Degradê', 'Corte diagonal', 'Hexágonos', 'Camuflada', 'Chamas', 'Quadriculada', 'Capacete', 'Número de corrida', 'Raios', 'Ondas'];
export const PODS = ['Turbina', 'Foguete', 'Dupla', 'Agulha', 'Bloco', 'Retrô', 'Plasma', 'Propulsor'];
export const POD_COLORS: [string, string][] = [['Prata', '#c6ccd2'], ['Preto', '#15171a'], ['Dourado', '#c79a3c'], ['Bronze', '#8a5a34'], ['Branco', '#eceff0'], ['Vermelho', '#c2151c'], ['Azul', '#1c4fd6'], ['Cor do carro', '']];
export const GLOWS: [string, string][] = [
  ['Ciano', '#19d3ff'], ['Amarelo', '#ffc21a'], ['Verde', '#27ff7a'], ['Vermelho', '#ff2a2a'], ['Magenta', '#ff2ad0'], ['Azul', '#2a5cff'], ['Laranja', '#ff7a1a'], ['Branco', '#dfeaff'], ['Roxo', '#9a3cff'],
];
export const SPOILERS = ['Nenhum', 'Lábio', 'Rabo de pato', 'Asa GT', 'Asa dupla', 'Barbatana', 'Pescoço de cisne'];
export const KITS = ['Original', 'Rua', 'Pista', 'Fora de estrada'];
export const HOODS = ['Original', 'Respiros', 'Tomada de ar', 'Compressor', 'Faixa de faróis'];
export const ROOFS = ['Limpo', 'Bagageiro', 'Entrada de ar', 'Barra de luz', 'Antenas', 'Escada', 'Prancha'];
export const EXHAUSTS = ['Original', 'Dupla grossa', 'Central tripla', 'Quatro bocas', 'Foguete'];
export const FLAMES: [string, string][] = [['Azul', '#2f9bff'], ['Laranja', '#ff7a1c'], ['Verde', '#3dff6a'], ['Rosa', '#ff3aa8'], ['Roxa', '#8f4bff'], ['Branca', '#cfe4ff'], ['Vermelha', '#ff2a18']];
export const SOUNDS = ['Nenhum', 'Dupla de 12', 'Subzão', 'Trio de corneta', 'Trio iluminado', 'Paredão'];
export const TINTS = ['Claro', 'Fumê', 'Preto', 'Âmbar', 'Azul', 'Espelhado'];

const LIMITS: Record<keyof Look, number> = {
  car: CARS.length, paint: PAINTS.length, finish: FINISHES.length, livery: LIVERIES.length, accent: PAINTS.length, pod: PODS.length, podColor: POD_COLORS.length,
  glow: GLOWS.length, spoiler: SPOILERS.length, kit: KITS.length, hood: HOODS.length, roof: ROOFS.length, exhaust: EXHAUSTS.length, flame: FLAMES.length, tint: TINTS.length, number: 100, sound: SOUNDS.length,
};
const KEYS = Object.keys(LIMITS) as (keyof Look)[];

export const packLook = (look: Look): number[] => KEYS.map((k) => look[k]);
/** Aceita a lista salva, o objeto que vem da rede ou qualquer coisa, e devolve sempre uma aparência válida. */
export function readLook(data: unknown): Look {
  const o = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>, list = Array.isArray(data) ? data : KEYS.map((k) => o[k]);
  const out = { ...factoryLook(0) };
  KEYS.forEach((k, i) => {
    const v = Number(list[i]);
    if (Number.isInteger(v) && v >= 0 && v < LIMITS[k]) out[k] = v;
  });
  return out;
}

const F = (car: number, rest: Partial<Look>): Look => ({
  car, paint: 0, finish: 0, livery: 0, accent: 5, pod: 1, podColor: 0, glow: 0, spoiler: 0, kit: 0, hood: 0, roof: 0, exhaust: 0, flame: 0, tint: 1, number: 7, sound: 0, ...rest,
});
/** Como cada carro sai da loja. */
const FACTORY: Look[] = [
  F(0, { paint: 8, accent: 5, livery: 4, pod: 5, podColor: 1, roof: 1 }), F(1, { paint: 15, finish: 1, pod: 2, glow: 7 }), F(2, { paint: 17, finish: 4, pod: 3, podColor: 1, kit: 3, roof: 3, glow: 1 }),
  F(3, { paint: 4, finish: 2, pod: 0, glow: 0 }), F(4, { paint: 23, finish: 1, pod: 1, spoiler: 1 }), F(5, { paint: 0, pod: 5, podColor: 1, spoiler: 2, kit: 2, hood: 1, exhaust: 3, glow: 1 }),
  F(6, { paint: 6, finish: 1, pod: 2, livery: 2, accent: 1 }), F(7, { paint: 1, finish: 1, pod: 5, podColor: 1, spoiler: 1, kit: 1, exhaust: 2, glow: 3 }), F(8, { paint: 11, finish: 2, pod: 3, glow: 8, flame: 4 }),
  F(9, { paint: 13, pod: 1, glow: 0 }), F(10, { paint: 4, livery: 1, accent: 2, pod: 2, podColor: 4, spoiler: 2, number: 12 }), F(11, { paint: 7, finish: 1, pod: 2, podColor: 1, glow: 7 }),
  F(12, { paint: 1, livery: 2, accent: 5, pod: 4, podColor: 4, spoiler: 2, flame: 1 }), F(13, { paint: 14, livery: 12, accent: 4, pod: 7, podColor: 0, number: 53, glow: 7 }),
  F(14, { paint: 9, finish: 1, livery: 1, accent: 20, pod: 1, podColor: 2, hood: 3, flame: 1, glow: 6 }), F(15, { paint: 4, pod: 4, podColor: 0, roof: 5, livery: 12, accent: 1, number: 22 }),
  F(16, { paint: 24, livery: 3, accent: 4, pod: 7, podColor: 4, roof: 6, glow: 1 }), F(17, { paint: 16, finish: 2, pod: 6, podColor: 1, spoiler: 3, kit: 2, exhaust: 2, glow: 2, flame: 2 }),
  F(18, { paint: 8, finish: 1, livery: 6, accent: 5, pod: 5, podColor: 1, spoiler: 3, kit: 1, hood: 1, glow: 6, flame: 1 }), F(19, { paint: 6, finish: 3, pod: 4, podColor: 1, tint: 2, roof: 3, glow: 7 }),
];
export const factoryLook = (car: number): Look => ({ ...(FACTORY[car] ?? FACTORY[0]) });

/** Aparência de bot: o carro de fábrica com outra cor e algumas trocas. */
export function botLook(rand: () => number, used: Set<number>): Look {
  let car = Math.floor(rand() * CARS.length);
  while (used.has(car)) car = (car + 1) % CARS.length;
  used.add(car);
  const look = factoryLook(car), pick = (n: number) => Math.floor(rand() * n);
  if (rand() < 0.6) look.paint = pick(PAINTS.length);
  if (rand() < 0.55) { look.livery = pick(LIVERIES.length); look.accent = pick(PAINTS.length); if (look.accent === look.paint) look.accent = 4; }
  if (rand() < 0.5) look.glow = pick(GLOWS.length);
  if (rand() < 0.4) look.pod = pick(PODS.length);
  look.number = pick(99) + 1;
  return look;
}
