import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Object3D, Quaternion, ShaderMaterial, Vector3, type Material, CanvasTexture, SRGBColorSpace } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { newFrame, type Track } from '../../sim/track';
import { rng } from '../../sim/math';
import { fbm, NOISE, noise } from './noise';

/** Prepara para juntar: sem índice nem UV, com a cor em cada vértice, opcionalmente em degradê de altura. */
export function tint(g: BufferGeometry, color: string, top = color, glow = 0): BufferGeometry {
  const q = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k);
  const p = q.attributes.position, n = p.count, c = new Float32Array(n * 3), a = new Color(color), b = new Color(top), m = new Color();
  q.computeBoundingBox();
  const lo = q.boundingBox!.min.y, h = Math.max(1e-5, q.boundingBox!.max.y - lo);
  for (let i = 0; i < n; i++) m.copy(a).lerp(b, (p.getY(i) - lo) / h).multiplyScalar(1 + glow).toArray(c, i * 3);
  q.setAttribute('color', new BufferAttribute(c, 3));
  return q;
}
export const join = (...list: BufferGeometry[]) => mergeGeometries(list)!;

/** Pedra: esfera amassada por ruído. */
export function rock(r: number, detail: number, seed: number, rough = 0.45, flat = true): BufferGeometry {
  const g = new IcosahedronGeometry(r, detail), p = g.attributes.position, v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const d = v.clone().normalize(), k = noise(d.x * 1.7 + seed, d.y * 1.7 + d.z * 2.3 + seed) * 0.65 + noise(d.x * 4.3 - seed, d.z * 4.1 + d.y * 3.7) * 0.35;
    v.multiplyScalar(1 - rough + k * rough * 2);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  if (flat) { g.computeVertexNormals(); return g; }
  // Normais pela direção deixam a folhagem macia mesmo com poucos triângulos.
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
}

export const solid = (rough = 0.85, metal = 0) => new MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal, side: DoubleSide });

let leafMap: CanvasTexture | null = null;
/** Um tufo de folhas recortado, igual para todas as árvores. */
function leafTexture(): CanvasTexture {
  if (leafMap) return leafMap;
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = c.height = 256;
  for (let i = 0; i < 150; i++) {
    const q = noise(i * 3.1, 1.7), a = i * 2.39996, r = Math.sqrt(i / 150) * 104, k = 190 + Math.round(65 * noise(i * 1.3, 8.1));
    g.save(); g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); g.rotate(a + (q - 0.5) * 2.4);
    g.fillStyle = `rgb(${k},${k},${Math.round(k * 0.93)})`;
    g.beginPath(); g.moveTo(-15, 0); g.quadraticCurveTo(0, -10, 19, 0); g.quadraticCurveTo(0, 10, -15, 0); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-13, 0); g.lineTo(16, 0); g.stroke();
    g.restore();
  }
  leafMap = new CanvasTexture(c);
  leafMap.colorSpace = SRGBColorSpace;
  return leafMap;
}
export const foliage = () => new MeshStandardMaterial({ map: leafTexture().clone(), vertexColors: true, roughness: 0.82, side: DoubleSide, alphaTest: 0.42 });

