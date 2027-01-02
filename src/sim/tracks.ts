import { design } from './design';
import { Track, type TrackSpec } from './track';

export type ThemeId = 'orbita' | 'neon' | 'baia' | 'canion' | 'geleira' | 'mata' | 'forja';

export interface Circuit extends TrackSpec {
  id: ThemeId;
  name: string;
  place: string;
  blurb: string;
  /** 1 a 5. */
  difficulty: number;
  isNew: boolean;
}

/** Cantos: x, z, altura, raio da curva, giro extra. O carro larga perto do primeiro e anda para o segundo. */
export const CIRCUITS: Circuit[] = [
  {
    id: 'orbita', name: 'Órbita Zero', place: 'Estação Alcântara, baixa órbita', difficulty: 3, isNew: false,
    blurb: 'Um parafuso completo no vácuo, com a Terra girando embaixo.',
    half: 13, bank: 36, seed: 11, rolls: 1,
    knots: design(
      [0, 0, 0], [0, 460, 10, 120], [260, 640, 45, 130], [520, 560, 60, 90], [470, 330, 40, 85], [650, 180, 18, 100], [710, 88, 14, 0, 0], [900, -206, 16, 0, 360],
      [980, -330, 22, 130, 360], [760, -560, 36, 80, 360], [560, -450, 36, 65, 360], [420, -620, 22, 75, 360], [0, -560, 4, 120, 360],
    ),
  },
  {
    id: 'neon', name: 'Neon 88', place: 'Avenida suspensa, São Paulo', difficulty: 4, isNew: false,
    blurb: 'Curvas de quarteirão entre os prédios, com o asfalto molhado.',
    half: 12, bank: 24, seed: 24,
    knots: design(
      [0, 0, 20], [0, 380, 22, 70], [300, 400, 26, 60], [320, 620, 34, 65], [620, 600, 38, 80], [600, 260, 30, 62], [900, 230, 24, 75], [890, -170, 20, 90],
      [640, -150, 24, 60], [630, -420, 30, 75], [330, -430, 22, 60], [300, -250, 18, 55], [0, -270, 18, 65],
    ),
  },
  {
    id: 'baia', name: 'Baía Solar', place: 'Ponte do Recôncavo, Bahia', difficulty: 1, isNew: false,
    blurb: 'Retas largas sobre o mar. Boa para aprender.',
    half: 15, bank: 28, seed: 31,
    knots: design(
      [0, 0, 14], [0, 560, 22, 170], [380, 860, 38, 160], [760, 700, 30, 135], [800, 400, 16, 140], [1180, 180, 12, 150], [1060, -300, 26, 170],
      [660, -220, 22, 130], [440, -520, 12, 125], [0, -480, 13, 135],
    ),
  },
  {
    id: 'canion', name: 'Garganta Rubra', place: 'Cânion do Xingó, Sergipe', difficulty: 3, isNew: true,
    blurb: 'Sobe a parede do cânion e despenca por baixo dos arcos.',
    half: 13, bank: 34, seed: 47,
    knots: design(
      [0, 0, 30], [0, 400, 38, 110], [-260, 640, 70, 115], [-560, 560, 100, 80], [-480, 260, 92, 85], [-650, 40, 62, 80], [-420, -140, 44, 65], [-690, -330, 30, 75],
      [-640, -620, 36, 95], [-330, -600, 44, 85], [-250, -390, 36, 65], [0, -330, 28, 85],
    ),
  },
  {
    id: 'geleira', name: 'Geleira Aurora', place: 'Base Comandante Ferraz, Antártida', difficulty: 4, isNew: true,
    blurb: 'Túnel de gelo azul, serra nevada e aurora no céu.',
    half: 12.5, bank: 38, seed: 58,
    knots: design(
      [0, 0, 40], [0, 380, 46, 90], [220, 540, 64, 80], [430, 420, 84, 68], [380, 160, 94, 72], [650, 60, 84, 85], [760, 310, 66, 68], [1000, 220, 50, 80],
      [960, -180, 46, 105], [700, -140, 58, 62], [600, -390, 50, 72], [330, -340, 38, 65], [240, -570, 34, 72], [0, -520, 36, 85],
    ),
  },
  {
    id: 'mata', name: 'Mata Viva', place: 'Alto Rio Negro, Amazonas', difficulty: 2, isNew: true,
    blurb: 'Árvores gigantes, ruínas e cachoeiras no meio da neblina.',
    half: 14, bank: 30, seed: 63,
    knots: design(
      [0, 0, 24], [0, 460, 28, 120], [300, 680, 46, 130], [610, 560, 54, 100], [560, 260, 42, 100], [860, 160, 28, 110], [1060, -100, 24, 100], [820, -290, 28, 90],
      [570, -150, 40, 82], [400, -420, 34, 90], [220, -600, 26, 78], [0, -560, 23, 82],
    ),
  },
  {
    id: 'forja', name: 'Forja do Diabo', place: 'Siderúrgica Abissal, sob o Atlântico', difficulty: 5, isNew: true,
    blurb: 'Pista estreita sobre lava. Quem freia tarde, bate.',
    half: 11, bank: 40, seed: 79,
    knots: design(
      [0, 0, 34], [0, 340, 30, 60], [-200, 400, 24, 55], [-240, 620, 22, 58], [-520, 600, 32, 58], [-440, 310, 46, 55], [-740, 260, 60, 66], [-820, -40, 56, 58],
      [-560, -60, 44, 50], [-520, -320, 34, 58], [-760, -420, 36, 52], [-700, -650, 42, 62], [-300, -600, 46, 78], [-260, -300, 42, 50], [0, -240, 36, 58],
    ),
  },
];

const built = new Map<string, Track>();
export function trackOf(index: number): Track {
  const spec = CIRCUITS[index];
  let track = built.get(spec.id);
  if (!track) built.set(spec.id, (track = new Track(spec)));
  return track;
}
