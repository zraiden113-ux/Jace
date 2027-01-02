import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Group, Mesh, PlaneGeometry, PointLight, Quaternion, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { Kind, Particles } from './particles';
import { NOISE } from './world/noise';

const C = (v: string) => new Color(v);
const FIRE = C('#ff7a1f'), FIRE2 = C('#ffb347'), SMOKE = C('#3a342f'), ASH = C('#5d554e'), WHITE = C('#fff3dd'), CYAN = C('#35dcff'), VIOLET = C('#9a5cff'), YELLOW = C('#ffd21f'), METAL = C('#8a8f96');
/** Azul, laranja e roxo: um tom por nível de carga da deriva. */
export const DRIFT_COLORS = ['#dfe9ff', '#2fa8ff', '#ff8a1c', '#c44bff'].map(C);
const Z = new Vector3(0, 0, 1);

/** Onda que corre rente à pista. */
class Waves {
  readonly group = new Group();
  private readonly pool: { mesh: Mesh<PlaneGeometry, ShaderMaterial>; life: number; max: number; size: number; vel: Vector3 }[] = [];
  constructor() {
    for (let i = 0; i < 14; i++) {
      const m = new ShaderMaterial({
        transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: { uT: { value: 0 }, uC: { value: new Color() }, uSeed: { value: i * 3.7 } },
        vertexShader: 'varying vec2 vQ; varying float vN; void main(){ vQ=position.xy; vec4 v=modelViewMatrix*vec4(position,1.); vN=-v.z; gl_Position=projectionMatrix*v; }',
        fragmentShader: `varying vec2 vQ; varying float vN; uniform float uT,uSeed; uniform vec3 uC; ${NOISE} void main(){ float r=length(vQ), a=atan(vQ.y,vQ.x); float n=nv(vec2(a*5.+uSeed,uT*3.))*.5+nv(vec2(a*17.,uSeed))*.5; float front=.96-.12*n*uT; float w=.1+.3*(1.-uT); float b=smoothstep(front-w,front,r)*smoothstep(front+.03,front,r); float rays=pow(nv(vec2(a*26.+uSeed,1.)),3.)*smoothstep(0.,.9,r)*smoothstep(front,front-.1,r)*(1.-uT); float f=pow(1.-uT,1.6); gl_FragColor=vec4(uC*(b*.9+rays*.8+smoothstep(.05,0.,abs(r-front+.015))*1.1)*f*(.12+.88*smoothstep(3.,13.,vN)),1.); }`,
      });
      const mesh = new Mesh(new PlaneGeometry(2, 2), m);
      mesh.visible = false;
      mesh.renderOrder = 6;
      this.group.add(mesh);
      this.pool.push({ mesh, life: 1, max: 1, size: 1, vel: new Vector3() });
    }
  }
  add(at: Vector3, normal: Vector3, size: number, life: number, color: Color, power: number, vel?: Vector3): void {
    const w = this.pool.reduce((a, b) => (a.life / a.max > b.life / b.max ? a : b));
    w.life = 0; w.max = life; w.size = size; w.vel.copy(vel ?? new Vector3());
    w.mesh.position.copy(at); w.mesh.quaternion.setFromUnitVectors(Z, normal); w.mesh.visible = true;
    (w.mesh.material.uniforms.uC.value as Color).copy(color).multiplyScalar(power);
    w.mesh.scale.setScalar(0.01);
  }
  update(dt: number): void {
    for (const w of this.pool) {
      if (!w.mesh.visible) continue;
      w.life += dt;
      const t = w.life / w.max;
      if (t >= 1) { w.mesh.visible = false; continue; }
      w.mesh.position.addScaledVector(w.vel, dt);
      w.mesh.scale.setScalar(w.size * (1 - (1 - t) ** 3));
      w.mesh.material.uniforms.uT.value = t;
    }
  }
}

