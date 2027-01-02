import {
  AdditiveBlending, BoxGeometry, BufferAttribute, CanvasTexture, CapsuleGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  MeshStandardMaterial, PlaneGeometry, ShaderMaterial, Quaternion, SphereGeometry, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector2, Vector3, type BufferGeometry, type Object3D,
} from 'three';
import { rng } from '../../sim/math';
import { newFrame, type Track } from '../../sim/track';
import type { Circuit } from '../../sim/tracks';
import { boulder, canopy, Corridor, fluid, foliage, join, onTrack, Outline, rock, scatter, solid, stone, sweep, tint, type Spot } from './kit';
import { fbm, NOISE, noise, ridge } from './noise';
import { buildTerrain, SIZE, type Ground } from './terrain';
import type { Theme } from './themes';

export interface Scene {
  group: Group;
  tick: ((t: number, dt: number) => void)[];
  /** Cenário que o enquadramento do menu usa. */
  ground: ((x: number, z: number) => number) | null;
}
interface Ctx extends Scene { track: Track; path: Corridor; theme: Theme; time: { value: number }; rand: () => number; rich: number; id: string }

const color = (v: string, k = 1) => new Color(v).multiplyScalar(k);
const basic = (v: string, k = 1) => new MeshBasicMaterial({ color: color(v, k), side: DoubleSide });
const tubeOf = (pts: number[][], r: number, seg = 24, sides = 7) => new TubeGeometry(new CatmullRomCurve3(pts.map(([x, y, z]) => new Vector3(x, y, z))), seg, r, sides);

/** Faz o terreno e passa a medir o chão pela malha pronta, para nada flutuar nem afundar. */
function land(c: Ctx, ground: Ground, cells: number): void {
  const t = buildTerrain(ground, c.path, cells);
  c.ground = t.height;
  c.group.add(t.group);
}

/** Sorteia lugares no chão com a inclinação aceita, onde as peças de `shapes` cabem inteiras fora da pista. */
function spots(c: Ctx, shapes: BufferGeometry[], count: number, keep: number, reach: number, height: (x: number, z: number) => number, ok: (y: number, d: number, x: number, z: number) => boolean, scale: [number, number], sink = 0.3): Spot[] {
  const out: Spot[] = [], { rand, path, track } = c, half = track.spec.half, outlines = shapes.map((g) => new Outline(g));
  for (let tries = 0; out.length < count * c.rich && tries < count * 14; tries++) {
    // Metade junto da pista, onde dá para ver de perto.
    let x: number, z: number;
    if (rand() < 0.62) {
      const i = Math.floor(rand() * track.count) * 3, side = rand() < 0.5 ? -1 : 1, d = half + keep + rand() ** 1.7 * 190;
      x = track.p[i] + track.r[i] * d * side; z = track.p[i + 2] + track.r[i + 2] * d * side;
    } else { x = path.cx + (rand() - 0.5) * reach; z = path.cz + (rand() - 0.5) * reach; }
    const n = path.near(x, z);
    if (n.d < half + keep) continue;
    const y = height(x, z);
    if (!ok(y, n.d, x, z)) continue;
    const slope = Math.abs(height(x + 4, z) - y) + Math.abs(height(x, z + 4) - y);
    if (slope > 6) continue;
    const k = scale[0] + rand() ** 1.5 * (scale[1] - scale[0]);
    const turn = rand() * 7;
    if (path.fits(outlines, x, y - sink * k, z, k)) out.push({ x, y: y - sink * k, z, scale: k, turn });
  }
  return out;
}

/** Alguma peça do objeto entra no espaço de corrida? */
function blocks(path: Corridor, root: Object3D, pad = 0.4): boolean {
  let bad = false;
  root.updateMatrixWorld(true);
  root.traverse((o) => { const m = o as Mesh; if (!bad && m.isMesh && path.hit(m.geometry, m.matrixWorld, pad)) bad = true; });
  return bad;
}

interface Support {
  /** Onde descem as colunas, de -1 (beirada esquerda) a 1 (direita). */
  legs: number[];
  /** Coluna em pé, com o meio em y = 0. */
  column: (h: number) => BufferGeometry;
  cap: [string, string];
  /** Altura e comprimento da travessa. */
  beam: [number, number];
}
/**
 * O que segura a pista: uma travessa encostada por baixo, de beirada a beirada e com a mesma inclinação dela, e as
 * colunas que descem dali até o chão. Onde uma coluna cairia em cima de outro trecho da pista, procura um lugar ao lado.
 */
function pillars(c: Ctx, height: (x: number, z: number) => number, every: number, look: Support, material = solid(0.8, 0.1)): void {
  const { track, path } = c, list: BufferGeometry[] = [], f = newFrame(), B = new Matrix4(), I = new Matrix4();
  const build = (s: number): BufferGeometry[] | null => {
    track.frame(s, f);
    if (f.uy < 0.72) return null;
    const [thick, deep] = look.beam, top = -1.2, parts = [tint(new BoxGeometry((f.half + 0.75) * 2, thick, deep).translate(0, top - thick / 2, 0), ...look.cap)];
    B.makeBasis(new Vector3(f.rx, f.ry, f.rz), new Vector3(f.ux, f.uy, f.uz), new Vector3(-f.tx, -f.ty, -f.tz)).setPosition(f.px, f.py, f.pz);
    parts[0].applyMatrix4(B);
    const turn = Math.atan2(f.tx, f.tz);
    for (const q of look.legs) {
      const p = new Vector3(q * (f.half - 0.6), top - thick * 0.6, 0).applyMatrix4(B), h = p.y - height(p.x, p.z) + 3;
      if (h < 4 || h > 130) continue;
      parts.push(look.column(h).rotateY(turn).translate(p.x, p.y - h / 2, p.z));
    }
    return parts.length > 1 && !parts.some((g) => path.hit(g, I, 0.8, -1)) ? parts : null;
  };
  for (let s = 20; s < track.length - 20; s += every)
    for (const d of [0, 8, -8, 16, -16, 24, -24]) { const parts = build(s + d); if (parts) { list.push(...parts); break; } }
  if (!list.length) return;
  const m = new Mesh(join(...list), material);
  m.castShadow = m.receiveShadow = true;
  c.group.add(m);
}

function textTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const bigFont = (px: number) => `italic 900 ${px}px "Archivo Variable","Arial Black",sans-serif`;

/** Pórtico da largada, igual em todos os circuitos. */
function gantry(c: Ctx, name: string): void {
  const half = c.track.halfAt(0) + 2.2, h = 11, root = new Group(), { road } = c.theme;
  const metal = new MeshStandardMaterial({ color: '#23272d', metalness: 0.8, roughness: 0.35 }), parts: BufferGeometry[] = [];
  const bar = (x: number, y: number, z: number, w: number, hh: number, d: number, rz = 0) => parts.push(new BoxGeometry(w, hh, d).rotateZ(rz).translate(x, y, z).toNonIndexed());
  for (const q of [-1, 1]) {
    for (const z of [-1, 1]) bar(q * half, h / 2 - 1, z, 0.5, h + 2, 0.5);
    for (let i = 0; i < 6; i++) bar(q * half, 0.5 + i * 1.9, 0, 0.24, 0.24, 2.6);
  }
  for (const y of [h - 0.2, h + 3.3]) for (const z of [-1, 1]) bar(0, y, z, half * 2 + 0.6, 0.34, 0.34);
  for (let i = 0; i <= 14; i++) bar((i / 14 - 0.5) * half * 2, h + 1.55, 1, 0.16, 3.6, 0.16, i % 2 ? 0.34 : -0.34);
  const frame = new Mesh(join(...parts), metal);
  frame.castShadow = true;
  const screen = textTexture(2048, 256, (g) => {
    g.fillStyle = '#06080b'; g.fillRect(0, 0, 2048, 256);
    for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#ffd21f' : '#0b0d10'; g.save(); g.transform(1, 0, -0.5, 1, 0, 0); g.fillRect(i * 22 - 30, 0, 22, 256); g.fillRect(1870 + i * 22, 0, 22, 256); g.restore(); }
    g.fillStyle = '#ffd21f'; g.font = bigFont(190); g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText('JACE', 400, 140);
    g.fillStyle = '#f4f6f0'; g.font = bigFont(name.length > 11 ? 92 : 110); g.fillText(name.toUpperCase(), 1010, 142, 760);
  });
  const panel = new Mesh(new PlaneGeometry(half * 1.96, 2.9), new MeshBasicMaterial({ map: screen, color: color('#ffffff', 1.25) }));
  panel.position.set(0, h + 1.55, 1.28);
  const back = panel.clone(); back.rotation.y = Math.PI; back.position.z = -1.28;
  const strip = new Mesh(new BoxGeometry(half * 2, 0.1, 0.16), basic(road.accent, 3)); strip.position.set(0, h - 0.45, 1.05);
  root.add(frame, panel, back, strip);
  c.group.add(onTrack(c.track, 1.5, root));
}

