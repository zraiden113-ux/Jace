import { AdditiveBlending, BoxGeometry, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, IcosahedronGeometry, InstancedMesh, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, ShaderMaterial, Shape, SphereGeometry, TorusGeometry, Vector2 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Track } from '../sim/track';
import { onTrack } from './world/kit';

const clean = (g: import('three').BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); return q; };
function bolt(): ExtrudeGeometry {
  const s = new Shape();
  [[0.12, 0.62], [-0.34, -0.08], [-0.04, -0.08], [-0.14, -0.62], [0.34, 0.12], [0.04, 0.12]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return new ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }).translate(0, 0, -0.08);
}

/** Caixas de item: um raio dentro de um casulo de vidro, com um anel no chão. */
export class Boxes {
  readonly group = new Group();
  private readonly shell: InstancedMesh;
  private readonly core: InstancedMesh;
  private readonly ring: InstancedMesh;
  private readonly bases: Object3D[];
  private readonly size: number[];
  private readonly dummy = new Object3D();
  private readonly time = { value: 0 };
  constructor(track: Track) {
    this.bases = track.boxes.map((b) => { const o = onTrack(track, b.s, new Object3D(), b.x, 0); o.updateMatrix(); return o; });
    this.size = this.bases.map(() => 0);
    const n = this.bases.length;
    const glass = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: { uTime: this.time },
      vertexShader: 'varying vec3 vN,vV,vP; void main(){ vP=position; vec4 v=modelViewMatrix*instanceMatrix*vec4(position,1.); vN=normalize(mat3(modelViewMatrix)*mat3(instanceMatrix)*normal); vV=normalize(-v.xyz); gl_Position=projectionMatrix*v; }',
      fragmentShader: 'varying vec3 vN,vV,vP; uniform float uTime; void main(){ float f=pow(1.-abs(dot(normalize(vN),vV)),1.8); float scan=smoothstep(.09,.0,abs(fract(vP.y*.5-uTime*.45)-.5)); vec3 c=mix(vec3(1.,.72,.06),vec3(.25,.95,1.),.5+.5*sin(vP.y*2.+uTime*1.7)); gl_FragColor=vec4(c*(f*1.7+scan*.5+.07),1.); }',
    });
    this.shell = new InstancedMesh(new IcosahedronGeometry(1.18, 1), glass, n);
    this.core = new InstancedMesh(bolt(), new MeshBasicMaterial({ color: new Color('#ffd21f').multiplyScalar(2.4) }), n);
    this.ring = new InstancedMesh(new TorusGeometry(1.25, 0.05, 6, 40).rotateX(Math.PI / 2), new MeshBasicMaterial({ color: new Color('#ffc21a').multiplyScalar(2.6) }), n);
    for (const m of [this.shell, this.core, this.ring]) { m.frustumCulled = false; this.group.add(m); }
    this.shell.renderOrder = 5;
  }
  update(ready: (i: number) => boolean, time: number, dt: number): void {
    this.time.value = time;
    const d = this.dummy;
    this.bases.forEach((b, i) => {
      // Volta crescendo com um pulinho, em vez de surgir pronta.
      this.size[i] = ready(i) ? Math.min(1, this.size[i] + dt * 2.6) : 0;
      const q = this.size[i], k = q * (1 + 0.4 * Math.sin(q * Math.PI)), y = 1.35 + Math.sin(time * 2.2 + i) * 0.14;
      const put = (m: InstancedMesh, h: number, s: number, ry: number, rx = 0) => { d.position.set(0, h, 0); d.rotation.set(rx, ry, 0); d.scale.setScalar(Math.max(1e-4, s)); d.updateMatrix(); m.setMatrixAt(i, d.matrix.premultiply(b.matrix)); };
      put(this.shell, y, k, time * 0.9 + i, 0.4); put(this.core, y, k * 1.05, -time * 2.4 + i); put(this.ring, 0.08, k, 0);
    });
    for (const m of [this.shell, this.core, this.ring]) m.instanceMatrix.needsUpdate = true;
  }
}

/** Míssil com aletas e ponta acesa. Aponta para -z. */
export function missileModel(): Group {
  const g = new Group(), prof = [[0, -1], [0.1, -0.86], [0.17, -0.6], [0.19, 0.5], [0.13, 0.72], [0.11, 0.74]].map(([r, y]) => new Vector2(r, y));
  const body = new Mesh(new LatheGeometry(prof, 20).rotateX(Math.PI / 2), new MeshPhysicalMaterial({ color: '#e9ecec', metalness: 0.3, roughness: 0.3, clearcoat: 1, side: DoubleSide }));
  const fins = new Mesh(mergeGeometries([0, 1, 2, 3].map((i) => clean(new BoxGeometry(0.03, 0.34, 0.4).translate(0, 0.32, 0.5).rotateZ((i * Math.PI) / 2 + 0.78)))), new MeshStandardMaterial({ color: '#d0121b', roughness: 0.4 }));
  const band = new Mesh(new CylinderGeometry(0.196, 0.196, 0.12, 20, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.3), new MeshBasicMaterial({ color: new Color('#ff3a12').multiplyScalar(3), side: DoubleSide }));
  g.add(body, fins, band);
  g.scale.setScalar(1.5);
  return g;
}
/** Mina: bola com pinos, anel de perigo no chão e luz piscando. */
export function mineModel(): { group: Group; tick(t: number): void } {
  const group = new Group(), pins: ReturnType<typeof clean>[] = [clean(new SphereGeometry(0.5, 24, 16))], dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0, 0.7, 0.7], [0, 0.7, -0.7]];
  for (const [x, y, z] of dirs) { const o = new Object3D(); o.position.set(x * 0.55, y * 0.55, z * 0.55); o.lookAt(x * 2, y * 2, z * 2); o.updateMatrix(); pins.push(clean(new CylinderGeometry(0.05, 0.1, 0.26, 10).rotateX(Math.PI / 2)).applyMatrix4(o.matrix)); }
  const shell = new Mesh(mergeGeometries(pins), new MeshPhysicalMaterial({ color: '#1b1e24', metalness: 0.85, roughness: 0.28, clearcoat: 0.6 }));
  shell.castShadow = true;
  const eye = new MeshBasicMaterial({ color: '#ff2a12' }), belt = new Mesh(new TorusGeometry(0.505, 0.045, 8, 40).rotateX(Math.PI / 2), eye);
  const warn = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: { uT: { value: 0 } }, vertexShader: 'varying vec2 vQ; void main(){ vQ=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 vQ; uniform float uT; void main(){ float r=length(vQ)/2.2, a=atan(vQ.y,vQ.x); float d=step(.5,fract(a*1.9098+uT*.5)); float k=smoothstep(.05,0.,abs(r-.9))*d+smoothstep(.02,0.,abs(r-.7))+pow(max(0.,1.-abs(r-fract(uT*.9))*7.),2.)*.5*(1.-r); gl_FragColor=vec4(vec3(1.6,.16,.06)*k,1.); }' });
  const ring = new Mesh(new PlaneGeometry(4.4, 4.4).rotateX(-Math.PI / 2), warn);
  ring.position.y = -0.72; ring.renderOrder = 2;
  group.add(shell, belt, ring);
  return { group, tick(t) { shell.rotation.y = belt.rotation.y = t * 1.3; group.children[0].position.y = belt.position.y = Math.sin(t * 2.5) * 0.08; eye.color.set('#ff2a12').multiplyScalar(0.6 + 4 * Math.max(0, Math.sin(t * 9)) ** 3); warn.uniforms.uT.value = t; } };
}