/** Cúpula de energia do pulso e do escudo quebrando. */
function domeMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: { uT: { value: 0 }, uTime: { value: 0 }, uC: { value: new Color() }, uHit: { value: 0 } },
    vertexShader: 'varying vec3 vN,vV,vP; void main(){ vP=position; vec4 v=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-v.xyz); gl_Position=projectionMatrix*v; }',
    fragmentShader: `varying vec3 vN,vV,vP; uniform float uT,uTime,uHit; uniform vec3 uC; ${NOISE}
      void main(){ float fr=pow(clamp(1.-abs(dot(normalize(vN),vV)),0.,1.),2.2); vec2 q=vec2(atan(vP.z,vP.x)*3.2,vP.y*3.2); vec2 r=vec2(1.,1.732),h=r*.5; vec2 a=mod(q*1.6,r)-h,b=mod(q*1.6-h,r)-h; vec2 g=abs(dot(a,a)<dot(b,b)?a:b); float e=max(dot(g,normalize(r)),g.x); float hex=smoothstep(.4,.5,e); float arc=pow(1.-abs(nf(q*.9+uTime*.7)*2.-1.),14.); float f=1.-uT; gl_FragColor=vec4(uC*(fr*.85+hex*(.16+uHit)+arc*.7+.025)*f,1.); }`,
  });
}

/** Raio entre dois pontos, refeito a cada quadro. */
class Bolts {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly pos: BufferAttribute;
  private readonly side: BufferAttribute;
  private readonly list: { from: () => Vector3; to: () => Vector3; life: number }[] = [];
  private static readonly SEG = 14;
  constructor(private readonly max = 10) {
    const g = new BufferGeometry(), n = max * 2 * (Bolts.SEG + 1), idx: number[] = [];
    this.pos = new BufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage);
    this.side = new BufferAttribute(new Float32Array(n * 2), 2).setUsage(DynamicDrawUsage);
    for (let b = 0; b < max; b++) for (let i = 0; i < Bolts.SEG; i++) { const a = (b * (Bolts.SEG + 1) + i) * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    g.setAttribute('position', this.pos); g.setAttribute('aSide', this.side); g.setIndex(idx);
    this.mesh = new Mesh(g, new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, vertexShader: 'attribute vec2 aSide; varying vec2 vS; void main(){ vS=aSide; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 vS; void main(){ float a=1.-abs(vS.x); a=max(a,0.); gl_FragColor=vec4((vec3(.45,.3,1.)*pow(a,1.5)*1.3+vec3(1.)*pow(a,7.)*3.)*vS.y,1.); }' }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 9;
  }
  add(from: () => Vector3, to: () => Vector3, life = 0.55): void { this.list.push({ from, to, life }); if (this.list.length > this.max) this.list.shift(); }
  update(dt: number, camera: Vector3): void {
    const p = new Vector3(), d = new Vector3(), w = new Vector3(), v = new Vector3();
    for (let i = this.list.length - 1; i >= 0; i--) if ((this.list[i].life -= dt) <= 0) this.list.splice(i, 1);
    this.mesh.visible = this.list.length > 0;
    for (let b = 0; b < this.max; b++) {
      const q = this.list[b], a = q?.from(), e = q?.to(), len = q ? a!.distanceTo(e!) : 0;
      if (q) d.copy(e!).sub(a!).normalize();
      for (let i = 0; i <= Bolts.SEG; i++) {
        const k = (b * (Bolts.SEG + 1) + i) * 2, t = i / Bolts.SEG;
        if (!q) { this.pos.setXYZ(k, 0, -9e3, 0); this.pos.setXYZ(k + 1, 0, -9e3, 0); continue; }
        const j = Math.sin(t * Math.PI) * Math.min(2.4, len * 0.1);
        p.copy(a!).lerp(e!, t); p.x += (Math.random() - 0.5) * 2 * j; p.y += (Math.random() - 0.3) * 2 * j; p.z += (Math.random() - 0.5) * 2 * j;
        w.copy(d).cross(v.copy(camera).sub(p)).normalize().multiplyScalar(0.3);
        this.pos.setXYZ(k, p.x + w.x, p.y + w.y, p.z + w.z); this.pos.setXYZ(k + 1, p.x - w.x, p.y - w.y, p.z - w.z);
        const f = Math.min(1, q.life * 5) * (0.5 + Math.random() * 0.5);
        this.side.setXY(k, -1, f); this.side.setXY(k + 1, 1, f);
      }
    }
    this.pos.needsUpdate = this.side.needsUpdate = true;
  }
}

