import { CircleGeometry, ConeGeometry, CylinderGeometry, LatheGeometry, SphereGeometry, TorusGeometry, Vector2, Vector3, type BufferGeometry } from 'three';
import { bevelBox, put, type Bag, type PartMat } from './parts';

/** Um foguete lateral: a parte fixa, a que gira e onde o fogo sai. A frente é -z e o carro fica do lado de -x. */
export interface Pod { fixed: Bag; spin: Bag; jets: { at: Vector3; r: number }[] }

export function buildPod(style: number, r: number, l: number, detail: number): Pod {
  const fixed: Bag = new Map(), spin: Bag = new Map(), jets: Pod['jets'] = [], seg = Math.round(40 * detail) + 12, h = l / 2;
  const add = (m: PartMat, g: BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => put(fixed, m, g, x, y, z, rx, ry, rz);
  /** Torno ao longo do foguete: pares [raio, posição], em frações de r e da metade do comprimento. */
  const lathe = (m: PartMat, prof: [number, number][], k = 1, x = 0, y = 0, sides = seg) => add(m, new LatheGeometry(prof.map(([a, b]) => new Vector2(a * r * k, b * h)), sides).rotateX(Math.PI / 2), x, y);
  const around = (n: number, fn: (a: number, i: number) => void) => { for (let i = 0; i < n; i++) fn((i / n) * Math.PI * 2, i); };
  /** Peça repetida em volta do eixo, a `off` do centro. */
  const radial = (m: PartMat, n: number, g: () => BufferGeometry, off: number, z: number, from = 0) => around(n, (a) => add(m, g().translate(0, off, 0), 0, 0, z, 0, 0, a + from));
  /** Bocal com pétalas de metal, miolo aceso e chama. */
  const nozzle = (k: number, at: number, x = 0, y = 0, petals = 14) => {
    lathe('metal', [[k * 1.0, at - 0.16], [k * 1.04, at - 0.1], [k * 0.94, at + 0.02], [k * 0.8, at + 0.14], [k * 0.73, at + 0.14], [k * 0.8, at - 0.04]], 1, x, y);
    if (petals) around(petals, (a) => add('dark', bevelBox(0.008, 0.012, h * 0.22, 0.002).rotateX(-0.16).translate(0, r * k * 0.95, 0).rotateZ(a), x, y, h * (at + 0.03)));
    lathe('flameCore', [[k * 0.8, at - 0.02], [k * 0.5, at - 0.12], [0, at - 0.13]], 1, x, y);
    lathe('glow', [[k * 0.74, at + 0.02], [k * 0.66, at - 0.03], [k * 0.58, at - 0.03]], 1, x, y);
    add('glow', new CircleGeometry(r * k * 0.3, 20), x, y, h * (at - 0.1));
    jets.push({ at: new Vector3(x, y, h * (at + 0.02)), r: r * k * 0.66 });
  };
  const band = (at: number, k = 1.015, wide = 0.03, m: PartMat = 'dark') => lathe(m, [[k - 0.03, at - wide], [k, at - wide], [k, at + wide], [k - 0.03, at + wide]]);
  /** Entrada de ar com turbina girando. */
  const intake = (k: number, at: number, blades: number) => {
    lathe('chrome', [[k * 0.84, at + 0.06], [k * 0.86, at - 0.01], [k * 0.93, at - 0.035], [k, at - 0.005], [k * 1.02, at + 0.07]]);
    lathe('dark', [[k * 0.84, at + 0.06], [k * 0.78, at + 0.34], [0, at + 0.36]]);
    lathe('glow', [[k * 0.83, at + 0.1], [k * 0.815, at + 0.15]]);
    const z = h * (at + 0.2);
    around(blades, (a) => put(spin, 'metal', bevelBox(r * 0.2, r * k * 0.6, 0.008, 0.003).rotateY(0.72).translate(0, r * k * 0.47, 0).rotateZ(a), 0, 0, z));
    put(spin, 'chrome', new ConeGeometry(r * k * 0.24, r * k * 0.5, 20).rotateX(-Math.PI / 2), 0, 0, z - r * 0.16);
    put(spin, 'glow', bevelBox(r * 0.05, r * k * 0.2, 0.006, 0.002).translate(0, r * k * 0.1, 0), 0, 0, z - r * 0.2);
  };
  const fin = (tall: number, long: number, sweep: number) => {
    const g = bevelBox(0.018, r * tall, h * long, 0.006), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = p.getY(i) / (r * tall) + 0.5; p.setZ(i, p.getZ(i) * (1 - t * 0.5) + t * h * sweep); }
    g.computeVertexNormals();
    return g;
  };

  switch (style) {
    case 1: // Foguete: ogiva, corpo liso e aletas
      lathe('accent', [[0, -1], [0.16, -0.97], [0.42, -0.86], [0.66, -0.7], [0.82, -0.5]]);
      lathe('rim', [[0.82, -0.5], [0.9, -0.3], [0.92, 0], [0.92, 0.5], [0.84, 0.72]]);
      band(-0.5, 0.86, 0.018, 'chrome'); band(0.12, 0.945); band(0.2, 0.94, 0.012, 'glow'); band(0.56, 0.935, 0.02, 'accent');
      radial('accent', 4, () => fin(0.62, 0.42, 0.16), r * 1.14, h * 0.52, Math.PI / 4);
      nozzle(0.72, 0.84);
      break;
    case 2: // Dupla: dois canos, um sobre o outro
      for (const q of [0.5, -0.5]) {
        lathe('rim', [[0.5, -0.92], [0.57, -0.84], [0.6, -0.4], [0.6, 0.4], [0.52, 0.66]], 1, 0, q * r * 1.06);
        lathe('chrome', [[0.42, -0.84], [0.44, -0.94], [0.5, -0.95], [0.55, -0.86]], 1, 0, q * r * 1.06);
        lathe('dark', [[0.43, -0.86], [0.34, -0.6], [0, -0.58]], 1, 0, q * r * 1.06);
        lathe('glow', [[0.615, 0.24], [0.615, 0.29]], 1, 0, q * r * 1.06);
        nozzle(0.5, 0.8, 0, q * r * 1.06, 10);
      }
      add('dark', bevelBox(r * 0.5, r * 0.7, l * 0.62, 0.014)); add('accent', bevelBox(r * 0.16, r * 0.26, l * 0.5, 0.01), r * 0.4);
      break;
    case 3: // Agulha: fino, com cone central na saída
      lathe('rim', [[0, -1.16], [0.08, -1.1], [0.3, -0.74], [0.5, -0.56]]);
      lathe('dark', [[0.5, -0.56], [0.46, -0.3]]);
      lathe('rim', [[0.66, -0.56], [0.78, -0.48], [0.84, -0.1], [0.8, 0.4], [0.66, 0.78], [0.6, 0.78], [0.66, 0.4]]);
      lathe('glow', [[0.6, -0.54], [0.63, -0.57], [0.66, -0.55]]);
      lathe('metal', [[0.44, 0.5], [0.4, 0.78], [0.2, 1.02], [0, 1.16]]);
      lathe('glow', [[0.62, 0.72], [0.5, 0.66], [0.44, 0.66]]);
      band(0.0, 0.86, 0.02); radial('rim', 3, () => fin(0.5, 0.6, 0.2), r * 0.98, h * 0.3, Math.PI / 6);
      jets.push({ at: new Vector3(0, 0, h * 0.76), r: r * 0.56 });
      break;
    case 4: // Bloco: caixa blindada com aletas de calor
      add('rim', bevelBox(r * 1.72, r * 1.72, l * 0.74, r * 0.3), 0, 0, -l * 0.03);
      add('dark', bevelBox(r * 1.3, r * 1.3, l * 0.8, r * 0.12), 0, 0, -l * 0.04);
      for (let i = 0; i < 6; i++) { add('dark', bevelBox(0.012, r * 0.9, 0.022, 0.004), r * 0.865, 0, (i - 2.5) * l * 0.075); add('dark', bevelBox(r * 0.9, 0.012, 0.022, 0.004), 0, r * 0.865, (i - 2.5) * l * 0.075); }
      for (const q of [1, -1]) add('glow', bevelBox(0.008, 0.016, l * 0.52, 0.003), r * 0.866, q * r * 0.58, 0);
      for (const y of [0.34, 0, -0.34]) add('metal', bevelBox(r * 1.16, r * 0.16, 0.05, 0.01), 0, y * r, -l * 0.44, 0.5);
      nozzle(0.78, 0.84, 0, 0, 8);
      break;
    case 5: // Retrô: gota cromada dos anos 50
      lathe('chrome', [[0, -1.12], [0.03, -1.02], [0.05, -0.94]]); add('glow', new SphereGeometry(r * 0.08, 12, 8), 0, 0, -h * 1.12);
      lathe('rim', [[0.05, -0.96], [0.4, -0.84], [0.72, -0.6], [0.94, -0.22], [0.98, 0.06], [0.88, 0.42], [0.66, 0.74]]);
      for (const [at, k] of [[-0.6, 0.75], [-0.44, 0.86], [-0.28, 0.94]]) add('chrome', new TorusGeometry(r * k, 0.008, 8, seg), 0, 0, h * at);
      radial('accent', 3, () => fin(0.95, 0.7, 0.5), r * 1.12, h * 0.34, Math.PI / 6);
      around(5, (a) => add('glow', new SphereGeometry(r * 0.09, 12, 8).translate(0, r * 0.95, 0), 0, 0, 0, 0, 0, a + 0.3));
      nozzle(0.62, 0.84, 0, 0, 0);
      break;
    case 6: // Plasma: núcleo aceso à mostra, preso por bobinas
      add('glow', new CylinderGeometry(r * 0.4, r * 0.4, l * 0.66, 24, 1, true).rotateX(Math.PI / 2));
      lathe('rim', [[0, -1], [0.5, -0.96], [0.84, -0.8], [0.92, -0.62], [0.5, -0.56]]);
      for (let i = 0; i < 5; i++) put(spin, i % 2 ? 'rim' : 'metal', new TorusGeometry(r * 0.72, r * 0.11, 10, seg), 0, 0, h * (-0.4 + i * 0.21));
      for (let i = 0; i < 5; i++) around(3, (a) => put(spin, 'dark', bevelBox(r * 0.16, r * 0.22, 0.05, 0.006).translate(0, r * 0.82, 0).rotateZ(a + i * 0.5), 0, 0, h * (-0.4 + i * 0.21)));
      radial('rim', 4, () => bevelBox(r * 0.2, r * 0.13, l * 0.66, 0.01), r * 0.92, 0, Math.PI / 4);
      nozzle(0.84, 0.76);
      break;
    case 7: // Propulsor: cilindro nervurado de três bocas
      lathe('rim', [[0.3, -0.98], [0.7, -0.92], [0.92, -0.74], [0.94, 0.5], [0.88, 0.66], [0, 0.66]]);
      lathe('dark', [[0, -0.94], [0.34, -0.97]]); radial('dark', 10, () => bevelBox(r * 0.12, r * 0.09, l * 0.5, 0.006), r * 0.96, -h * 0.1);
      band(-0.7, 0.96, 0.03, 'accent'); band(0.5, 0.97, 0.03, 'accent'); band(0.42, 0.955, 0.01, 'glow');
      around(3, (a) => nozzle(0.42, 0.84, Math.sin(a) * r * 0.46, Math.cos(a) * r * 0.46, 0));
      break;
    default: // Turbina: nacele de jato
      intake(1, -0.94, 15);
      lathe('rim', [[1.02, -0.87], [1.05, -0.6], [1.03, -0.05], [0.94, 0.4], [0.84, 0.64]]);
      band(-0.5, 1.062, 0.012); band(0.04, 1.035, 0.012); band(0.12, 1.025, 0.014, 'glow');
      for (const a of [0.2, 0.9, 1.6]) add('dark', bevelBox(0.012, r * 0.34, h * 0.26, 0.004).translate(r * 1.0, 0, 0), 0, 0, h * 0.3, 0, 0, a - 0.9);
      nozzle(0.84, 0.78);
  }
  // Suporte que some dentro da lataria
  for (const z of [-0.34, 0.3]) add('dark', bevelBox(r * 1.3, r * 0.34, h * 0.24, 0.012), -r * 0.8, 0, h * z);
  return { fixed, spin, jets };
}