/** Copa de folhas: cartões espalhados numa casca, com a luz de uma esfera, em volta de um miolo escuro. */
export function canopy(r: number, x: number, y: number, z: number, seed: number, dark: string, bright: string, n = 46, squash = 0.66): BufferGeometry {
  const rand = rng(seed * 131 + 7), pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], A = new Color(dark), B = new Color(bright), C = new Color();
  const d = new Vector3(), a = new Vector3(), b = new Vector3(), p = new Vector3(), q = new Vector3();
  for (let i = 0; i < n; i++) {
    const h = 1 - (2 * (i + 0.5)) / n, t = i * 2.39996 + rand(), w = Math.sqrt(1 - h * h), k = r * (0.72 + rand() * 0.34), size = r * (0.44 + rand() * 0.22);
    d.set(Math.cos(t) * w, h, Math.sin(t) * w);
    a.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).cross(d).normalize(); b.copy(d).cross(a);
    // Inclina o cartão, para a silhueta não ficar lisa.
    b.addScaledVector(d, (rand() - 0.5) * 1.3).normalize();
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      p.copy(d).multiplyScalar(k); p.y *= squash; p.addScaledVector(a, u * size).addScaledVector(b, v * size);
      q.copy(p).normalize().lerp(d, 0.5).normalize();
      pos.push(p.x + x, p.y + y, p.z + z); nor.push(q.x, q.y, q.z); uv.push(u * 0.5 + 0.5, v * 0.5 + 0.5);
      C.copy(A).lerp(B, Math.min(1, Math.max(0, (p.y / (r * squash)) * 0.5 + 0.42 + (rand() - 0.5) * 0.16))); col.push(C.r, C.g, C.b);
    }
  }
  const core = new IcosahedronGeometry(r * 0.66, 1).toNonIndexed(), cp = core.attributes.position;
  C.copy(A).multiplyScalar(0.55);
  for (let i = 0; i < cp.count; i++) { p.fromBufferAttribute(cp, i); q.copy(p).normalize(); pos.push(p.x + x, p.y * squash + y, p.z + z); nor.push(q.x, q.y, q.z); uv.push(0.5, 0.5); col.push(C.r, C.g, C.b); }
  const g = new BufferGeometry();
  for (const [name, list, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(list), size));
  return g;
}