/** Explosões, faíscas, ondas e clarões da corrida. */
export class Fx {
  readonly group = new Group();
  readonly particles = new Particles();
  private readonly waves = new Waves();
  private readonly bolts = new Bolts();
  private readonly lights: { light: PointLight; life: number; max: number; power: number; vel: Vector3 }[] = [];
  private readonly domes: { mesh: Mesh<SphereGeometry, ShaderMaterial>; life: number; max: number; size: number; follow: (() => Vector3) | null }[] = [];
  /** Tremida pedida no quadro, de 0 a 1, conforme a distância da câmera. */
  shake = 0;
  readonly flash = new Color(0, 0, 0);
  private readonly cam = new Vector3();

  constructor(lights: number) {
    this.group.add(this.particles.mesh, this.waves.group, this.bolts.mesh);
    // As luzes ficam sempre na cena: mudar a quantidade delas recompilaria todos os materiais no meio da corrida.
    for (let i = 0; i < lights; i++) { const light = new PointLight('#ff8a3a', 0, 70, 1.6); this.group.add(light); this.lights.push({ light, life: 1, max: 1, power: 0, vel: new Vector3() }); }
    for (let i = 0; i < 4; i++) { const mesh = new Mesh(new SphereGeometry(1, 48, 24), domeMaterial()); mesh.visible = false; mesh.renderOrder = 6; this.group.add(mesh); this.domes.push({ mesh, life: 1, max: 1, size: 1, follow: null }); }
  }

  private near(at: Vector3, reach: number): number { return Math.max(0, 1 - at.distanceTo(this.cam) / reach); }
  private light(at: Vector3, color: Color, power: number, life: number, vel?: Vector3): void {
    if (!this.lights.length) return;
    const q = this.lights.reduce((a, b) => (a.life / a.max > b.life / b.max ? a : b));
    q.light.position.copy(at); q.light.position.y += 1.5; q.light.color.copy(color); q.power = power; q.life = 0; q.max = life; q.vel.copy(vel ?? new Vector3());
  }
  private dome(at: Vector3, size: number, life: number, color: Color, follow: (() => Vector3) | null = null): void {
    const d = this.domes.reduce((a, b) => (a.life / a.max > b.life / b.max ? a : b));
    d.life = 0; d.max = life; d.size = size; d.follow = follow; d.mesh.visible = true; d.mesh.position.copy(at);
    (d.mesh.material.uniforms.uC.value as Color).copy(color);
  }

