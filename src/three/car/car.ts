import { AdditiveBlending, CanvasTexture, Color, ConeGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, ShaderMaterial, Vector3, type BufferGeometry, type Material, type MeshBasicMaterial as Basic } from 'three';
import { FLAMES, GLOWS, packLook, type Look } from '../../game/look';
import { CARS } from '../../sim/cars';
import { buildBody, type BodyInfo, type Mat } from './body';
import { materialsFor } from './materials';
import { buildParts, merged, type PartMat } from './parts';
import type { buildBoom, buildCone, cutLid } from './boom';
import { buildPod } from './pods';
import { SHAPES } from './shapes';

/** Quanto o carro todo sobe em relação às medidas da carroceria. */
export const HOVER = 0.06;

const bodies = new Map<string, { parts: Map<Mat, BufferGeometry>; info: BodyInfo }>();
export function bodyOf(car: number, detail: number) {
  const key = car + '/' + detail;
  let b = bodies.get(key);
  if (!b) bodies.set(key, (b = buildBody(SHAPES[CARS[car].id], detail)));
  return b;
}
interface PodGeometry { fixed: Map<PartMat, BufferGeometry>; spin: Map<PartMat, BufferGeometry>; jets: { at: Vector3; r: number }[] }
const pods = new Map<string, PodGeometry>();
const podOf = (style: number, r: number, l: number, detail: number): PodGeometry => {
  const key = [style, r, l, detail].join('/');
  let g = pods.get(key);
  if (!g) { const p = buildPod(style, r, l, detail); pods.set(key, (g = { fixed: merged(p.fixed), spin: merged(p.spin), jets: p.jets })); }
  return g;
};

let glowTexture: CanvasTexture | null = null;
function softGlow(): CanvasTexture {
  if (glowTexture) return glowTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!, q = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.35, 'rgba(255,255,255,.42)'); q.addColorStop(0.7, 'rgba(255,255,255,.09)'); q.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = q;
  g.fillRect(0, 0, 128, 128);
  return (glowTexture = new CanvasTexture(c));
}

