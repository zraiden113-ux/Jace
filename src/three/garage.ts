import { BackSide, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, Float32BufferAttribute, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, PMREMGenerator, RepeatWrapping, Scene, SphereGeometry, SpotLight, SRGBColorSpace, TorusGeometry, Vector3, type Texture } from 'three';
import { packLook, type Look } from '../game/look';
import { clamp, damp, lerp, mod } from '../sim/math';
import { CarModel, type Trunk } from './car/car';
import type { Stage } from './stage';
import { disposeTree } from './world/world';

/** De onde olhar: giro em volta do carro, altura, distância e para onde empurrar o carro na tela. */
interface Shot { yaw: number; pitch: number; dist: number; x: number; y: number; look: number }
const SHOTS: Record<string, Shot> = {
  title: { yaw: -0.72, pitch: 0.1, dist: 6.6, x: 0.2, y: 0.05, look: 0.62 },
  car: { yaw: -0.62, pitch: 0.16, dist: 8.4, x: -0.19, y: 0.07, look: 0.66 },
  pods: { yaw: -1.05, pitch: 0.08, dist: 9.6, x: -0.19, y: 0.08, look: 0.5 },
  rear: { yaw: -2.55, pitch: 0.2, dist: 10, x: -0.2, y: 0.13, look: 0.75 },
  sound: { yaw: -2.78, pitch: 0.17, dist: 9.6, x: -0.2, y: 0.13, look: 0.95 },
  top: { yaw: -0.5, pitch: 0.42, dist: 9.4, x: -0.2, y: 0.1, look: 0.7 },
  lobby: { yaw: 0, pitch: 0.15, dist: 9, x: -0.1, y: 0.06, look: 0.8 },
};
/** Espaço entre carros lado a lado no lobby: cabem girando sem se tocar. */
const GAP = 5.3;
interface Slot { key: string; car: CarModel; mirror: CarModel | null; holder: Group; spin: number; drop: number; x: number; z: number; name: string }