  /** Míssil ou mina acertando. `vel` é a velocidade de quem levou, para a bola de fogo acompanhar um pouco. */
  explode(at: Vector3, up: Vector3, vel: Vector3, size = 1, tone: 'fire' | 'violet' = 'fire'): void {
    const p = this.particles, hot = tone === 'fire' ? FIRE : VIOLET, hot2 = tone === 'fire' ? FIRE2 : C('#ff5ad0'), drift = vel.clone().multiplyScalar(0.5), lift = up.clone().multiplyScalar(5).add(drift), c = at.clone().addScaledVector(up, 0.9);
    p.emit({ kind: Kind.Glow, at: c, vel: drift, size: 4.5 * size, life: 0.12, color: WHITE, power: 1.2 });
    p.emit({ kind: Kind.Glow, at: c, vel: drift, size: 6 * size, grow: 9, life: 0.4, color: hot, power: 0.55 });
    p.emit({ kind: Kind.Star, at: c, vel: drift, size: 9 * size, life: 0.28, color: hot2, power: 2.2 });
    p.emit({ kind: Kind.Fire, at: c, vel: lift, spread: 15 * size, size: 1.5 * size, grow: 5.5 * size, life: 0.8, drag: 2.8, color: hot, power: 1.15, jitter: 0.9 }, 26);
    p.emit({ kind: Kind.Fire, at: c, vel: lift.clone().addScaledVector(up, 9), spread: 6 * size, size: 2.4 * size, grow: 4, life: 1.05, drag: 2, color: hot2, power: 1.3, jitter: 1.2 }, 9);
    p.emit({ kind: Kind.Smoke, at: c, vel: lift.clone().addScaledVector(up, 5), spread: 10 * size, size: 1.8 * size, grow: 5.2 * size, life: 1.7, drag: 2, gravity: -2.5, color: SMOKE, jitter: 1.4 }, 13);
    p.emit({ kind: Kind.Smoke, at: c, vel: drift, spread: 20 * size, size: 1.1, grow: 4, life: 1.1, drag: 3, color: ASH, jitter: 0.6 }, 9);
    p.emit({ kind: Kind.Spark, at: c, vel: lift.clone().addScaledVector(up, 12), spread: 46 * size, size: 0.1, life: 1, drag: 1.1, gravity: 30, color: hot2, power: 5 }, 80);
    p.emit({ kind: Kind.Spark, at: c, vel: drift, spread: 80 * size, size: 0.16, life: 0.34, drag: 2, color: WHITE, power: 5 }, 26);
    p.emit({ kind: Kind.Shard, at: c, vel: lift.clone().addScaledVector(up, 11), spread: 22 * size, size: 0.16, life: 1.5, drag: 0.5, gravity: 28, color: METAL, power: 0.5, jitter: 0.5 }, 22);
    p.emit({ kind: Kind.Shard, at: c, vel: lift.clone().addScaledVector(up, 8), spread: 18 * size, size: 0.1, life: 1.3, drag: 0.5, gravity: 28, color: hot, power: 3, jitter: 0.5 }, 16);
    this.waves.add(at.clone().addScaledVector(up, 0.15), up, 21 * size, 0.62, hot2, 1.5, drift);
    this.waves.add(at.clone().addScaledVector(up, 0.25), up, 11 * size, 0.36, WHITE, 1.0, drift);
    p.emit({ kind: Kind.Ring, at: c, vel: drift, size: 2, grow: 40 * size, life: 0.42, color: hot2, power: 0.8 });
    this.light(c, hot, 380 * size, 0.6, drift);
    const k = this.near(at, 130);
    this.shake = Math.max(this.shake, k * k * 1.15 * size);
    this.flash.add(hot2.clone().multiplyScalar(0.07 * this.near(at, 26)));
  }