const flameGeometry = new ConeGeometry(1, 1, 20, 12, true).translate(0, 0.5, 0).rotateX(Math.PI / 2);
const flameMaterial = (color: string) => new ShaderMaterial({
  transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
  uniforms: { uColor: { value: new Color(color) }, uTime: { value: 0 }, uPower: { value: 0 } },
  vertexShader: /* glsl */ `varying float vT; varying float vA; uniform float uTime; uniform float uPower;
    void main(){ vT=position.z; vA=atan(position.y,position.x); vec3 p=position; float w=sin(uTime*47.+p.z*11.)*.1*p.z+sin(uTime*83.+p.z*23.)*.05*p.z; p.xy*=1.+w; p.xy+=vec2(sin(uTime*31.),cos(uTime*37.))*.06*p.z*p.z; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
  fragmentShader: /* glsl */ `varying float vT; varying float vA; uniform vec3 uColor; uniform float uTime; uniform float uPower;
    void main(){ float d=.72+.28*sin(vT*26.-uTime*60.); float fade=pow(max(0.,1.-vT),1.5); vec3 c=mix(vec3(1.),uColor,smoothstep(0.,.3,vT)); float s=.8+.2*sin(vA*6.+uTime*40.); gl_FragColor=vec4(c*fade*d*s*uPower*2.4,1.); }`,
});

export interface CarPose {
  /** -1 a 1. */
  steer: number;
  speed: number;
  throttle: number;
  braking: boolean;
  boost: number;
  time: number;
}

/** O som do porta-malas vem de fora: só a garagem carrega. */
export interface Trunk { buildBoom: typeof buildBoom; buildCone: typeof buildCone; cutLid: typeof cutLid }

/** Um carro pronto para a cena. A frente aponta para -z e o chão fica em y = 0. */
export class CarModel extends Group {
  readonly body = new Group();
  readonly info: BodyInfo;
  readonly key: string;
  /** Casca grossa da carroceria e dos foguetes, em esferas: serve para o carro inclinado não entrar no chão nem no muro. */
  readonly hull: { at: Vector3; r: number }[] = [];
  private readonly pods: { group: Group; spin: Group; front: boolean; side: number }[] = [];
  private readonly jets: Mesh[] = [];
  private readonly flames: Mesh[] = [];
  private readonly flame: ShaderMaterial;
  private readonly owned: (Material | BufferGeometry)[] = [];
  private readonly brake: Basic;
  private readonly under: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly cones: { mesh: Group; at: Vector3; r: number }[] = [];
  private turned = 0;
  private power = 0;

  constructor(readonly look: Look, detail = 1, shadows = true, trunk: Trunk | null = null) {
    super();
    this.key = packLook(look).join();
    const { parts, info } = bodyOf(look.car, detail), mats = materialsFor(look, info), s = info.shape;
    this.info = info;
    this.brake = mats.brake;
    this.owned.push(...mats.own);
    const add = (to: Group, mat: string, g: BufferGeometry, cast: boolean) => {
      const m = new Mesh(g, mats.of[mat]);
      m.castShadow = cast && shadows;
      m.receiveShadow = shadows && mat !== 'glass';
      if (mat === 'glass') m.renderOrder = 2;
      if (mat === 'lens' || mat === 'redLens') m.renderOrder = 3;
      to.add(m);
      return m;
    };
    const open = trunk && look.sound ? trunk.buildBoom(look.sound, info) : null, tail = open ? new Map() : undefined, lid = new Group();
    for (const [mat, g] of parts) {
      const cast = mat === 'paint' || mat === 'trim' || mat === 'glass';
      if (!open || !trunk) { add(this.body, mat, g, cast); continue; }
      const cut = trunk.cutLid(g, info);
      for (const [to, piece] of [[this.body, cut.rest], [lid, cut.lid]] as const) if (piece) { this.owned.push(piece); add(to, mat, piece, cast); }
      if (cut.back) { this.owned.push(cut.back); add(lid, 'dark', cut.back, false); }
    }
    const extra = buildParts(info, look, detail, tail);
    for (const [mat, g] of merged(extra.bag)) { this.owned.push(g); add(this.body, mat, g, mat === 'paint' || mat === 'carbon'); }

    if (open && trunk) {
      for (const [mat, g] of merged(open.bag)) { this.owned.push(g); add(this.body, mat, g, mat === 'trim'); }
      // Tampa e aerofólio foram medidos na carroceria: dentro da dobradiça, desconta a posição dela.
      for (const [mat, g] of [...merged(open.lid), ...merged(tail!)]) { this.owned.push(g); add(lid, mat, g, mat === 'paint' || mat === 'carbon'); }
      for (const m of lid.children) m.position.sub(open.hinge);
      lid.position.copy(open.hinge); lid.rotation.x = -open.open; this.body.add(lid);
      const cone = merged(trunk.buildCone());
      for (const g of cone.values()) this.owned.push(g);
      for (const c of open.cones) {
        const mesh = new Group();
        for (const [mat, g] of cone) add(mesh, mat, g, false);
        mesh.position.copy(c.at); mesh.scale.setScalar(c.r); this.body.add(mesh);
        this.cones.push({ mesh, at: c.at, r: c.r });
      }
    }

    const jet: { group: Group; at: Vector3; r: number }[] = [];
    for (const [i, seat] of info.pods.entries()) {
      const pod = podOf(look.pod, seat.r, seat.l, detail);
      for (const side of [1, -1]) {
        const group = new Group(), spin = new Group();
        for (const [mat, g] of pod.fixed) add(group, mat, g, mat === 'rim' || mat === 'metal');
        for (const [mat, g] of pod.spin) add(spin, mat, g, false);
        group.position.set(side * seat.x, seat.y, -seat.f);
        // Do outro lado o mesmo foguete é espelhado, para o suporte ficar sempre para dentro.
        group.scale.x = side;
        group.add(spin);
        this.body.add(group);
        this.pods.push({ group, spin, front: i === 0, side });
        for (const j of pod.jets) jet.push({ group, at: j.at, r: j.r });
      }
    }
    for (const seat of info.pods) {
      // O raio de verdade do foguete, com as aletas.
      let R = seat.r;
      for (const g of podOf(look.pod, seat.r, seat.l, detail).fixed.values()) { g.computeBoundingBox(); const b = g.boundingBox!; R = Math.max(R, b.max.x, b.max.y, -b.min.y); }
      for (const q of [1, -1]) for (const z of [-0.5, 0.5]) this.hull.push({ at: new Vector3(q * seat.x, seat.y, -seat.f + z * seat.l), r: R });
    }
    for (const u of [-0.96, -0.5, 0, 0.5, 0.96]) for (const q of [1, -1]) this.hull.push({ at: new Vector3(q * (info.sillX(u * s.L) + 0.02), info.sillY(u * s.L) + 0.03, -u * s.L), r: 0.08 });
    this.body.position.y = HOVER;
    this.add(this.body);

    this.flame = flameMaterial(FLAMES[look.flame][1]);
    this.owned.push(this.flame);
    for (const j of jet) {
      const m = new Mesh(flameGeometry, this.flame);
      m.position.copy(j.at);
      m.renderOrder = 5;
      m.userData.r = j.r;
      j.group.add(m);
      this.jets.push(m);
    }
    for (const at of extra.exhausts) {
      const m = new Mesh(flameGeometry, this.flame);
      m.position.copy(at);
      m.visible = false;
      m.renderOrder = 5;
      m.userData.r = look.exhaust === 4 ? 0.16 : look.exhaust === 1 ? 0.085 : 0.06;
      this.body.add(m);
      this.flames.push(m);
    }
    const mat = new MeshBasicMaterial({ map: softGlow(), color: new Color(GLOWS[look.glow][1]).multiplyScalar(0.9), transparent: true, blending: AdditiveBlending, depthWrite: false });
    const plane = new PlaneGeometry(s.W * 3.3, s.L * 2.75).rotateX(-Math.PI / 2);
    this.owned.push(mat, plane);
    this.under = new Mesh(plane, mat);
    this.under.position.y = 0.035;
    this.under.renderOrder = 1;
    this.add(this.under);
  }

  get exhaustWorld(): Vector3[] { return this.jets.slice(-Math.max(2, this.jets.length / 2)).map((f) => f.getWorldPosition(new Vector3())); }

  pose(p: CarPose, dt: number): void {
    this.turned += (p.speed * dt) / 0.36;
    const fast = Math.min(1, p.speed / 60);
    for (const w of this.pods) {
      w.spin.rotation.z = this.turned * 2.2;
      // Parado o empuxo vai um pouco para baixo; andando, para trás. Na curva os da frente viram.
      w.group.rotation.x = (1 - fast) * (w.front ? -0.05 : -0.08) - (p.braking ? 0.08 : 0);
      w.group.rotation.y = w.front ? -p.steer * 0.12 : p.steer * 0.05;
    }
    this.brake.color.set('#ff1410').multiplyScalar(p.braking ? 4.2 : 1.5);
    const want = p.boost > 0 ? 1 : p.throttle * 0.28;
    this.power += (want - this.power) * Math.min(1, dt * 14);
    this.flame.uniforms.uTime.value = p.time;
    this.flame.uniforms.uPower.value = 0.34 + this.power * 0.66;
    const flick = 0.94 + 0.06 * Math.sin(p.time * 57);
    for (const f of this.jets) {
      const r = f.userData.r as number, k = 0.3 + this.power * 0.9;
      f.scale.set(r * (0.86 + this.power * 0.3), r * (0.86 + this.power * 0.3), (0.16 + k * r * 8.5) * flick);
    }
    for (const f of this.flames) {
      const r = f.userData.r as number;
      f.visible = this.power > 0.03;
      f.scale.set(r * (0.8 + this.power * 0.9), r * (0.8 + this.power * 0.9), 0.15 + this.power * (r * 13 + 0.7));
    }
    this.under.material.opacity = 0.62 + 0.2 * Math.sin(p.time * 9) * 0.25 + this.power * 0.3;
  }

  /** Faz os cones do som pularem; `v` de 0 a 1 é a força do grave agora. */
  beat(v: number): void { for (const c of this.cones) { c.mesh.position.z = c.at.z + v * c.r * 0.2; c.mesh.scale.setScalar(c.r * (1 + v * 0.02)); } if (this.cones.length) this.body.position.y = HOVER + v * 0.008; }

  dispose(): void {
    for (const o of this.owned) { (o.userData as { dispose?: () => void }).dispose?.(); o.dispose(); }
  }
}