/** Pintura de parede no estilo das oficinas dos anos 70: faixas que correm pelo chão e sobem a parede. */
function mural(): CanvasTexture {
  const c = document.createElement('canvas'), W = (c.width = 2048), H = (c.height = 2048), g = c.getContext('2d')!;
  g.fillStyle = '#0c2b2d'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '180,220,215'},${Math.random() * 0.035})`; g.fillRect(Math.random() * W, Math.random() * H, 2 + Math.random() * 40, 1 + Math.random() * 3); }
  const colors = ['#ffd21f', '#f4f6f0', '#00a86b', '#1f4bff'], w = 74, gap = 12;
  g.lineJoin = 'round'; g.lineCap = 'butt';
  colors.forEach((color, i) => {
    const o = i * (w + gap);
    g.strokeStyle = color; g.lineWidth = w; g.beginPath();
    g.moveTo(2140, 1150 + o); g.lineTo(1560, 1150 + o); g.arc(1560, 870, 280 + o, Math.PI / 2, Math.PI); g.lineTo(1280 - o, -60); g.stroke();
  });
  // Juntas do piso
  g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 2;
  for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(0, i * 256); g.lineTo(W, i * 256); g.moveTo(i * 256, 0); g.lineTo(i * 256, H); g.stroke(); }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace; t.anisotropy = 8; t.wrapS = RepeatWrapping;
  return t;
}
/** Chão que vira parede numa curva só. */
function sweep(): BufferGeometry {
  const path: [number, number][] = [], X = 26, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let z = 15; z > -8; z -= 1) path.push([z, 0]);
  for (let i = 0; i <= 16; i++) { const a = (i / 16) * (Math.PI / 2); path.push([-8 - Math.sin(a) * 5, 5 - Math.cos(a) * 5]); }
  for (let y = 6; y <= 16; y++) path.push([-13, y]);
  let d = 0;
  path.forEach(([z, y], i) => {
    if (i) d += Math.hypot(z - path[i - 1][0], y - path[i - 1][1]);
    for (const q of [-1, 1]) { pos.push(q * X, y, z); uv.push((q * X) / 26 + 0.5, d / 41); }
    if (i) { const a = i * 2 - 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** O galpão dos menus: mostra o carro do piloto e, na sala, o de todo mundo. */
export class Garage {
  readonly scene = new Scene();
  beat = 0;
  /** Nomes na tela, para a interface colar em cima de cada carro. */
  readonly labels: { name: string; x: number; y: number }[] = [];
  private readonly env: Texture;
  private slots: Slot[] = [];
  private trunk: Trunk | null = null;
  private wanted: { look: Look; name: string }[] = [];
  private mode = 'title';
  private cur: Shot = { ...SHOTS.title, dist: 9.5 };
  private dragYaw = 0;
  private dragPitch = 0;
  private zoom = 1;
  private idle = 0;
  private readonly tubes: MeshBasicMaterial;
  private readonly ring: MeshBasicMaterial;
  private readonly key: DirectionalLight;
  private readonly floor: MeshStandardMaterial;

  constructor(private readonly stage: Stage) {
    const { scene } = this, env = new Scene(), box = (x: number, y: number, z: number, w: number, h: number, p: number, tint = '#ffffff') => { const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(tint).multiplyScalar(p), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); };
    env.add(new Mesh(new SphereGeometry(50), new MeshBasicMaterial({ color: '#16282b', side: BackSide })));
    box(0, 12, 0, 9, 18, 5.4); box(-14, 6, 4, 3, 16, 4.2); box(14, 6, -4, 3, 16, 3.2); box(0, 5, -16, 18, 2, 4); box(0, 4, 16, 16, 1.4, 3.4); box(10, 1.4, 12, 6, 1, 2.2, '#ffd21f'); box(-11, 1.2, -9, 7, 1, 1.8, '#00c98a');
    const gen = new PMREMGenerator(stage.renderer);
    this.env = gen.fromScene(env, 0.02).texture; gen.dispose(); disposeTree(env);
    scene.environment = this.env; scene.environmentIntensity = 0.62; scene.background = new Color('#061315');
    this.floor = new MeshStandardMaterial({ map: mural(), roughness: 0.42, metalness: 0, envMapIntensity: 0.2, transparent: true, opacity: 0.9 });
    const floor = new Mesh(sweep(), this.floor);
    floor.receiveShadow = true; floor.name = 'floor';
    scene.add(floor);
    this.tubes = new MeshBasicMaterial({ color: new Color('#fff6df').multiplyScalar(3.2) });
    for (const x of [-7.5, 0, 7.5]) { const t = new Mesh(new CylinderGeometry(0.07, 0.07, 15, 10).rotateX(Math.PI / 2), this.tubes); t.position.set(x, 8.2, -2); scene.add(t); }
    this.ring = new MeshBasicMaterial({ color: new Color('#ffd21f').multiplyScalar(0.9), transparent: true });
    const ring = new Mesh(new TorusGeometry(3.05, 0.018, 8, 120).rotateX(Math.PI / 2), this.ring);
    ring.position.y = 0.02; ring.name = 'ring'; scene.add(ring);
    this.key = new DirectionalLight('#fff3dc', 1.7);
    this.key.position.set(-5, 10, 5); this.key.castShadow = true; this.key.shadow.mapSize.set(2048, 2048); this.key.shadow.normalBias = 0.03; this.key.shadow.radius = 5;
    const c = this.key.shadow.camera; c.left = -13; c.right = 13; c.bottom = -7; c.top = 7; c.near = 1; c.far = 30;
    const wash = new SpotLight('#ffe9b8', 90, 40, 0.75, 0.9, 1.7);
    wash.position.set(0, 11, 3); wash.target.position.set(0, 4, -13);
    scene.add(this.key, wash, wash.target, new HemisphereLight('#cfe6e6', '#2b3a36', 0.3));
    // O som do porta-malas chega à parte: só existe aqui.
    void import('./car/boom').then((m) => { this.trunk = m; this.rebuild(); });
  }

  show(list: { look: Look; name: string }[], mode: string): void {
    if (mode !== this.mode) { this.dragYaw = this.dragPitch = 0; this.zoom = 1; this.idle = 0; }
    this.mode = mode; this.wanted = list; this.rebuild();
  }
  private rebuild(): void {
    const list = this.wanted, spot = this.spots(list.length);
    while (this.slots.length > list.length) this.drop(this.slots.pop()!);
    list.forEach(({ look, name }, i) => {
      const key = packLook(look).join() + (this.trunk ? 1 : 0), old = this.slots[i], [x, z] = spot[i];
      if (old?.key === key) { old.x = x; old.z = z; old.name = name; return; }
      const holder = old?.holder ?? new Group(), fresh = !old || old.car.look.car !== look.car, car = new CarModel(look, this.stage.quality === 'low' ? 0.6 : 1, true, this.trunk), mirror = this.stage.quality === 'low' ? null : new CarModel(look, 0.5, false, this.trunk);
      if (old) { holder.remove(old.car); old.car.dispose(); if (old.mirror) { holder.remove(old.mirror); old.mirror.dispose(); } } else this.scene.add(holder);
      holder.add(car);
      // O reflexo do piso é um segundo carro de cabeça para baixo, visto através dele.
      if (mirror) { mirror.scale.y = -1; holder.add(mirror); }
      this.slots[i] = { key, car, mirror, holder, spin: old?.spin ?? 0, drop: fresh ? 1 : old?.drop ?? 0, x, z, name };
      if (!old) holder.position.set(x, 0, z);
    });
  }
  private tall = false;
  private get cols(): number { const n = this.wanted.length; return this.tall ? Math.min(2, n) : n > 3 ? Math.ceil(n / 2) : n; }
  /** Onde cada carro fica. No lobby, filas de trás entram nos vãos da fila da frente. */
  private spots(n: number): [number, number][] {
    if (this.mode !== 'lobby') return Array.from({ length: n }, () => [0, 0]);
    const c = this.cols;
    return Array.from({ length: n }, (_, i) => { const row = Math.floor(i / c), here = Math.min(c, n - row * c); return [((i % c) - (here - 1) / 2 + (!this.tall && row && here === c ? 0.5 : 0)) * GAP, row * 6]; });
  }
  private drop(s: Slot): void { this.scene.remove(s.holder); s.car.dispose(); s.mirror?.dispose(); }

  drag(dx: number, dy: number): void { this.dragYaw -= dx * 0.008; this.dragPitch = clamp(this.dragPitch + dy * 0.005, -0.16, 0.9); this.idle = 0; }
  wheel(d: number): void { this.zoom = clamp(this.zoom * (1 + d * 0.0008), 0.62, 1.35); this.idle = 0; }

  update(dt: number, time: number, w: number, h: number): void {
    const many = this.mode === 'lobby', to = SHOTS[this.mode] ?? SHOTS.car, { camera } = this.stage, c = this.cur, k = 4.2, tall = w / h < 1;
    if (tall !== this.tall) { this.tall = tall; const at = this.spots(this.slots.length); this.slots.forEach((s, i) => { [s.x, s.z] = at[i]; }); }
    const rows = many ? Math.ceil(this.slots.length / Math.max(1, this.cols)) : 1;
    this.idle += dt;
    const swing = many ? Math.sin(time * 0.15) * 0.16 : this.mode === 'title' ? Math.sin(time * 0.17) * 0.35 : this.idle > 9 ? (this.dragYaw += dt * 0.16, 0) : 0;
    const want = to.yaw + this.dragYaw + swing;
    c.yaw = damp(c.yaw, c.yaw + mod(want - c.yaw + Math.PI, Math.PI * 2) - Math.PI, k, dt);
    c.pitch = damp(c.pitch, clamp(to.pitch + (rows > 1 ? (tall ? 0.3 : 0.06) : 0) + this.dragPitch, 0.015, 1.2), k, dt);
    // Na tela em pé o carro precisa de mais distância para caber de lado.
    const cols = this.cols + (rows > 1 && !tall ? 0.5 : 0), across = (m: number, part: number) => m / (0.611 * (w / h) * part) / to.dist;
    const fit = many ? Math.max(1, across(cols * GAP + 0.5, tall ? 0.96 : 0.72)) : tall ? Math.max(1.75, across(5, 1)) : w / h < 1.5 ? 1.22 : 1;
    c.dist = damp(c.dist, to.dist * fit * this.zoom, k, dt);
    c.look = damp(c.look, to.look, k, dt);
    c.x = damp(c.x, tall ? 0 : to.x, k, dt); c.y = damp(c.y, tall ? (many ? 0 : this.mode === 'title' ? 0.1 : 0.2) : to.y, k, dt);
    const ch = Math.cos(c.pitch) * c.dist;
    camera.up.set(0, 1, 0);
    camera.position.set(Math.sin(c.yaw) * ch, c.look + Math.sin(c.pitch) * c.dist, -Math.cos(c.yaw) * ch);
    // A parede fica sempre atrás do carro: o cenário gira junto com a câmera.
    camera.lookAt(new Vector3(0, c.look, 0));
    camera.fov = 34; camera.near = 0.1; camera.far = 120;
    camera.setViewOffset(w, h, -c.x * w, -c.y * h * -1, w, h);
    camera.updateProjectionMatrix();
    // De longe, o galpão cresce junto: o piso nunca acaba dentro da tela.
    const big = Math.max(1, c.dist / 13);
    for (const o of this.scene.children) if (!this.slots.some((s) => s.holder === o)) { o.rotation.y = -c.yaw + Math.PI; if (o.name === 'floor') o.scale.setScalar(big); }
    this.key.rotation.y = 0;
    this.key.position.set(-5, 10, 5).applyAxisAngle(camera.up, -c.yaw + Math.PI);
    this.ring.opacity = damp(this.ring.opacity, many ? 0 : 1, 5, dt);
    this.scene.getObjectByName('ring')!.visible = this.ring.opacity > 0.03;
    this.labels.length = 0;
    for (const [i, s] of this.slots.entries()) {
      s.drop = Math.max(0, s.drop - dt * 1.9);
      s.spin = many ? s.spin + dt * 0.45 : damp(s.spin, Math.round(s.spin / (Math.PI * 2)) * Math.PI * 2, 5, dt);
      const fall = s.drop ** 3 * 1.3, bob = Math.sin(time * 1.9 + i * 1.3) * 0.018;
      s.holder.position.x = damp(s.holder.position.x, s.x, 7, dt);
      s.holder.position.z = damp(s.holder.position.z, s.z, 7, dt);
      s.holder.rotation.y = s.spin + s.drop ** 2 * 1.1;
      const pose = { steer: Math.sin(time * 0.6 + i) * 0.5, speed: 3, throttle: 0.5, braking: false, boost: 0, time: time + i };
      for (const [m, q] of [[s.car, 1], [s.mirror, -1]] as const) { if (!m) continue; m.position.y = q * (fall + bob); m.pose(pose, dt); m.beat(this.beat); }
      const p = new Vector3(s.holder.position.x, s.car.info.shape.H + 0.75 + s.holder.position.z * 0.16, s.holder.position.z).project(camera);
      this.labels.push({ name: s.name, x: (p.x * 0.5 + 0.5) * w, y: (0.5 - p.y * 0.5) * h });
    }
    this.stage.scene = this.scene; this.stage.exposure = 1; this.stage.bloomPower = lerp(0.16, 0.24, this.beat);
  }
  /** Devolve a câmera para a corrida. */
  leave(): void { const { camera } = this.stage; camera.clearViewOffset(); camera.near = 0.25; camera.far = 14000; camera.updateProjectionMatrix(); for (const s of this.slots.splice(0)) this.drop(s); }
}