/** Pedra lisa, com muitos triângulos. */
export function boulder(r: number, detail: number, seed: number, rough: number, dark: string, bright: string): BufferGeometry {
  const g = new IcosahedronGeometry(r, detail);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  const q = mergeVertices(g, r * 1e-3), p = q.attributes.position, v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const d = v.clone().normalize(), k = fbm(d.x * 1.5 + seed + d.y, d.z * 1.5 + d.y * 1.2 - seed, 4), dent = Math.max(0, noise(d.x * 3.1 - seed, d.y * 3.1 + d.z * 2.7) - 0.62) * 0.9;
    v.multiplyScalar(1 - rough + k * rough * 2.1 - dent * rough); p.setXYZ(i, v.x, v.y, v.z);
  }
  q.computeVertexNormals();
  return tint(q, dark, bright);
}
/** Superfície de pedra: manchas e relevo fino calculados no lugar. */
export function stone(scale = 1): MeshStandardMaterial {
  const m = solid(0.94);
  m.onBeforeCompile = (p) => {
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSt=position;');
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSt;\n${NOISE}\nfloat stoneH(vec3 q){ return nf(q.xy*1.1+q.z*.9)*.6+nf(q.zx*2.3-q.y*1.7)*.4; }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 q=vSt*${scale.toFixed(2)}; float h=stoneH(q); vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition); vec3 R1=cross(sy,normal),R2=cross(normal,sx); float det=dot(sx,R1); vec3 gr=sign(det)*(dFdx(h)*R1+dFdy(h)*R2); float fw=length(fwidth(q)); normal=normalize(abs(det)*normal-gr*${(1.1 / scale).toFixed(2)}*(1.-smoothstep(.2,1.5,fw))); diffuseColor.rgb*=.5+1.*h; }`);
  };
  m.customProgramCacheKey = () => 'rocha' + scale;
  return m;
}

const M = new Matrix4(), Q = new Quaternion(), P = new Vector3(), S = new Vector3();
export interface Spot { x: number; y: number; z: number; scale?: number | [number, number, number]; turn?: number; tilt?: number; color?: Color }

/** Muitas cópias da mesma peça, divididas em quadrados para a câmera descartar os que não vê. */
export function scatter(to: Group, g: BufferGeometry, m: Material, spots: Spot[], shadow = false, cell = 900): void {
  const cells = new Map<string, Spot[]>();
  for (const s of spots) {
    const k = Math.floor(s.x / cell) + ',' + Math.floor(s.z / cell);
    (cells.get(k) ?? cells.set(k, []).get(k)!).push(s);
  }
  const up = new Vector3(0, 1, 0), side = new Vector3(1, 0, 0), T = new Quaternion();
  for (const list of cells.values()) {
    const mesh = new InstancedMesh(g, m, list.length);
    list.forEach((s, i) => {
      Q.setFromAxisAngle(up, s.turn ?? 0);
      if (s.tilt) Q.multiply(T.setFromAxisAngle(side, s.tilt));
      const k = s.scale ?? 1;
      if (Array.isArray(k)) S.set(...k); else S.setScalar(k);
      mesh.setMatrixAt(i, M.compose(P.set(s.x, s.y, s.z), Q, S));
      if (s.color) mesh.setColorAt(i, s.color);
    });
    mesh.castShadow = mesh.receiveShadow = shadow;
    mesh.computeBoundingSphere();
    to.add(mesh);
  }
}

/** Pendura um objeto na pista: x para a direita, y para cima, -z para a frente. */
export function onTrack<T extends Object3D>(track: Track, s: number, obj: T, x = 0, y = 0): T {
  const f = track.frame(s, newFrame());
  M.makeBasis(new Vector3(f.rx, f.ry, f.rz), new Vector3(f.ux, f.uy, f.uz), new Vector3(-f.tx, -f.ty, -f.tz));
  obj.quaternion.setFromRotationMatrix(M);
  obj.position.set(f.px + f.rx * x + f.ux * y, f.py + f.ry * x + f.uy * y, f.pz + f.rz * x + f.uz * y);
  return obj;
}

/** Um perfil esticado ao longo da pista: túneis, cabos e trilhos. `profile` em [x, y] no plano da seção. */
export function sweep(track: Track, from: number, to: number, step: number, profile: (u: number, half: number, s: number) => [number, number], cols: number, closed = false): BufferGeometry {
  const n = Math.ceil((to - from) / step), pos: number[] = [], uv: number[] = [], idx: number[] = [], f = newFrame(), w = cols + 1;
  for (let r = 0; r <= n; r++) {
    const s = from + ((to - from) * r) / n;
    track.frame(s, f);
    for (let c = 0; c <= cols; c++) {
      const [x, y] = profile(c / cols, f.half, s);
      pos.push(f.px + f.rx * x + f.ux * y, f.py + f.ry * x + f.uy * y, f.pz + f.rz * x + f.uz * y);
      uv.push(c / cols, s);
      if (r < n && (c < cols || closed)) { const a = r * w + c, b = a + w; if (c < cols) idx.push(a, b, a + 1, b, b + 1, a + 1); }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Silhueta de uma peça em pé: o maior raio em cada fatia de altura. */
export class Outline {
  private readonly lo: number;
  private readonly size: number;
  private readonly r = new Float32Array(32);
  readonly widest: number;
  constructor(g: BufferGeometry) {
    g.computeBoundingBox();
    const p = g.attributes.position, idx = g.index, n = idx ? idx.count : p.count, b = g.boundingBox!;
    this.lo = b.min.y; this.size = Math.max(1e-3, b.max.y - b.min.y) / 32;
    for (let i = 0; i < n; i += 3) {
      let lo = Infinity, hi = -Infinity, far = 0;
      for (let k = 0; k < 3; k++) { const v = idx ? idx.getX(i + k) : i + k, y = p.getY(v); lo = Math.min(lo, y); hi = Math.max(hi, y); far = Math.max(far, Math.hypot(p.getX(v), p.getZ(v))); }
      for (let c = this.slot(lo); c <= this.slot(hi); c++) this.r[c] = Math.max(this.r[c], far);
    }
    this.widest = Math.max(...this.r);
  }
  private slot(y: number): number { return Math.max(0, Math.min(31, Math.floor((y - this.lo) / this.size))); }
  /** Maior raio entre duas alturas; negativo se a peça não chega lá. */
  within(a: number, b: number): number {
    if (b < this.lo || a > this.lo + this.size * 32) return -1e6;
    let out = 0;
    for (let c = this.slot(a); c <= this.slot(b); c++) out = Math.max(out, this.r[c]);
    return out;
  }
}

/** Onde a pista passa, para o terreno e o cenário não ficarem no caminho. */
export class Corridor {
  private readonly pts: Float32Array;
  readonly cx: number;
  readonly cz: number;
  constructor(readonly track: Track) {
    const n = Math.floor(track.count / 3);
    this.pts = new Float32Array(n * 3);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const o = i * 9;
      this.pts.set([track.p[o], track.p[o + 1], track.p[o + 2]], i * 3);
      x0 = Math.min(x0, track.p[o]); x1 = Math.max(x1, track.p[o]); z0 = Math.min(z0, track.p[o + 2]); z1 = Math.max(z1, track.p[o + 2]);
    }
    this.cx = (x0 + x1) / 2;
    this.cz = (z0 + z1) / 2;
  }
  /** Distância horizontal até o eixo da pista, altura dela ali e o metro do circuito. */
  near(x: number, z: number): { d: number; y: number; s: number } {
    let best = Infinity, at = 0;
    const p = this.pts;
    for (let i = 0; i < p.length; i += 3) {
      const a = p[i] - x, b = p[i + 2] - z, d = a * a + b * b;
      if (d < best) { best = d; at = i; }
    }
    return { d: Math.sqrt(best), y: p[at + 1], s: (at / 3) * 3 * this.track.step };
  }

  private cells: Map<number, number[]> | null = null;
  private static key(x: number, z: number): number { return Math.floor(x / CELL) * 4096 + Math.floor(z / CELL); }
  /** Amostras da pista perto de um ponto, em qualquer altura. */
  private around(x: number, z: number): number[] | undefined {
    if (!this.cells) {
      const { track } = this;
      this.cells = new Map();
      for (let i = 0; i < track.count; i++) {
        const R = track.half[i] + 3, px = track.p[i * 3], pz = track.p[i * 3 + 2], seen = new Set<number>();
        for (let a = Math.floor((px - R) / CELL); a <= Math.floor((px + R) / CELL); a++) for (let b = Math.floor((pz - R) / CELL); b <= Math.floor((pz + R) / CELL); b++) seen.add(a * 4096 + b);
        for (const k of seen) (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(i);
      }
    }
    return this.cells.get(Corridor.key(x, z));
  }

  /** O ponto está no espaço por onde os carros e a câmera passam? Vale para todas as passagens da pista ali. */
  inside(x: number, y: number, z: number, pad = 0, low = 0.2, high = 7): boolean {
    const near = this.around(x, z), { p, t, r, u, half, step } = this.track;
    if (!near) return false;
    for (const i of near) {
      const o = i * 3, dx = x - p[o], dy = y - p[o + 1], dz = z - p[o + 2];
      if (Math.abs(dx * t[o] + dy * t[o + 1] + dz * t[o + 2]) > step * 0.65) continue;
      const h = dx * u[o] + dy * u[o + 1] + dz * u[o + 2];
      if (h < low || h > high) continue;
      if (Math.abs(dx * r[o] + dy * r[o + 1] + dz * r[o + 2]) < half[i] + pad) return true;
    }
    return false;
  }

  /** Cabe aqui? Compara a silhueta da peça, fatia por fatia de altura, com a beirada da pista. */
  fits(list: Outline[], x: number, y: number, z: number, scale: number, margin = 1.2): boolean {
    const { p, r, half, count } = this.track;
    for (const e of list) {
      const reach = e.widest * scale + margin;
      for (let i = 0; i < count; i += 2) {
        const o = i * 3, dx = x - p[o], dz = z - p[o + 2], w = half[i] + 1;
        if (Math.abs(dx) > reach + w || Math.abs(dz) > reach + w) continue;
        const lat = Math.max(-w, Math.min(w, (dx * r[o] + dz * r[o + 2]) / Math.max(0.2, r[o] ** 2 + r[o + 2] ** 2)));
        const d = Math.hypot(dx - r[o] * lat, dz - r[o + 2] * lat), road = p[o + 1] + r[o + 1] * lat;
        if (d < e.within((road - 1.6 - y) / scale, (road + 9 - y) / scale) * scale + margin) return false;
      }
    }
    return true;
  }

  /** Procura um pedaço da peça dentro da pista, triângulo por triângulo. Devolve o primeiro ponto achado. */
  hit(g: BufferGeometry, m: Matrix4, pad = 0, low = 0.2, high = 7): Vector3 | null {
    const pos = g.attributes.position, idx = g.index, n = idx ? idx.count : pos.count, a = new Vector3(), b = new Vector3(), c = new Vector3();
    for (let i = 0; i < n; i += 3) {
      const [q, w, e] = idx ? [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)] : [i, i + 1, i + 2];
      a.fromBufferAttribute(pos, q).applyMatrix4(m); b.fromBufferAttribute(pos, w).applyMatrix4(m); c.fromBufferAttribute(pos, e).applyMatrix4(m);
      const cuts = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 1.2));
      for (let u = 0; u <= cuts; u++) for (let v = 0; v <= cuts - u; v++) {
        const k = u / cuts, l = v / cuts, x = a.x + (b.x - a.x) * k + (c.x - a.x) * l, y = a.y + (b.y - a.y) * k + (c.y - a.y) * l, z = a.z + (b.z - a.z) * k + (c.z - a.z) * l;
        if (this.inside(x, y, z, pad, low, high)) return new Vector3(x, y, z);
      }
    }
    return null;
  }
}
const CELL = 16;

export interface FluidLook { deep: Color; shallow: Color; sky: Color; fog: Color; fogDensity: number; sun: Vector3; sunColor: Color; lava: boolean; calm: number }
/** Água ou lava, num plano só. */
export function fluid(look: FluidLook, time: { value: number }): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uTime: time, uDeep: { value: look.deep }, uShallow: { value: look.shallow }, uSky: { value: look.sky }, uFog: { value: look.fog }, uFogD: { value: look.fogDensity },
      uSun: { value: look.sun.clone().normalize() }, uSunColor: { value: look.sunColor }, uCalm: { value: look.calm },
    },
    defines: look.lava ? { LAVA: 1 } : {},
    vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */ `varying vec3 vW; uniform float uTime,uFogD,uCalm; uniform vec3 uDeep,uShallow,uSky,uFog,uSun,uSunColor; ${NOISE}
      float wave(vec2 p){ return nv(p*.06+uTime*.11)*1.2+nv(p*.15-uTime*.17)*.55+nv(p*.42+vec2(uTime*.3,-uTime*.2))*.22; }
      void main(){ vec3 v=cameraPosition-vW; float dist=length(v); v/=dist; vec3 c;
      #ifdef LAVA
        vec2 p=vW.xz*.021; vec2 w=vec2(nf(p*1.3+uTime*.021),nf(p*1.3+9.-uTime*.017)); float n=nf(p*2.1+w*2.4); float crust=smoothstep(.34,.56,n); float vein=pow(1.-abs(nv(p*5.+w*5.)*2.-1.),9.);
        c=mix(mix(vec3(3.2,1.25,.16),vec3(1.5,.16,.02),smoothstep(.12,.42,n)),vec3(.05,.02,.016)+vec3(1.5,.2,.02)*vein*.8,crust); c*=.9+.2*sin(uTime*.9+n*14.);
      #else
        float e=.6+dist*.004; vec2 p=vW.xz; float h=wave(p); vec2 g=vec2(wave(p+vec2(e,0.))-h,wave(p+vec2(0.,e))-h)/e; float flat_=1./(1.+dist*.0022);
        vec3 n=normalize(vec3(-g.x*1.5*flat_*uCalm,1.,-g.y*1.5*flat_*uCalm)); float fr=.03+.97*pow(clamp(1.-dot(n,v),0.,1.),5.); vec3 r=reflect(-v,n);
        vec3 body=mix(uDeep,uShallow,smoothstep(.2,1.5,h)*.5+.25*nf(p*.006)); vec3 sky=mix(uFog,uSky,smoothstep(0.,.5,r.y)); c=mix(body,sky,clamp(fr,0.,.85));
        float sp=max(dot(r,uSun),0.); c+=uSunColor*(pow(sp,380.)*5.+pow(sp,40.)*.28); float foam=smoothstep(1.28,1.55,h+.25*nv(p*1.7)); c=mix(c,vec3(.95),foam*.35*flat_);
      #endif
        float f=1.-exp(-pow(dist*uFogD,2.)); gl_FragColor=vec4(mix(c,uFog,f),1.); }`,
  });
}