  /** O pulso sai do carro, corre pela pista e solta raios em quem alcança. */
  pulse(at: () => Vector3, up: Vector3, vel: Vector3, targets: (() => Vector3)[]): void {
    const c = at();
    this.dome(c, 46, 0.85, C('#7a4dff').multiplyScalar(0.7), at);
    this.dome(c, 24, 0.5, C('#35dcff').multiplyScalar(0.5), at);
    this.waves.add(c.clone().addScaledVector(up, 0.2), up, 62, 0.85, VIOLET, 1.9, vel);
    this.waves.add(c.clone().addScaledVector(up, 0.3), up, 34, 0.55, CYAN, 1.3, vel);
    const p = this.particles;
    p.emit({ kind: Kind.Star, at: c, vel, size: 7, life: 0.35, color: VIOLET, power: 2.4 });
    p.emit({ kind: Kind.Glow, at: c, vel, size: 7, life: 0.35, color: CYAN, power: 0.9 });
    p.emit({ kind: Kind.Spark, at: c, vel, spread: 70, size: 0.12, life: 0.7, drag: 1.5, color: VIOLET, power: 5 }, 70);
    for (const t of targets) for (let i = 0; i < 2; i++) this.bolts.add(at, t, 0.5 + i * 0.2);
    this.light(c, VIOLET, 340, 0.7, vel);
    this.shake = Math.max(this.shake, this.near(c, 110) * 0.5);
  }
  /** Curto-circuito em quem levou o pulso. */
  shock(at: Vector3, vel: Vector3): void {
    this.particles.emit({ kind: Kind.Spark, at, vel, spread: 26, size: 0.1, life: 0.5, drag: 1, gravity: 14, color: CYAN, power: 5, jitter: 1 }, 26);
    this.particles.emit({ kind: Kind.Glow, at, vel, size: 5, life: 0.35, color: VIOLET, power: 3 });
  }
  shieldBreak(at: () => Vector3, up: Vector3, vel: Vector3): void {
    const c = at(), p = this.particles;
    this.dome(c, 5.5, 0.4, C('#5affc8').multiplyScalar(2.2), at);
    p.emit({ kind: Kind.Shard, at: c, vel: vel.clone().addScaledVector(up, 5), spread: 20, size: 0.34, life: 0.9, drag: 1, gravity: 16, color: C('#5affc8'), power: 2.6, jitter: 2 }, 44);
    p.emit({ kind: Kind.Star, at: c, vel, size: 9, life: 0.3, color: C('#5affc8'), power: 4 });
    this.waves.add(c, up, 10, 0.4, C('#5affc8'), 2.2, vel);
    this.light(c, C('#5affc8'), 200, 0.4, vel);
    this.shake = Math.max(this.shake, this.near(c, 40) * 0.5);
  }
  shieldUp(at: () => Vector3, up: Vector3, vel: Vector3): void {
    const c = at();
    this.waves.add(c, up, 7, 0.5, C('#5affc8'), 2, vel);
    this.particles.emit({ kind: Kind.Ring, at: c, vel, size: 5, grow: -6, life: 0.4, color: C('#5affc8'), power: 2 });
    this.particles.emit({ kind: Kind.Spark, at: c, vel: vel.clone().addScaledVector(up, 9), spread: 8, size: 0.09, life: 0.6, color: C('#5affc8'), power: 4, jitter: 2 }, 24);
  }
  pickup(at: Vector3, up: Vector3, vel: Vector3, color = YELLOW): void {
    const p = this.particles, v = vel.clone().multiplyScalar(0.72);
    p.emit({ kind: Kind.Shard, at, vel: v.clone().addScaledVector(up, 6), spread: 16, size: 0.26, life: 0.85, drag: 0.8, gravity: 22, color, power: 2.2, jitter: 0.8 }, 30);
    p.emit({ kind: Kind.Spark, at, vel: v, spread: 30, size: 0.1, life: 0.5, drag: 1.5, color: WHITE, power: 4 }, 30);
    p.emit({ kind: Kind.Star, at, vel: v, size: 6, life: 0.34, color, power: 4 });
    p.emit({ kind: Kind.Ring, at, vel: v, size: 0.6, grow: 18, life: 0.38, color, power: 2.4 });
    this.waves.add(at.clone().addScaledVector(up, -0.9), up, 7, 0.45, color, 2, v);
  }
  /** Turbina do chão, turbo de item ou de deriva. */
  boost(at: Vector3, back: Vector3, vel: Vector3, color: Color, strong: boolean): void {
    const p = this.particles, v = vel.clone().multiplyScalar(0.8), n = strong ? 1 : 0.6;
    p.emit({ kind: Kind.Spark, at, vel: v.clone().addScaledVector(back, 34), spread: 16, size: 0.13, life: 0.55, drag: 1, color, power: 5, jitter: 0.8 }, Math.round(26 * n));
    p.emit({ kind: Kind.Fire, at, vel: v.clone().addScaledVector(back, 16), spread: 5, size: 0.4, grow: 1.9, life: 0.28, drag: 2, color, power: 0.5, jitter: 0.5 }, Math.round(7 * n));
    p.emit({ kind: Kind.Star, at, vel, size: 3.4 * n, life: 0.18, color, power: 0.8 });
    this.waves.add(at.clone().addScaledVector(back, 2.4), back, 4.4 * n, 0.4, color, 0.6, v);
    if (strong) this.waves.add(at.clone().addScaledVector(back, 3), back, 7, 0.5, color, 0.55, v.clone().multiplyScalar(0.8));
    this.light(at, color, 90 * n, 0.4, vel);
  }
  muzzle(at: Vector3, fwd: Vector3, vel: Vector3): void {
    this.particles.emit({ kind: Kind.Fire, at, vel: vel.clone().addScaledVector(fwd, 20), spread: 6, size: 0.5, grow: 4, life: 0.35, drag: 2, color: FIRE2, power: 2.6 }, 12);
    this.particles.emit({ kind: Kind.Smoke, at, vel, spread: 7, size: 0.7, grow: 3.5, life: 0.9, drag: 2, color: ASH }, 10);
    this.particles.emit({ kind: Kind.Star, at, vel, size: 5, life: 0.2, color: FIRE2, power: 4 });
    this.light(at, FIRE2, 300, 0.25, vel);
  }
  trail(at: Vector3, back: Vector3): void {
    this.particles.emit({ kind: Kind.Fire, at, vel: back.clone().multiplyScalar(12), spread: 1.5, size: 0.42, grow: 1.4, life: 0.24, color: FIRE2, power: 3.2 }, 2);
    this.particles.emit({ kind: Kind.Smoke, at, vel: back.clone().multiplyScalar(6), spread: 1.4, size: 0.36, grow: 2.3, life: 1.1, drag: 1, color: ASH }, 1);
    this.particles.emit({ kind: Kind.Spark, at, vel: back.clone().multiplyScalar(18), spread: 8, size: 0.06, life: 0.35, gravity: 8, color: FIRE2, power: 4 }, 1);
  }
  drift(at: Vector3, up: Vector3, back: Vector3, vel: Vector3, level: number): void {
    const color = DRIFT_COLORS[level];
    this.particles.emit({ kind: Kind.Spark, at, vel: vel.clone().multiplyScalar(0.55).addScaledVector(up, 5).addScaledVector(back, 12), spread: 9 + level * 3, size: 0.07 + level * 0.018, life: 0.42, drag: 0.6, gravity: 20, color, power: 4.5 }, 1 + level);
    if (level > 0 && Math.random() < 0.5) this.particles.emit({ kind: Kind.Glow, at, vel: vel.clone().multiplyScalar(0.9), size: 0.9 + level * 0.3, life: 0.16, color, power: 1.6 });
    if (Math.random() < 0.3) this.particles.emit({ kind: Kind.Smoke, at, vel: vel.clone().multiplyScalar(0.4).addScaledVector(up, 2), spread: 2, size: 0.4, grow: 3, life: 0.7, drag: 1, color: C('#6b7078'), power: 0.7 });
  }
  scrape(at: Vector3, up: Vector3, out: Vector3, vel: Vector3, power: number): void {
    this.particles.emit({ kind: Kind.Spark, at, vel: vel.clone().multiplyScalar(0.55).addScaledVector(up, 4).addScaledVector(out, 6 + power * 12), spread: 8 + power * 22, size: 0.08, life: 0.6, drag: 0.5, gravity: 26, color: FIRE2, power: 5 }, Math.round(8 + power * 46));
    if (power > 0.25) { this.particles.emit({ kind: Kind.Star, at, vel, size: 3 + power * 5, life: 0.18, color: WHITE, power: 3 }); this.particles.emit({ kind: Kind.Shard, at, vel: vel.clone().multiplyScalar(0.6).addScaledVector(up, 6), spread: 9, size: 0.12, life: 0.9, gravity: 26, color: METAL, power: 0.6 }, Math.round(power * 16)); this.light(at, FIRE2, 260 * power, 0.2, vel); }
  }
  confetti(at: Vector3, up: Vector3): void {
    for (const c of ['#ffd21f', '#04b45f', '#2456ff', '#ffffff', '#ff3a6a']) this.particles.emit({ kind: Kind.Shard, at, vel: up.clone().multiplyScalar(19), spread: 17, size: 0.17, life: 3.6, drag: 1.5, gravity: 7, color: C(c), power: 1, jitter: 3 }, 34);
  }

