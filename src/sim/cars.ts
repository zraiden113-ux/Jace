/** Números de cada carro. A forma dele fica em three/car/shapes.ts. */
export interface CarStats {
  /** De 1 a 10, somando 30 em todos os carros. */
  speed: number;
  accel: number;
  turn: number;
  grip: number;
  boost: number;
}

export type CarClass = 'Compacto' | 'Sedã' | 'Utilitário' | 'Esportivo' | 'Clássico' | 'Hiper';

export interface CarSpec {
  id: string;
  name: string;
  cls: CarClass;
  blurb: string;
  stats: CarStats;
  /** 1 é a massa de um sedã. */
  mass: number;
  halfLength: number;
  halfWidth: number;
}

const car = (
  id: string, name: string, cls: CarClass, blurb: string, [speed, accel, turn, grip, boost]: number[], mass: number, halfLength: number, halfWidth: number,
): CarSpec => ({ id, name, cls, blurb, stats: { speed, accel, turn, grip, boost }, mass, halfLength, halfWidth });

/** A ordem é o que vai pela rede e fica salvo: carro novo entra no fim. */
export const CARS: CarSpec[] = [
  car('kard', 'KARD', 'Utilitário', 'Crossover urbano que não tem medo de muro.', [5, 6, 6, 7, 6], 1.1, 2.15, 1.02),
  car('tigr', 'TIGR', 'Utilitário', 'SUV de luxo, pesado e confortável a 400 por hora.', [7, 4, 4, 8, 7], 1.35, 2.35, 1.08),
  car('dust', 'DUST', 'Utilitário', 'Quadrado, alto e impossível de empurrar.', [5, 5, 4, 9, 7], 1.4, 2.25, 1.1),
  car('citr', 'CITR', 'Sedã', 'Sedã afilado, estável em alta.', [7, 5, 6, 7, 5], 1, 2.45, 1.0),
  car('pulse', 'PULSE', 'Compacto', 'Pequeno e nervoso, sai primeiro de toda curva.', [4, 8, 8, 6, 4], 0.85, 1.95, 0.97),
  car('vortex', 'VORTEX', 'Esportivo', 'Motor central e traseira larga. Anda reto como poucos.', [9, 7, 5, 4, 5], 1, 2.3, 1.08),
  car('glide', 'GLIDE', 'Compacto', 'Hatch de sempre, sem defeito grave.', [6, 6, 6, 6, 6], 0.95, 2.02, 0.97),
  car('flex', 'FLEX', 'Compacto', 'Hatch esportivo com turbina generosa.', [5, 7, 6, 5, 7], 0.92, 2.1, 0.98),
  car('hrx', 'H-RX', 'Utilitário', 'Cupê alto com turbina de sobra.', [6, 5, 5, 6, 8], 1.15, 2.22, 1.04),
  car('h20', 'H20', 'Compacto', 'Leve, barato e surpreendentemente ágil.', [4, 7, 9, 6, 4], 0.84, 2.0, 0.96),
  car('scort', 'SCORT', 'Clássico', 'Hatch dos anos 80, com aerofólio e tudo.', [6, 6, 7, 5, 6], 0.9, 2.12, 0.98),
  car('sentr', 'SENTR', 'Sedã', 'Sedã comprido que adora reta.', [8, 5, 4, 7, 6], 1.1, 2.5, 1.03),
  car('kadet', 'KADET', 'Clássico', 'Cunha oitentista, faróis escondidos.', [7, 6, 6, 4, 7], 0.93, 2.15, 1.0),
  car('fusk', 'FUSK', 'Clássico', 'Redondo, teimoso e com o motor no lugar errado.', [3, 8, 8, 7, 4], 0.82, 2.0, 0.96),
  car('opal', 'OPAL', 'Clássico', 'Cupê de capô sem fim. Sai de lado com gosto.', [9, 6, 4, 3, 8], 1.15, 2.4, 1.05),
  car('unno', 'UNNO', 'Compacto', 'Com escada no teto fica 20 km/h mais rápido.', [5, 9, 7, 5, 4], 0.78, 1.9, 0.94),
  car('komb', 'KOMB', 'Clássico', 'Uma van inteira a 90 metros por segundo.', [4, 4, 5, 8, 9], 1.38, 2.25, 1.02),
  car('zebu', 'ZEBU', 'Hiper', 'Cunha de hipercarro. Exige mão firme.', [10, 7, 4, 4, 5], 1.02, 2.32, 1.12),
  car('suprr', 'SUPRR', 'Esportivo', 'Cupê japonês criado de madrugada.', [7, 7, 6, 5, 5], 1, 2.25, 1.04),
  car('bruto', 'BRUTO', 'Utilitário', 'Picape de chapa dobrada. Três planos e nenhuma curva.', [7, 3, 3, 8, 9], 1.5, 2.5, 1.12),
];

/** O que a física usa, já em metros e segundos. */
export interface Tuning {
  vmax: number;
  accel: number;
  turn: number;
  grip: number;
  boost: number;
  mass: number;
  halfLength: number;
  halfWidth: number;
}

const tuned = CARS.map(({ stats: s, mass, halfLength, halfWidth }): Tuning => ({
  vmax: 90 + s.speed * 0.85,
  accel: 30 + s.accel * 1.9,
  turn: 0.93 + s.turn * 0.033,
  grip: 3.2 + s.grip * 0.2,
  boost: 0.85 + s.boost * 0.035,
  mass,
  halfLength: halfLength + 0.1,
  halfWidth: halfWidth + 0.16,
}));
export const tuningOf = (car: number): Tuning => tuned[car] ?? tuned[0];