/** Anéis ou arcos que a pista atravessa. */
function gates(c: Ctx, at: number[], make: (half: number, i: number) => Group): void {
  at.forEach((u, i) => {
    const s = u * c.track.length, g = make(c.track.halfAt(s), i);
    // Se uma perna cair em outro trecho da pista, o portal anda um pouco; sem lugar, fica de fora.
    for (const d of [0, 14, -14, 28, -28, 44, -44, 60, -60]) if (!blocks(c.path, onTrack(c.track, s + d, g))) { c.group.add(g); return; }
  });
}

const SCENES: Record<string, (c: Ctx) => void> = {
  orbita(c) {
    const { group, track, rand, time } = c;
    // A Terra, com nuvens e a borda azul da atmosfera
    const earth = new Mesh(new SphereGeometry(5200, 96, 64), new ShaderMaterial({
      uniforms: { uTime: time, uSun: { value: new Vector3(...c.theme.sky.sun).normalize() } },
      vertexShader: 'varying vec3 vN; varying vec3 vP; varying vec3 vW; void main(){ vN=normalize(mat3(modelMatrix)*normal); vP=normalize(position); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `varying vec3 vN,vP,vW; uniform float uTime; uniform vec3 uSun; ${NOISE}
        void main(){ vec2 q=vec2(atan(vP.z,vP.x)*3.,vP.y*5.)*1.6; float n=nf(q)+.5*nf(q*3.1+4.)-.25; float land=smoothstep(.52,.56,n); vec3 c=mix(vec3(.01,.06,.2),vec3(.02,.17,.3),smoothstep(.4,.54,n)); vec3 g=mix(vec3(.05,.2,.05),vec3(.38,.3,.15),nf(q*2.+9.)); c=mix(c,g,land);
          float cl=nf(q*1.3+vec2(uTime*.004,0.)+nf(q*2.6)*1.4); float cm=smoothstep(.46,.72,cl); c=mix(c,vec3(.95),cm*.9); float d=max(dot(vN,uSun),0.); vec3 v=normalize(cameraPosition-vW); float rim=pow(1.-max(dot(v,vN),0.),3.); float city=land*(1.-cm)*step(.72,nv(q*60.))*smoothstep(.12,-.05,dot(vN,uSun)); c=c*(d*1.35+.015)+vec3(1.,.7,.3)*city*.7+vec3(.2,.5,1.)*rim*(d*1.3+.06); gl_FragColor=vec4(c,1.); }`,
    }));
    earth.position.set(c.path.cx - 1200, -6300, c.path.cz + 1500);
    earth.rotation.z = 0.4;
    c.tick.push((t) => { earth.rotation.y = t * 0.0022; });
    const halo = new Mesh(new SphereGeometry(5420, 96, 64), new ShaderMaterial({
      transparent: true, blending: AdditiveBlending, depthWrite: false, side: 1, uniforms: { uSun: { value: new Vector3(...c.theme.sky.sun).normalize() } },
      vertexShader: 'varying vec3 vN,vW; void main(){ vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: 'varying vec3 vN,vW; uniform vec3 uSun; void main(){ float f=pow(max(0.,dot(normalize(vW-cameraPosition),vN)),2.2)*2.6; gl_FragColor=vec4(vec3(.16,.42,1.)*f*(.25+max(0.,dot(vN,uSun))),1.); }',
    }));
    halo.position.copy(earth.position);
    group.add(earth, halo);
    // Estação: módulos, treliças e painéis solares em volta da pista
    const white = '#d8dde4', dark = '#454c58', hull = new MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.38 });
    const module = (len: number, r: number) => {
      const list = [tint(new CylinderGeometry(r, r, len, 28).rotateX(Math.PI / 2), white), tint(new CylinderGeometry(r * 0.72, r, r * 0.7, 28).rotateX(Math.PI / 2).translate(0, 0, len / 2 + r * 0.35), dark), tint(new CylinderGeometry(r, r * 0.72, r * 0.7, 28).rotateX(Math.PI / 2).translate(0, 0, -len / 2 - r * 0.35), dark)];
      for (let i = -2; i <= 2; i++) list.push(tint(new TorusGeometry(r * 1.02, r * 0.05, 8, 32).translate(0, 0, (i * len) / 5), '#8a929e'));
      for (let i = 0; i < 9; i++) list.push(tint(new BoxGeometry(r * 0.5, r * 0.12, len * 0.16).translate(0, r, 0).rotateZ((i / 9) * 6.28).translate(0, 0, ((i % 4) - 1.5) * len * 0.22), i % 3 ? '#aab1bb' : '#c27a2c'));
      return join(...list);
    };
    const around = (n: number, near: number, far: number, size: [number, number]): Spot[] => Array.from({ length: Math.round(n) }, () => {
      const i = Math.floor(rand() * track.count) * 3, a = rand() * 6.28, d = near + rand() * (far - near), k = size[0] + rand() ** 2 * (size[1] - size[0]);
      const ox = Math.cos(a) * d, oy = Math.sin(a) * d * 0.8;
      return { x: track.p[i] + track.r[i] * ox, y: track.p[i + 1] + oy, z: track.p[i + 2] + track.r[i + 2] * ox, scale: k, turn: rand() * 7, tilt: rand() * 2 - 1 };
    }).filter((s) => { const q = c.path.near(s.x, s.z); return q.d > 40 + s.scale * 3 || Math.abs(s.y - q.y) > 46 + s.scale * 3; });
    scatter(group, module(26, 6), hull, around(34, 60, 320, [0.8, 2.2]), true);
    const cell = new MeshPhysicalMaterial({ color: '#0d1c52', metalness: 0.6, roughness: 0.22, clearcoat: 1, side: DoubleSide });
    cell.onBeforeCompile = (p) => {
      p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;');
      p.fragmentShader = p.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <color_fragment>', '#include <color_fragment>\n{ vec2 f=abs(fract(vP.xz*.5)-.5); float l=smoothstep(.45,.48,max(f.x,f.y)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.62,.72),l*.7); }');
    };
    const wing = new BoxGeometry(46, 0.3, 14), spine = tint(new CylinderGeometry(0.6, 0.6, 104, 10).rotateZ(Math.PI / 2), '#9aa2ad');
    const arrays = around(26, 90, 420, [0.8, 1.9]);
    scatter(group, join(wing.clone().translate(28, 0, 0), wing.clone().translate(-28, 0, 0)), cell, arrays, true);
    scatter(group, spine, hull, arrays);
    scatter(group, boulder(6, 9, 4, 0.5, '#57525c', '#7d7680'), stone(0.9), around(95, 110, 1200, [0.3, 7]), false);
    scatter(group, boulder(6, 9, 9, 0.6, '#4d4a50', '#8a8078'), stone(0.9), around(70, 140, 1400, [0.3, 9]), false);
    gates(c, [0.06, 0.13, 0.2, 0.29, 0.37, 0.43, 0.47, 0.51, 0.55, 0.62, 0.7, 0.78, 0.86, 0.94], (half, i) => {
      const g = new Group(), r = half + 9;
      const ring = new Mesh(join(tint(new TorusGeometry(r, 1.1, 10, 72), '#c3cad4'), ...Array.from({ length: 12 }, (_, k) => tint(new BoxGeometry(3.4, 2.6, 4.6).translate(r, 0, 0).rotateZ((k / 12) * 6.28), k % 2 ? '#6d7684' : '#e2e6ec'))), hull);
      const light = new Mesh(new TorusGeometry(r - 1.25, 0.16, 6, 96), basic(i % 2 ? '#4f8dff' : '#ffb02e', 3.2));
      ring.castShadow = true;
      g.add(ring, light);
      g.position.y = 2;
      const holder = new Group(); holder.add(g);
      c.tick.push((t) => { g.rotation.z = t * 0.08 * (i % 2 ? 1 : -1); });
      return holder;
    });
  },

  neon(c) {
    const { group, track, rand, path, time } = c;
    const flat = () => 0;
    const ground = new Mesh(new PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2).translate(path.cx, 0, path.cz), new ShaderMaterial({
      uniforms: { uTime: time, uFog: { value: color(c.theme.fog) }, uFogD: { value: c.theme.fogDensity } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `varying vec3 vW; uniform float uTime,uFogD; uniform vec3 uFog; ${NOISE}
        float road(float a){ return smoothstep(11.,9.5,abs(mod(a+45.,90.)-45.)); }
        float cars(float a,float b,float dir){ float lane=mod(a+45.,90.)-45.; float l=smoothstep(.7,.3,abs(abs(lane)-4.)); float z=b*.06+uTime*(.9+.4*nh(vec2(floor((a+45.)/90.),2.)))*sign(lane)*dir; float id=floor(z); return l*step(.45,nh(vec2(id,floor((a+45.)/90.))))*smoothstep(.0,.06,fract(z))*smoothstep(.3,.12,fract(z)); }
        void main(){ float rx=road(vW.x), rz=road(vW.z); float r=max(rx,rz); vec3 c=mix(vec3(.02,.018,.03),vec3(.035,.035,.05),r); c+=vec3(.9,.5,.25)*.09*r*(.5+nf(vW.xz*.05));
          float a=cars(vW.x,vW.z,1.)*rx, b=cars(vW.z,vW.x,-1.)*rz; c+=(mod(vW.x+45.,90.)>45.?vec3(2.6,2.3,1.8):vec3(2.4,.12,.1))*a; c+=(mod(vW.z+45.,90.)>45.?vec3(2.4,.12,.1):vec3(2.6,2.3,1.8))*b;
          c+=vec3(.5,.1,.5)*.05*nf(vW.xz*.012); float d=length(cameraPosition-vW); gl_FragColor=vec4(mix(c,uFog,1.-exp(-pow(d*uFogD,2.))),1.); }`,
    }));
    group.add(ground);
    // Prédios nos quarteirões, com janelas acesas sorteadas no shader
    const tower = new MeshStandardMaterial({ color: '#2b3350', roughness: 0.3, metalness: 0.4 });
    tower.onBeforeCompile = (p) => {
      p.uniforms.uTime = time;
      p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vB; varying vec3 vSz; varying float vSeed; varying vec3 vBn;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 sz=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vSz=sz; vB=(position+vec3(0.,.5,0.))*sz; vBn=normal; vSeed=fract(instanceMatrix[3].x*.137+instanceMatrix[3].z*.071);`);
      p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vB,vSz,vBn; varying float vSeed; uniform float uTime; ${NOISE}`)
        .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
          if(abs(vBn.y)<.5){ vec2 q=vec2(abs(vBn.x)>.5?vB.z:vB.x,vB.y); float kind=floor(vSeed*4.); vec2 sc=kind<1.?vec2(3.2,3.6):kind<2.?vec2(1.7,3.4):kind<3.?vec2(7.,3.2):vec2(2.4,5.); vec2 id=floor(q/sc), f=fract(q/sc); float fw=max(fwidth(q.x/sc.x),fwidth(q.y/sc.y)); float w=step(.14,f.x)*step(f.x,.86)*step(.2,f.y)*step(f.y,.8); float r=nh(id+vSeed*91.); float band=step(.35,nh(vec2(id.y,vSeed*31.))); float on=step(.56,r)*band;
            vec3 tone=vSeed<.35?vec3(1.,.72,.4):vSeed<.65?vec3(.55,.8,1.):vSeed<.85?vec3(1.,.9,.75):vec3(1.,.35,.7); float flick=.75+.25*step(.02,nh(id+floor(uTime*.7)*.013)); float lod=smoothstep(.35,1.2,fw); totalEmissiveRadiance+=tone*mix(w*on*(.35+.9*nh(id*2.3)*nh(id*2.3))*flick,.1,lod)*.62; diffuseColor.rgb*=1.-.3*w*(1.-lod);
            float ed=min(q.x+(abs(vBn.x)>.5?vSz.z:vSz.x)*.5,(abs(vBn.x)>.5?vSz.z:vSz.x)*.5-q.x); if(fract(vSeed*7.)>.62){ vec3 nc=fract(vSeed*13.)>.5?vec3(1.,.12,.5):vec3(.1,.8,1.); totalEmissiveRadiance+=nc*1.9*smoothstep(.6,.35,ed)*step(.1,fract(q.y*.02-uTime*.12)); } float crown=smoothstep(vSz.y-2.2,vSz.y-1.8,vB.y); totalEmissiveRadiance+=(fract(vSeed*5.)>.5?vec3(.15,.75,1.):vec3(1.,.2,.55))*crown*1.3; }`);
    };
    const blocks: Spot[] = [], tops: Spot[] = [], beacons: Spot[] = [];
    for (let gx = -22; gx <= 22; gx++) for (let gz = -22; gz <= 22; gz++) {
      const cx = Math.round(path.cx / 90) * 90 + gx * 90 + 45, cz = Math.round(path.cz / 90) * 90 + gz * 90 + 45, cells = rand() < 0.35 ? 1 : 2;
      for (let a = 0; a < cells; a++) for (let b = 0; b < cells; b++) {
        const size = cells === 1 ? 62 : 30, x = cx + (cells === 1 ? 0 : (a - 0.5) * 34), z = cz + (cells === 1 ? 0 : (b - 0.5) * 34);
        const w = size * (0.75 + rand() * 0.25), d = size * (0.75 + rand() * 0.25), n = path.near(x, z), reach = Math.hypot(w, d) / 2 + track.spec.half + 5;
        let h = 34 + rand() ** 2.2 * 210 * Math.exp(-(((gx * gx + gz * gz) / 330) ** 1)) + rand() * 30;
        if (n.d < reach) { h = n.y - 11 - rand() * 4; if (h < 5) continue; }
        else if (n.d < reach + 60) h += 30;
        blocks.push({ x, y: h / 2, z, scale: [w, h, d] });
        if (n.d >= reach && rand() < 0.6) { const q = 0.5 + rand() * 0.25, hh = 6 + rand() * 26; blocks.push({ x, y: h + hh / 2, z, scale: [w * q, hh, d * q] }); if (rand() < 0.5) { tops.push({ x, y: h + hh, z, scale: 0.6 + rand() }); beacons.push({ x, y: h + hh + 24 * 0.9, z }); } }
      }
    }
    scatter(group, new BoxGeometry(1, 1, 1), tower, blocks, false, 700);
    scatter(group, join(tint(new CylinderGeometry(0.12, 0.5, 24, 6).translate(0, 12, 0), '#2a2d3a'), tint(new BoxGeometry(3, 0.3, 0.3).translate(0, 14, 0), '#2a2d3a')), solid(0.5, 0.6), tops);
    const red = basic('#ff2018', 4);
    scatter(group, new SphereGeometry(0.8, 8, 6), red, beacons);
    c.tick.push((t) => red.color.set('#ff2018').multiplyScalar(0.5 + 4 * Math.max(0, Math.sin(t * 2.4)) ** 6));
    // Painéis gigantes de LED
    const signs = [['PASTEL', 'QUÂNTICO', '#ffd21f', '#d3122a'], ['GUARANÁ', 'ÍON', '#25e08a', '#06251a'], ['TAPIOCA', 'SÔNICA', '#8f7bff', '#0d0a24'], ['CALDO', 'DE CANA 98', '#b6ff3a', '#123008'], ['TONHO', 'OFICINA 24H', '#ff7a1c', '#1a0d05'], ['AÇAÍ', '5 LITROS', '#ff4fd0', '#2a0836']];
    gates(c, [0.05, 0.13, 0.2, 0.28, 0.35, 0.43, 0.5, 0.58, 0.66, 0.74, 0.82, 0.9], (half, i) => {
      const g = new Group(), [a, b, fg, bg] = signs[i % signs.length], side = i % 2 ? 1 : -1;
      const map = textTexture(512, 768, (q) => {
        const grd = q.createLinearGradient(0, 0, 0, 768); grd.addColorStop(0, bg); grd.addColorStop(1, '#000'); q.fillStyle = grd; q.fillRect(0, 0, 512, 768);
        q.strokeStyle = fg; q.lineWidth = 10; q.strokeRect(18, 18, 476, 732); q.fillStyle = fg; q.beginPath(); q.arc(256, 250, 130, 0, 7); q.fill(); q.fillStyle = bg; q.beginPath(); q.arc(300, 220, 104, 0, 7); q.fill();
        q.fillStyle = fg; q.textAlign = 'center'; q.font = bigFont(104); q.fillText(a, 256, 520, 440); q.fillStyle = '#fff'; q.font = bigFont(50); q.fillText(b, 256, 600, 420); q.fillStyle = fg; for (let k = 0; k < 9; k++) q.fillRect(52 + k * 47, 660, 30, 30);
      });
      const m = new MeshBasicMaterial({ map, color: color('#ffffff', 1.5), side: DoubleSide }), p = new Mesh(new PlaneGeometry(13, 19.5), m);
      p.position.set(side * (half + 11), 12, 0); p.rotation.y = -side * 0.55;
      const back = new Mesh(new BoxGeometry(13.8, 20.3, 0.7), new MeshStandardMaterial({ color: '#15171f', metalness: 0.7, roughness: 0.4 })); back.position.copy(p.position).add(new Vector3(0, 0, -0.45)); back.rotation.y = p.rotation.y;
      const pole = new Mesh(new CylinderGeometry(0.5, 0.7, 30, 10), back.material); pole.position.set(side * (half + 11), -13, -0.5);
      g.add(p, back, pole);
      c.tick.push((t) => { m.color.setScalar(1.25 + 0.3 * Math.sin(t * 3 + i * 2) + (Math.sin(t * 17 + i * 31) > 0.985 ? -0.9 : 0)); });
      return g;
    });
    // Trânsito voador
    const traffic = new Mesh(join(...Array.from({ length: 220 }, (_, i) => { const g = tint(new BoxGeometry(1.6, 0.6, 4.5), '#ffffff'); g.setAttribute('aPath', new BufferAttribute(new Float32Array(g.attributes.position.count * 4).map((_, k) => [i % 2, (((i * 37) % 40) - 20) * 90, 70 + ((i * 13) % 5) * 26, (i * 0.6180339) % 1][k % 4]), 4)); return g; })), new ShaderMaterial({
      uniforms: { uTime: time, uC: { value: new Vector2(path.cx, path.cz) } },
      vertexShader: 'attribute vec4 aPath; uniform float uTime; uniform vec2 uC; varying float vF; varying float vL; void main(){ float dir=mod(aPath.y/90.,2.)>.5?1.:-1.; float z=(fract(aPath.w+dir*uTime*.016)-.5)*3600.; vec3 p=position; p.z*=dir; vF=position.z; vec3 w=aPath.x>.5?vec3(uC.x+aPath.y+p.x,aPath.z+p.y,uC.y+z+p.z):vec3(uC.x+z+p.z,aPath.z+p.y,uC.y+aPath.y+p.x); vec4 v=viewMatrix*vec4(w,1.); vL=-v.z; gl_Position=projectionMatrix*v; }',
      fragmentShader: 'varying float vF,vL; void main(){ vec3 c=vF>2.1?vec3(3.,2.8,2.3):vF<-2.1?vec3(3.,.15,.1):vec3(.03); gl_FragColor=vec4(mix(c,vec3(.11,.06,.19),1.-exp(-pow(vL*.0006,2.))),1.); }',
    }));
    traffic.frustumCulled = false;
    group.add(traffic);
    pillars(c, flat, 62, { legs: [0], beam: [1.7, 3.6], cap: ['#343745', '#3a3d4c'], column: (h) => tint(new BoxGeometry(3.4, h, 3), '#2b2d38', '#3a3d4c') });
  },

  baia(c) {
    const { group, path, time, theme } = c;
    const sea = new Mesh(new PlaneGeometry(16000, 16000).rotateX(-Math.PI / 2).translate(path.cx, 0, path.cz), fluid({ deep: color('#04506e'), shallow: color('#16a3a8'), sky: color(theme.sky.mid), fog: color(theme.fog), fogDensity: theme.fogDensity, sun: new Vector3(...theme.sky.sun), sunColor: color(theme.sky.sunColor), lava: false, calm: 1 }, time));
    group.add(sea);
    const ground: Ground = {
      raw: (x, z) => { const d = Math.hypot(x - path.cx, z - path.cz), n = fbm(x / 420 + 7, z / 420 + 3, 5); return (n - 0.535) * 210 + Math.max(0, d - 1500) * 0.06 * (ridge(x / 900, z / 900, 4) - 0.25) * 2 - 6; },
      clear: 16, from: c.track.spec.half + 14, to: 150, low: '#e6d3a0', mid: '#4d8a3c', high: '#3a6b35', cliff: '#9a8a72', steps: [6, 60], strata: 0.15, sparkle: 0, rough: 0.95,
    };
    land(c, ground, c.rich > 0.7 ? 240 : 150);
    const frond = (a: number): BufferGeometry => {
      const g = new PlaneGeometry(1.5, 7, 2, 7).rotateX(-Math.PI / 2).translate(0, 0, 3.5), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const z = p.getZ(i), x = p.getX(i); p.setX(i, x * Math.sin(Math.min(1, z / 7 + 0.1) * 2.9) * (i % 2 ? 1 : 0.72)); p.setY(i, 1.3 * Math.sin(z * 0.42) - z * z * 0.07 - Math.abs(x) * 0.5); }
      g.computeVertexNormals();
      return tint(g.rotateY(a), '#3f7a2a', '#79a83a');
    };
    const palm = join(tint(tubeOf([[0, 0, 0], [0.5, 4, 0], [1.3, 8, 0.2], [2.4, 12, 0.3]], 0.28, 10, 7), '#7a6246', '#a48a62'), ...Array.from({ length: 11 }, (_, i) => frond((i / 11) * 6.28 + (i % 2) * 0.2).rotateX((i % 3) * 0.1).translate(2.4, 12, 0.3)), ...[0, 2, 4].map((a) => tint(new SphereGeometry(0.34, 8, 6).translate(2.4 + Math.cos(a) * 0.5, 11.6, 0.3 + Math.sin(a) * 0.5), '#6a8a2c')));
    scatter(group, palm, solid(0.8), spots(c, [palm], 620, 9, 3000, c.ground!, (y) => y > 2 && y < 50, [0.7, 1.5]), true);
    { const shape = canopy(2.6, 0, 1, 0, 3, '#235423', '#86b84a', 26, 0.8); scatter(group, shape, foliage(), spots(c, [shape], 620, 8, 2600, c.ground!, (y) => y > 5, [0.5, 1.8]), true); }
    { const shape = boulder(4, 6, 5, 0.5, '#7f7566', '#c2b59c'); scatter(group, shape, stone(1.1), spots(c, [shape], 130, 10, 2600, c.ground!, (y) => y > -8 && y < 14, [0.5, 2.4]), true); }
    // Cata-ventos no mar
    const mast = tint(new CylinderGeometry(1.1, 2.3, 92, 18).translate(0, 46, 0), '#f5f6f4'), nac = tint(new CapsuleGeometry(2, 7, 6, 14).rotateX(Math.PI / 2).translate(0, 93, 1), '#eef0ee');
    const blade = () => { const g = new BoxGeometry(2.6, 44, 0.5, 1, 8).translate(0, 23, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1.15 - y / 50) + 0.4); } g.computeVertexNormals(); return tint(g, '#fbfcfa'); };
    const rotor = join(...[0, 1, 2].map((i) => blade().rotateZ((i * Math.PI * 2) / 3)), tint(new SphereGeometry(2.1, 14, 10).scale(1, 1, 1.3), '#e8ebe8')), mat = solid(0.45);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * 6.28 + (i % 3) * 0.12, d = 820 + (i % 4) * 210, x = path.cx + Math.cos(a) * d * 1.15, z = path.cz + Math.sin(a) * d;
      if (path.near(x, z).d < 90 || c.ground!(x, z) > 12) continue;
      const g = new Group(), m = new Mesh(join(mast, nac), mat), r = new Mesh(rotor, mat);
      m.castShadow = r.castShadow = true;
      r.position.set(0, 93, 6.5);
      g.position.set(x, -2, z); g.rotation.y = 0.7 + (i % 5) * 0.06; g.add(m, r); group.add(g);
      c.tick.push((t) => { r.rotation.z = t * (0.9 + (i % 4) * 0.1) + i; });
    }
    // Veleiros
    const boat = join(tint(new SphereGeometry(1, 18, 10, 0, 6.3, Math.PI / 2, Math.PI / 2).scale(2, 2, 6.5), '#f7f7f3'), tint(new CylinderGeometry(0.1, 0.14, 15, 6).translate(0, 7.5, 0), '#d8d2c4'), (() => { const g = new PlaneGeometry(1, 1, 1, 1); g.attributes.position.setXYZ(0, 0, 14.6, 0.2); g.attributes.position.setXYZ(1, 0, 14.6, 0.2); g.attributes.position.setXYZ(2, 0, 1.6, 0.2); g.attributes.position.setXYZ(3, 1.2, 1.9, 6.4); g.computeVertexNormals(); return tint(g, '#ffd21f', '#ffffff'); })(), (() => { const g = new PlaneGeometry(1, 1); g.attributes.position.setXYZ(0, 0, 12.6, -0.2); g.attributes.position.setXYZ(1, 0, 12.6, -0.2); g.attributes.position.setXYZ(2, 0, 1.4, -0.2); g.attributes.position.setXYZ(3, 0.6, 1.4, -6); g.computeVertexNormals(); return tint(g, '#04803f', '#ffffff'); })());
    scatter(group, boat, solid(0.6), Array.from({ length: 60 }, () => ({ x: path.cx + (c.rand() - 0.5) * 2600, y: 0, z: path.cz + (c.rand() - 0.5) * 2600, turn: c.rand() * 7, scale: 0.9 + c.rand() * 0.8 })).filter((s) => path.near(s.x, s.z).d > 34 && c.ground!(s.x, s.z) < -3));
    // Ponte estaiada: duas torres nascem no mar, uma em cada beirada, e cada cabo termina no muro do lado dele.
    const calm = (s: number) => { let k = 0; for (let d = -80; d <= 80; d += 8) k = Math.max(k, Math.abs(c.track.kappaAt(s + d))); return k; };
    for (const u of [0.05, 0.11, 0.74, 0.8]) {
      let s = u * c.track.length;
      for (let d = -70; d <= 70; d += 7) if (calm(u * c.track.length + d) < calm(s)) s = u * c.track.length + d;
      const f = c.track.frame(s, newFrame()), H = 50, out = f.half + 2.35, flat = new Vector3(f.rx, 0, f.rz).normalize(), list: BufferGeometry[] = [], cables: BufferGeometry[] = [];
      const edge = (q: number, y: number, x = out) => new Vector3(f.px, f.py + y, f.pz).addScaledVector(flat, q * x).add(new Vector3(0, y < 1 ? f.ry * q * x : 0, 0));
      const rod = (a: Vector3, b: Vector3, r0: number, r1: number, sides: number, ...tone: [string, string?]) => { const l = a.distanceTo(b), g = new CylinderGeometry(r1, r0, l, sides).applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize())); return tint(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), ...tone); };
      for (const q of [-1, 1]) {
        const foot = edge(q, -f.py - 12), top = edge(q, H);
        list.push(rod(foot, top, 1.9, 1.15, 14, '#e9e7de', '#ffffff'), tint(new SphereGeometry(1.5, 14, 10).translate(top.x, top.y, top.z), '#ffd66b'), tint(new CylinderGeometry(4, 4, 2.6, 18).translate(foot.x, 0.6, foot.z), '#b9bdb6'));
        for (let k = 1; k <= 9; k++) for (const d of [-1, 1]) {
          const e = c.track.frame(s + d * (6 + k * 7.5), newFrame()), x = q * (e.half + 0.37);
          const line = rod(edge(q, H - k * 2.1), new Vector3(e.px + e.rx * x + e.ux * 1.1, e.py + e.ry * x + e.uy * 1.1, e.pz + e.rz * x + e.uz * 1.1), 0.1, 0.1, 6, '#ffd66b');
          // Em pista que já começa a virar, o cabo mais comprido cortaria a curva: esse não entra.
          if (!path.hit(line, new Matrix4(), 0.1)) cables.push(line);
        }
      }
      for (const y of [-2.6, H * 0.5, H - 1]) list.push(rod(edge(-1, y), edge(1, y), 0.95, 0.95, 10, '#f6f4ec'));
      const a = new Mesh(join(...list), solid(0.55)), b = new Mesh(join(...cables), solid(0.4, 0.3)); a.castShadow = true; group.add(a, b);
    }
    pillars(c, () => -14, 84, { legs: [-1, 1], beam: [1.8, 3.4], cap: ['#dcdcd4', '#f2f1ea'], column: (h) => join(tint(new CylinderGeometry(1.05, 1.5, h, 14), '#cfd2cc', '#f2f1ea'), tint(new CylinderGeometry(3, 3, 2.4, 16).translate(0, -h / 2 + 17.6, 0), '#b9bdb6')) });
  },

  canion(c) {
    const { group, path, track, time, theme, rand } = c;
    const ground: Ground = {
      raw: (x, z) => {
        const n = fbm(x / 330 + 1.7, z / 330 + 4.2, 5), t = Math.max(0, n - 0.3) * 6.2, k = Math.floor(t), f = t - k, far = Math.min(1, Math.hypot(x - path.cx, z - path.cz) / 1500);
        const river = Math.min(1, Math.abs(noise(x / 520 + 9, z / 520) - 0.5) * 9);
        return (k + Math.min(1, f * f * 5)) * 47 * (0.75 + far * 0.7) * (0.25 + 0.75 * river) + fbm(x / 40, z / 40, 3) * 9 - 6;
      },
      clear: 5, from: track.spec.half + 4, to: track.spec.half + 62, low: '#c58a55', mid: '#b56a3c', high: '#c98a58', cliff: '#a84a28', steps: [14, 120], strata: 0.85, sparkle: 0, rough: 0.97,
    };
    land(c, ground, c.rich > 0.7 ? 300 : 180);
    group.add(new Mesh(new PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2).translate(path.cx, 4, path.cz), fluid({ deep: color('#1c4a44'), shallow: color('#3f7f66'), sky: color('#e59a72'), fog: color(theme.fog), fogDensity: theme.fogDensity, sun: new Vector3(...theme.sky.sun), sunColor: color(theme.sky.sunColor), lava: false, calm: 0.5 }, time)));
    // Mandacarus
    const arm = (pts: number[][], r: number) => tint(tubeOf(pts, r, 10, 8), '#3c6b3a', '#7da05a');
    const cactus = join(arm([[0, 0, 0], [0, 3, 0], [0.1, 6.4, 0]], 0.42), arm([[0, 2.4, 0], [1.2, 2.7, 0], [1.5, 3.6, 0], [1.5, 5.6, 0]], 0.3), arm([[0, 3, 0], [-1, 3.3, 0.2], [-1.3, 4.1, 0.2], [-1.2, 6, 0.2]], 0.28), arm([[0, 1.8, 0], [0.1, 2, 1.1], [0.1, 2.8, 1.4], [0.1, 4.6, 1.4]], 0.27), ...[[0.1, 6.5, 0], [1.5, 5.7, 0], [-1.2, 6.1, 0.2]].map(([x, y, z]) => tint(new SphereGeometry(0.34, 8, 6).translate(x, y, z), '#d83a6a')));
    scatter(group, cactus, solid(0.85), spots(c, [cactus], 560, 5, 2400, c.ground!, (y) => y > 8, [0.7, 1.7]), true);
    { const shape = boulder(3, 5, 7, 0.5, '#8f4526', '#cf8453'); scatter(group, shape, stone(1.4), spots(c, [shape], 620, 4, 2600, c.ground!, (y) => y > 5, [0.3, 2.6]), true); }
    { const shape = canopy(1.3, 0, 0.5, 0, 8, '#6f6a2c', '#d2c267', 16, 0.8); scatter(group, shape, foliage(), spots(c, [shape], 800, 4, 2200, c.ground!, (y) => y > 8, [0.4, 1.3]), false); }
    // Arcos naturais de pedra
    gates(c, [0.1, 0.235, 0.33, 0.45, 0.53, 0.68, 0.79, 0.9], (half, i) => {
      const g = new Group(), r = half + 9 + (i % 3) * 5, geo = new TorusGeometry(r, 5.4, 14, 46, Math.PI * 1.24).rotateZ(-Math.PI * 0.12), p = geo.attributes.position, v = new Vector3();
      for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k); const a = Math.atan2(v.y, v.x), q = 1 + (noise(v.x * 0.16 + i * 7, v.y * 0.16 + v.z * 0.1) - 0.5) * 0.34, w = 1 + 0.7 * Math.abs(Math.cos(a)); const cx = Math.cos(a) * r, cy = Math.sin(a) * r; v.set(cx + (v.x - cx) * w * (v.x * Math.sign(cx) > Math.abs(cx) ? 1.5 : 0.75), cy + (v.y - cy) * q * 1.1, v.z * w * q * 1.5); p.setXYZ(k, v.x, v.y * 1.12, v.z); }
      geo.computeVertexNormals();
      const m = new Mesh(geo, rockMaterial(ground.cliff)); m.castShadow = m.receiveShadow = true;
      const hang = new Group(); hang.add(m);
      for (const q of [-1, 1]) { const leg = new CylinderGeometry(6.6, 11, 80, 14, 12), lp = leg.attributes.position; for (let k = 0; k < lp.count; k++) { const a = 0.82 + noise(lp.getX(k) * 0.2 + i * 5 + q, lp.getY(k) * 0.13 + lp.getZ(k) * 0.2) * 0.42; lp.setXYZ(k, lp.getX(k) * a, lp.getY(k), lp.getZ(k) * a); } leg.computeVertexNormals(); const l = new Mesh(leg, m.material); l.position.set(q * (r * 0.93 + 1.5), -45, 0); l.castShadow = l.receiveShadow = true; hang.add(l); } hang.position.y = -1; g.add(hang);
      return g;
    });
    // Balões
    const colors = ['#f5c400', '#04803f', '#1238b8', '#d0121b', '#eef1f2'];
    for (let i = 0; i < 9; i++) {
      const prof = [[0.1, -8.6], [2.2, -7.6], [5.6, -3], [7.4, 2], [6.4, 6], [3.4, 8.4], [0, 9]].map(([a, b]) => new Vector2(a, b)), g = new Group();
      const bag = tint(new LatheGeometry(prof, 32), colors[i % 5], colors[(i + 1) % 5]), m = new Mesh(join(bag, tint(new BoxGeometry(2, 1.6, 2).translate(0, -12.4, 0), '#6b4526')), solid(0.6));
      const a = rand() * 6.28, d = 240 + rand() * 700, y = 190 + rand() * 130; m.castShadow = true;
      g.position.set(path.cx + Math.cos(a) * d, y, path.cz + Math.sin(a) * d); g.scale.setScalar(1.5); g.add(m); group.add(g);
      c.tick.push((t) => { g.position.y = y + Math.sin(t * 0.3 + i) * 7; });
    }
    pillars(c, c.ground!, 58, { legs: [-0.72, 0.72], beam: [1.5, 3], cap: ['#7d5b46', '#8d6a52'], column: (h) => tint(new BoxGeometry(2.1, h, 2.1), '#6d4a38', '#8d6a52') });
  },

  geleira(c) {
    const { group, path, track, time, rand } = c;
    const ground: Ground = {
      raw: (x, z) => { const d = Math.hypot(x - path.cx, z - path.cz), far = Math.min(1, Math.max(0, d - 350) / 1100); return 14 + fbm(x / 170, z / 170, 4) * 62 + ridge(x / 620 + 3, z / 620, 6) ** 1.7 * (110 + 560 * far); },
      clear: 5, from: track.spec.half + 5, to: track.spec.half + 92, low: '#a9c9da', mid: '#dcebf2', high: '#f4f9fc', cliff: '#4f6b80', steps: [26, 90], strata: 0.25, sparkle: 0.9, rough: 0.72,
    };
    land(c, ground, c.rich > 0.7 ? 300 : 180);
    const ice = new MeshPhysicalMaterial({ color: '#7fd0ee', roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.82, clearcoat: 1, emissive: '#0d6a8c', emissiveIntensity: 0.55, flatShading: true, side: DoubleSide });
    const shard = (h: number, r: number, a: number, b: number) => new ConeGeometry(r, h, 6, 1).translate(0, h / 2, 0).rotateZ(a).rotateX(b).toNonIndexed();
    { const shape = join(shard(11, 1.6, 0, 0), shard(8, 1.3, 0.45, 0.1), shard(7, 1.1, -0.4, 0.2), shard(6, 1.1, 0.1, -0.5), shard(5, 0.9, -0.2, 0.55)); scatter(group, shape, ice, spots(c, [shape], 300, 5, 2000, c.ground!, () => true, [0.4, 2.3]), true); }
    { const shape = boulder(4, 6, 12, 0.4, '#6f90a6', '#f6fbfd'); scatter(group, shape, stone(1), spots(c, [shape], 320, 5, 2400, c.ground!, () => true, [0.4, 2.6]), true); }
    // Túneis de gelo
    for (const [a, b] of [[0.17, 0.255], [0.6, 0.665]]) {
      const from = a * track.length, to = b * track.length, wallOf = (grow: number) => (u: number, half: number, s: number): [number, number] => { const q = (u * 1.24 - 0.12) * Math.PI, edge = Math.min(1, Math.min(s - from, to - s) / 26), n = 1 + (noise(u * 7 + s * 0.05, s * 0.09) - 0.5) * 0.2; return [-Math.cos(q) * (half + 4 + grow) * n, Math.sin(q) * (half * 0.95 + 3 + grow + (1 - edge) * 5) * n - 0.6]; };
      const skin = new MeshPhysicalMaterial({ color: '#8fd8f2', roughness: 0.16, metalness: 0, emissive: '#0a5f8a', emissiveIntensity: 0.32, flatShading: true, clearcoat: 1, side: DoubleSide });
      skin.onBeforeCompile = (p) => {
        p.uniforms.uTime = time;
        p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vIce;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvIce=position;');
        p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vIce; uniform float uTime; ${NOISE}`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float n=nf(vec2(vIce.x+vIce.y*.6,vIce.z-vIce.y*.5)*.16); float cr=smoothstep(.045,.0,abs(n-.46)); totalEmissiveRadiance*=.45+1.5*n; totalEmissiveRadiance+=vec3(.25,.9,1.)*cr*.5; diffuseColor.rgb*=.6+.7*n; }');
      };
      const inner = new Mesh(sweep(track, from, to, 7, wallOf(0), 18), skin);
      const outer = new Mesh(sweep(track, from, to, 9, wallOf(5), 14), new MeshStandardMaterial({ color: '#e9f3f8', roughness: 0.8, side: DoubleSide, flatShading: true }));
      outer.castShadow = true;
      group.add(inner, outer);
      for (const s of [from, to]) { const rim = new Mesh(new TorusGeometry(track.halfAt(s) + 6.5, 2.9, 6, 30, Math.PI * 1.24).rotateZ(-Math.PI * 0.12), new MeshStandardMaterial({ color: '#dff0f8', roughness: 0.5, flatShading: true })); rim.castShadow = true; group.add(onTrack(track, s, rim, 0, 0)); }
      for (let s = from + 12; s < to - 8; s += 22) { const l = new Mesh(sweep(track, s, s + 0.7, 0.7, (u, half) => { const q = u * Math.PI; return [-Math.sign(Math.cos(q)) * Math.abs(Math.cos(q)) ** 0.72 * (half + 1.9), Math.sin(q) * (half * 0.86 + 1.4) + 0.4]; }, 24), basic('#4dffd2', 1.25)); group.add(l); }
    }
    // Base de pesquisa
    const base = new Group(), orange = new MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
    const dome = join(tint(new SphereGeometry(7, 24, 12, 0, 6.3, 0, 1.57), '#e8571e', '#ff8a3a'), tint(new CylinderGeometry(7.2, 7.4, 2.4, 24).translate(0, -1, 0), '#e9eef2'), tint(new BoxGeometry(4, 4, 10).translate(0, 1, 8), '#f1f4f6'), tint(new BoxGeometry(2.4, 2.8, 0.3).translate(0, 0.6, 13.1), '#23303a'));
    scatter(base, dome, orange, spots(c, [dome], 16, 26, 900, c.ground!, (y) => y < 90, [0.8, 1.5], -0.1), true);
    group.add(base);
    // Pinguins na torcida
    const bird = join(tint(new CapsuleGeometry(0.28, 0.5, 5, 12).translate(0, 0.62, 0), '#11151c'), tint(new SphereGeometry(0.24, 12, 10).scale(0.9, 1.5, 0.7).translate(0, 0.6, 0.13), '#f7f9fa'), tint(new SphereGeometry(0.21, 12, 10).translate(0, 1.22, 0.03), '#11151c'), tint(new ConeGeometry(0.06, 0.24, 6).rotateX(1.57).translate(0, 1.2, 0.3), '#f29a1c'), tint(new SphereGeometry(0.1, 8, 6).scale(1, 0.4, 1.6).translate(0.13, 0.05, 0.1), '#f29a1c'), tint(new SphereGeometry(0.1, 8, 6).scale(1, 0.4, 1.6).translate(-0.13, 0.05, 0.1), '#f29a1c'));
    const flock: Spot[] = [];
    for (let i = 0; i < 220; i++) { const s = (rand() < 0.5 ? rand() * 220 - 40 : Math.floor(rand() * 9) * 410 + rand() * 40), j = Math.floor((((s % track.length) + track.length) % track.length) / track.step) % track.count, o = j * 3, side = rand() < 0.5 ? -1 : 1, d = track.spec.half + 3 + rand() * 7, x = track.p[o] + track.r[o] * d * side, z = track.p[o + 2] + track.r[o + 2] * d * side; flock.push({ x, y: c.ground!(x, z) - 0.05, z, scale: 0.9 + rand() * 0.7, turn: Math.atan2(-track.r[o] * side, -track.r[o + 2] * side) }); }
    scatter(group, bird, solid(0.6), flock, true);
    pillars(c, c.ground!, 58, { legs: [-0.72, 0.72], beam: [1.4, 2.8], cap: ['#8fb3c4', '#a9c9d8'], column: (h) => tint(new CylinderGeometry(0.95, 1.45, h, 8), '#5f7c8f', '#a9c9d8') });

  },

  mata(c) {
    const { group, path, track, time, theme, rand } = c;
    const ground: Ground = {
      raw: (x, z) => { const d = Math.hypot(x - path.cx, z - path.cz), n = fbm(x / 260 + 5, z / 260 + 2, 5), river = Math.min(1, Math.abs(noise(x / 430 + 2, z / 430 + 7) - 0.5) * 8); return (n * 74 - 12) * (0.3 + 0.7 * river) + Math.max(0, d - 900) * 0.13 * ridge(x / 700, z / 700, 4); },
      clear: 5, from: track.spec.half + 3, to: track.spec.half + 48, low: '#5b5a34', mid: '#3c6a2a', high: '#4a7d33', cliff: '#5d5b4c', steps: [9, 70], strata: 0.2, sparkle: 0, rough: 0.96,
    };
    land(c, ground, c.rich > 0.7 ? 260 : 160);
    group.add(new Mesh(new PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2).translate(path.cx, 7, path.cz), fluid({ deep: color('#1d2a1c'), shallow: color('#3a4a2a'), sky: color('#d9e3b8'), fog: color(theme.fog), fogDensity: theme.fogDensity, sun: new Vector3(...theme.sky.sun), sunColor: color(theme.sky.sunColor), lava: false, calm: 0.35 }, time)));
    const bark = solid(0.95), leaf = foliage();
    const trunk = (h: number, r: number) => {
      const g = new CylinderGeometry(r * 0.55, r, h, 14, 8).translate(0, h / 2, 0), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), b = 1 + Math.max(0, 1 - y / (h * 0.24)) ** 2 * (1.5 + 1.5 * Math.cos(a * 5)) + 0.1 * Math.sin(a * 9 + y); p.setXYZ(i, x * b + Math.sin(y * 0.09) * r * 0.5, y, z * b); }
      g.computeVertexNormals();
      return tint(g, '#5a4a36', '#8a7a5c');
    };
    const limb = (a: number, y: number, l: number, r: number) => tint(tubeOf([[0, y, 0], [Math.cos(a) * l * 0.5, y + l * 0.22, Math.sin(a) * l * 0.5], [Math.cos(a) * l, y + l * 0.62, Math.sin(a) * l]], r, 6, 6), '#6d5c44', '#8a7a5c');
    const blob = (r: number, x: number, y: number, z: number, s: number, a: string, b: string) => canopy(r, x, y, z, s, a, b, r > 7 ? 54 : 34, 0.6);
    const giantWood = join(trunk(40, 2), limb(0.3, 27, 11, 0.6), limb(2.2, 29, 12, 0.6), limb(4.3, 26, 11, 0.55)), giantLeaf = join(blob(11, 0, 42, 0, 1, '#1f4a1c', '#6aa838'), blob(8, 10, 35, 3, 2, '#1d4419', '#5b9a32'), blob(8.5, -7, 36, 9, 3, '#1d4419', '#72ac3a'), blob(8, -5, 34, -10, 4, '#1b3f18', '#5b9a32'));
    const tallWood = trunk(17, 0.7), tallLeaf = join(blob(5.4, 0, 17, 0, 5, '#27551f', '#86b840'), blob(3.9, 3.6, 13.6, 1, 6, '#234d1c', '#6fa636'), blob(3.9, -2.6, 13.4, -2.8, 7, '#234d1c', '#7cb23c')), bushLeaf = canopy(2.1, 0, 1, 0, 11, '#1e4a1c', '#7fb53a', 24, 0.85);
    const giant = spots(c, [giantWood, giantLeaf], 430, 7, 2300, c.ground!, (y) => y > 7.6, [0.7, 1.55]), tall = spots(c, [tallWood, tallLeaf], 1000, 5, 2600, c.ground!, (y) => y > 7.4, [0.6, 1.7]), bush = spots(c, [bushLeaf], 1300, 2.5, 1900, c.ground!, (y) => y > 7.2, [0.5, 1.9]);
    scatter(group, giantWood, bark, giant, true, 600); scatter(group, giantLeaf, leaf, giant, true, 600);
    scatter(group, tallWood, bark, tall, true, 600); scatter(group, tallLeaf, leaf, tall, true, 600);
    scatter(group, bushLeaf, leaf, bush, false, 500);
    // Samambaias e bananeiras na beira
    const leafy = (n: number, l: number, w: number, a: string, b: string) => join(...Array.from({ length: n }, (_, i) => { const g = new PlaneGeometry(w, l, 2, 6).rotateX(-Math.PI / 2).translate(0, 0, l / 2), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const z = p.getZ(k), t = z / l; p.setX(k, p.getX(k) * Math.sin(t * 2.7 + 0.35)); p.setY(k, l * (0.85 * t - 0.75 * t * t) - Math.abs(p.getX(k)) * 0.3); } g.computeVertexNormals(); return tint(g.rotateY((i / n) * 6.28 + (i % 2) * 0.3), a, b); }));
    { const shape = leafy(9, 2.6, 0.55, '#2f6a22', '#8fc04a'); scatter(group, shape, solid(0.7), spots(c, [shape], 1100, 2.5, 1700, c.ground!, (y) => y > 7.5, [0.6, 1.7], 0), false, 500); }
    { const shape = leafy(7, 4.6, 1.15, '#3a7d28', '#b3d455'); scatter(group, shape, solid(0.6), spots(c, [shape], 460, 3, 1700, c.ground!, (y) => y > 7.5, [0.6, 1.3], 0), true, 500); }
    // Ruínas
    const stone = ['#6c6a55', '#a3a184'] as const, step = (w: number, h: number, y: number) => tint(new BoxGeometry(w, h, w).translate(0, y, 0), ...stone);
    const pyramid = join(...Array.from({ length: 8 }, (_, i) => step(60 - i * 6.6, 6, i * 6 + 1)), tint(new BoxGeometry(9, 50, 30).rotateX(-0.84).translate(0, 21, 24), ...stone), step(11, 9, 52), tint(new BoxGeometry(5, 6, 12).translate(0, 51, 0), '#15180f'));
    scatter(group, pyramid, rockMaterial('#8b8a6e'), spots(c, [pyramid], 5, 52, 1300, c.ground!, (y) => y > 8, [0.9, 1.5], 3), true);
    const column = join(tint(new CylinderGeometry(1.2, 1.35, 11, 12).translate(0, 5.5, 0), ...stone), tint(new BoxGeometry(3.6, 1, 3.6).translate(0, 11.4, 0), ...stone), tint(new BoxGeometry(3.6, 1, 3.6), ...stone));
    scatter(group, column, rockMaterial('#8b8a6e'), spots(c, [column], 70, 3, 1000, c.ground!, (y) => y > 8, [0.7, 1.3]), true);
    gates(c, [0.08, 0.27, 0.46, 0.64, 0.83], (half) => {
      const g = new Group(), q = (w: number, h: number, d: number, x: number, y: number, rz = 0) => tint(new BoxGeometry(w, h, d).rotateZ(rz).translate(x, y, 0), ...stone), w = half + 3.4;
      const m = new Mesh(join(q(5, 24, 6, -w, 6), q(5, 24, 6, w, 6), q(w * 2 + 9, 4.4, 7, 0, 19.6), q(w * 1.3, 3.4, 6, 0, 23), q(w * 0.6, 3, 5, 0, 26), q(6.4, 2, 7.4, -w, 12), q(6.4, 2, 7.4, w, 12)), rockMaterial('#8b8a6e')); m.castShadow = m.receiveShadow = true;
      const eye = new Mesh(new TorusGeometry(1.5, 0.3, 8, 6), basic('#b9ff3a', 2.4)); eye.position.set(0, 23, 3.3);
      const vines = new Mesh(join(...Array.from({ length: 9 }, (_, i) => tint(tubeOf([[(i / 8 - 0.5) * w * 1.9, 18, 3.6], [(i / 8 - 0.5) * w * 1.9 + 0.3, 16 - (i % 3) * 1.6, 3.9], [(i / 8 - 0.5) * w * 1.9, 14.4 - (i % 4) * 1.5, 3.7]], 0.16, 6, 5), '#3f7d2c', '#6fa83c'))), solid(0.8));
      g.add(m, eye, vines); return g;
    });
    // Cachoeiras
    const fall = new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, uniforms: { uTime: time }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec2 vUv; uniform float uTime; ${NOISE} void main(){ float a=nf(vec2(vUv.x*9.,vUv.y*3.+uTime*1.3)), b=nv(vec2(vUv.x*34.,vUv.y*6.+uTime*2.6)); float e=smoothstep(0.,.12,vUv.x)*smoothstep(1.,.88,vUv.x); gl_FragColor=vec4(vec3(.86,.95,.96)*(.75+.5*b),e*smoothstep(.2,.55,a*.7+b*.4)*.92); }` });
    let falls = 0;
    for (let i = 0; i < 400 && falls < 7; i++) {
      const s = rand() * track.length, j = Math.floor(s / track.step) % track.count, o = j * 3, side = rand() < 0.5 ? -1 : 1, d = 34 + rand() * 50, x = track.p[o] + track.r[o] * d * side, z = track.p[o + 2] + track.r[o + 2] * d * side;
      if (path.near(x, z).d < 32) continue;
      const g = new Group(), y = c.ground!(x, z), H = 34, cliff = new Mesh(rock(17, 3, i, 0.4).scale(1.1, 1.5, 0.8), rockMaterial('#5d5f4e')); cliff.position.set(0, H * 0.3, -11); cliff.castShadow = cliff.receiveShadow = true;
      const w = new Mesh(new PlaneGeometry(9, H, 6, 12), fall), p = w.geometry.attributes.position; for (let k = 0; k < p.count; k++) p.setZ(k, 3.2 - ((p.getY(k) / H + 0.5) ** 3) * 4); w.position.set(0, H * 0.42, 1.5);
      g.add(cliff, w); g.position.set(x, y - 2, z); g.lookAt(track.p[o], y - 2, track.p[o + 2]); if (blocks(path, g, 2)) continue; group.add(g); falls++;
    }
    pillars(c, c.ground!, 54, { legs: [-0.75, 0.75], beam: [1.6, 3.2], cap: ['#6f7056', '#85866a'], column: (h) => tint(new CylinderGeometry(1.15, 1.5, h, 8), '#55573f', '#85866a') });
  },

  forja(c) {
    const { group, path, track, time, theme, rand } = c;
    const ground: Ground = {
      raw: (x, z) => { const d = Math.hypot(x - path.cx, z - path.cz), n = fbm(x / 150 + 3, z / 150 + 8, 5); return (n - 0.53) * 120 + Math.max(0, d - 720) * 0.55 * (0.4 + ridge(x / 260, z / 260, 5)); },
      clear: 9, from: track.spec.half + 5, to: track.spec.half + 60, low: '#1a1413', mid: '#2a2220', high: '#3a2f2c', cliff: '#3b2c28', steps: [10, 120], strata: 0.3, sparkle: 0, rough: 0.9,
    };
    land(c, ground, c.rich > 0.7 ? 260 : 160);
    group.add(new Mesh(new PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2).translate(path.cx, 1, path.cz), fluid({ deep: color('#000'), shallow: color('#000'), sky: color('#000'), fog: color(theme.fog), fogDensity: theme.fogDensity, sun: new Vector3(0, 1, 0), sunColor: color('#000'), lava: true, calm: 1 }, time)));
    const column = (n: number) => join(...Array.from({ length: n }, (_, i) => { const a = i * 2.4, r = Math.sqrt(i) * 2.5, h = 30 - i * 2.2 + ((i * 7) % 5) * 2.2; return tint(new CylinderGeometry(1.7, 1.75, h, 6).translate(Math.cos(a) * r, h / 2 - 8, Math.sin(a) * r), '#241c1b', '#4a3d3a'); }));
    { const shape = column(11); scatter(group, shape, solid(0.85), spots(c, [shape], 200, 12, 1900, c.ground!, () => true, [0.5, 2.1]), true); }
    { const shape = boulder(4, 6, 21, 0.55, '#2a2221', '#5a4a46'); scatter(group, shape, stone(1.1), spots(c, [shape], 340, 6, 1900, c.ground!, () => true, [0.4, 2.6]), true); }
    // Siderúrgica
    const steel = new MeshStandardMaterial({ vertexColors: true, metalness: 0.7, roughness: 0.48 }), A = '#3c3733', B = '#6a5c52';
    const stack = join(tint(new CylinderGeometry(4.2, 6.4, 78, 20).translate(0, 39, 0), A, B), ...[12, 30, 48, 66].map((y) => tint(new TorusGeometry(5.6 - y * 0.018, 0.5, 6, 24).rotateX(1.57).translate(0, y, 0), '#8a5a34')), tint(new CylinderGeometry(4.9, 4.4, 4, 20).translate(0, 78, 0), '#8a5a34'), tint(new BoxGeometry(18, 20, 16).translate(9, 6, 0), A, B), tint(tubeOf([[17, 12, 0], [22, 16, 0], [22, 30, 0], [8, 36, 0], [3, 36, 0]], 1.5, 24, 10), B));
    const tank = join(tint(new CylinderGeometry(11, 11, 24, 28).translate(0, 10, 0), A, B), tint(new SphereGeometry(11, 28, 10, 0, 6.3, 0, 1.57).scale(1, 0.45, 1).translate(0, 22, 0), B), ...Array.from({ length: 10 }, (_, i) => tint(new BoxGeometry(0.7, 26, 0.7).translate(11.3, 11, 0).rotateY(i * 0.628), '#8a5a34')));
    const sites = spots(c, [stack], 44, 20, 1300, c.ground!, () => true, [0.8, 1.5]), tanks = spots(c, [tank], 46, 18, 1300, c.ground!, () => true, [0.6, 1.3]);
    scatter(group, stack, steel, sites, true); scatter(group, tank, steel, tanks, true);
    const flame = new ShaderMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, uniforms: { uTime: time }, vertexShader: 'varying vec2 vP; uniform float uTime; void main(){ vP=vec2(atan(position.z,position.x),position.y); vec3 p=position; float s=instanceMatrix[3].x; p.xz*=1.+.25*sin(p.y*.8-uTime*9.+s); p.x+=sin(uTime*3.+p.y*.3+s)*p.y*.12; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.); }', fragmentShader: `varying vec2 vP; uniform float uTime; ${NOISE} void main(){ float t=vP.y/18.; float n=nf(vec2(vP.x*1.6,vP.y*.28-uTime*2.4)); float a=smoothstep(t*1.05,t*1.05+.3,n+.12); gl_FragColor=vec4(mix(vec3(2.6,1.3,.35),vec3(1.5,.18,.02),t)*a*(1.-t),1.); }` });
    scatter(group, new ConeGeometry(4, 18, 18, 8, true).translate(0, 9, 0), flame, sites.map((s) => ({ ...s, y: s.y + 79 * (s.scale as number) })));
    const slit = basic('#ff6a1c', 3);
    scatter(group, join(...[2, 7, 12].map((y) => new BoxGeometry(12, 1, 0.4).translate(9, y, 8.1).toNonIndexed()), ...[2, 7, 12].map((y) => new BoxGeometry(12, 1, 0.4).translate(9, y, -8.1).toNonIndexed())), slit, sites);
    // Tubos que cruzam por cima e túnel de aço
    gates(c, [0.07, 0.15, 0.29, 0.4, 0.49, 0.72, 0.8, 0.93], (half, i) => {
      const g = new Group(), w = half + 4, m = new Mesh(join(...[-1, 1].map((q) => tint(new CylinderGeometry(1.3, 1.3, 60, 12).translate(q * w, -12, 0), A, B)), tint(new CylinderGeometry(1.8, 1.8, w * 2 + 8, 14).rotateZ(1.57).translate(0, 15, 0), B), tint(new CylinderGeometry(0.9, 0.9, w * 2 + 8, 12).rotateZ(1.57).translate(0, 18.4, 1), '#8a5a34'), ...[-1, 1].map((q) => tint(new CylinderGeometry(2.3, 2.3, 3, 14).translate(q * w, 15, 0), '#8a5a34'))), steel); m.castShadow = true;
      const l = new Mesh(new BoxGeometry(half * 1.5, 0.35, 0.35), basic(i % 2 ? '#ffc02e' : '#ff4a10', 3.4)); l.position.y = 12.9; g.add(m, l); return g;
    });
    {
      const from = 0.56 * track.length, to = 0.655 * track.length;
      const shell = new Mesh(sweep(track, from, to, 6, (u, half) => { const q = Math.PI * (u * 1.1 - 0.05), k = Math.max(Math.abs(Math.cos(q)), Math.abs(Math.sin(q)) * 1.05); return [(-Math.cos(q) / k) * (half + 3), (Math.sin(q) / k) * 11]; }, 24), new MeshStandardMaterial({ color: '#3b3632', metalness: 0.7, roughness: 0.45, side: DoubleSide, flatShading: true })); shell.castShadow = true; group.add(shell);
      for (let s = from + 6; s < to; s += 17) { const rib = new Mesh(sweep(track, s, s + 1.1, 1.1, (u, half) => { const q = Math.PI * (u * 1.1 - 0.05), k = Math.max(Math.abs(Math.cos(q)), Math.abs(Math.sin(q)) * 1.05); return [(-Math.cos(q) / k) * (half + 2.5), (Math.sin(q) / k) * 10.5]; }, 24), basic('#ff5a14', 2.2)); group.add(rib); }
    }
    // Lava caindo das encostas
    const drop = new ShaderMaterial({ side: DoubleSide, uniforms: { uTime: time }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec2 vUv; uniform float uTime; ${NOISE} void main(){ float n=nf(vec2(vUv.x*7.,vUv.y*5.+uTime*.55)); float e=smoothstep(.0,.2,vUv.x+n*.12-.06)*smoothstep(1.,.8,vUv.x-n*.12+.06); if(e<.3) discard; gl_FragColor=vec4(mix(vec3(1.3,.13,.01),vec3(3.2,1.3,.2),smoothstep(.32,.62,n))*e,1.); }` });
    for (let i = 0; i < 12; i++) { const j = Math.floor(rand() * track.count), o = j * 3, side = rand() < 0.5 ? -1 : 1, d = 46 + rand() * 70, x = track.p[o] + track.r[o] * d * side, z = track.p[o + 2] + track.r[o + 2] * d * side; if (path.near(x, z).d < 40) continue; const g = new Group(), H = 60, cl = new Mesh(rock(22, 3, i + 40, 0.5).scale(1.1, 2, 0.8), rockMaterial('#2c2220')); cl.position.set(0, 22, -15); cl.castShadow = true; const w = new Mesh(new PlaneGeometry(10, H, 4, 12), drop), p = w.geometry.attributes.position; for (let k = 0; k < p.count; k++) p.setZ(k, 4 - ((p.getY(k) / H + 0.5) ** 3) * 7); w.position.set(0, H * 0.42, 1); g.add(cl, w); g.position.set(x, 0, z); g.lookAt(track.p[o], 0, track.p[o + 2]); if (!blocks(path, g, 2)) group.add(g); }
    pillars(c, c.ground!, 46, { legs: [-0.9, 0.9], beam: [1.3, 2], cap: [A, B], column: (h) => join(tint(new BoxGeometry(1.1, h, 1.1), A, B), ...[0.3, 0, -0.3].map((q) => tint(new BoxGeometry(1.5, 0.5, 1.5).translate(0, h * q, 0), '#8a5a34'))) }, steel);
  },
};

const rocks = new Map<string, MeshStandardMaterial>();
/** Pedra com camadas, na mesma cor das encostas do terreno. */
function rockMaterial(tone: string): MeshStandardMaterial {
  let m = rocks.get(tone);
  if (m) return m;
  m = new MeshStandardMaterial({ color: tone, roughness: 0.95, side: DoubleSide });
  m.onBeforeCompile = (p) => {
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRk;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      vRk=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
      #else
      vRk=(modelMatrix*vec4(position,1.)).xyz;
      #endif`);
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRk;\n${NOISE}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n{ float l=vRk.y*.42+nf(vRk.xz*.05)*2.4; float b=nv(vec2(floor(l),5.)); diffuseColor.rgb*=mix(1.25,.66,b)*(.66+.68*nf(vec2(vRk.x+vRk.z,vRk.y*1.6)*.35)); diffuseColor.rgb*=1.-.3*smoothstep(.84,1.,fract(l)); }');
  };
  m.customProgramCacheKey = () => 'pedra';
  rocks.set(tone, m);
  return m;
}

export function buildScenery(track: Track, circuit: Circuit, theme: Theme, time: { value: number }, rich: number): Scene {
  const c: Ctx = { group: new Group(), tick: [], ground: null, track, path: new Corridor(track), theme, time, rand: rng(circuit.seed * 97 + 5), rich, id: circuit.id };
  SCENES[circuit.id](c);
  gantry(c, circuit.name);
  return c;
}