  update(dt: number, camera: Vector3, time: number): void {
    this.cam.copy(camera);
    this.particles.update(dt);
    this.waves.update(dt);
    this.bolts.update(dt, camera);
    for (const q of this.lights) { q.life += dt; const t = Math.min(1, q.life / q.max); q.light.intensity = q.power * (1 - t) ** 2; q.light.position.addScaledVector(q.vel, dt); }
    for (const d of this.domes) {
      if (!d.mesh.visible) continue;
      d.life += dt;
      const t = d.life / d.max;
      if (t >= 1) { d.mesh.visible = false; continue; }
      if (d.follow) d.mesh.position.copy(d.follow());
      d.mesh.scale.setScalar(Math.max(0.01, d.size * (1 - (1 - t) ** 2.6)));
      d.mesh.material.uniforms.uT.value = t; d.mesh.material.uniforms.uTime.value = time;
    }
  }
}

/** Bolha do escudo, presa ao carro. Uma esfera meio quadrada, que abraça o carro sem precisar ficar enorme. */
export function shieldMesh(): Mesh<SphereGeometry, ShaderMaterial> {
  const g = new SphereGeometry(1, 56, 32), p = g.getAttribute('position'), n = 2.9;
  for (let i = 0; i < p.count; i++) { const k = (Math.abs(p.getX(i)) ** n + Math.abs(p.getY(i)) ** n + Math.abs(p.getZ(i)) ** n) ** (-1 / n); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
  g.computeVertexNormals();
  const m = new Mesh(g, domeMaterial());
  (m.material.uniforms.uC.value as Color).set('#3dffc0').multiplyScalar(0.8);
  m.visible = false;
  m.renderOrder = 6;
  return m;
}

/** Rastro de luz que sai das lanternas. */
export class Trail {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly pos: BufferAttribute;
  private readonly data: BufferAttribute;
  private readonly points: { a: Vector3; b: Vector3; w: number }[] = [];
  constructor(color: Color, private readonly length = 30) {
    const g = new BufferGeometry(), idx: number[] = [];
    this.pos = new BufferAttribute(new Float32Array(length * 6), 3).setUsage(DynamicDrawUsage);
    this.data = new BufferAttribute(new Float32Array(length * 6), 3).setUsage(DynamicDrawUsage);
    for (let i = 0; i < length - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    g.setAttribute('position', this.pos); g.setAttribute('aT', this.data); g.setIndex(idx);
    this.mesh = new Mesh(g, new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { uC: { value: color } }, vertexShader: 'attribute vec3 aT; varying vec3 vT; void main(){ vT=aT; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: 'uniform vec3 uC; varying vec3 vT; void main(){ float e=1.-abs(vT.x*2.-1.); float rails=smoothstep(0.,1.,e); gl_FragColor=vec4(uC*rails*pow(max(0.,1.-vT.y),2.4)*vT.z,1.); }' }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4;
  }
  push(a: Vector3, b: Vector3, power: number): void {
    const last = this.points[0];
    if (last && last.a.distanceToSquared(a) > 3600) this.points.length = 0;
    if (!last || last.a.distanceToSquared(a) > 1.4) { this.points.unshift({ a: a.clone(), b: b.clone(), w: power }); if (this.points.length > this.length) this.points.pop(); }
    const n = this.points.length;
    for (let i = 0; i < this.length; i++) {
      const p = this.points[Math.min(i, n - 1)], A = i === 0 ? a : p.a, B = i === 0 ? b : p.b, t = Math.min(1, i / Math.max(1, n - 1));
      this.pos.setXYZ(i * 2, A.x, A.y, A.z); this.pos.setXYZ(i * 2 + 1, B.x, B.y, B.z);
      this.data.setXYZ(i * 2, 0, t, p.w); this.data.setXYZ(i * 2 + 1, 1, t, p.w);
    }
    this.pos.needsUpdate = this.data.needsUpdate = true;
  }
}
export const quat = new Quaternion();
