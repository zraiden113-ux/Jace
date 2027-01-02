import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshStandardMaterial } from 'three';
import { NOISE } from './noise';
import type { Corridor } from './kit';

export interface Ground {
  /** Altura sem a pista. */
  raw: (x: number, z: number) => number;
  /** Quanto o chão fica abaixo da pista e em que distância ele volta ao normal. */
  clear: number;
  from: number;
  to: number;
  low: string;
  mid: string;
  high: string;
  cliff: string;
  /** Alturas de troca entre baixo, médio e alto. */
  steps: [number, number];
  strata: number;
  sparkle: number;
  rough: number;
}

export const SIZE = 4600;

export function groundHeight(g: Ground, path: Corridor, x: number, z: number): number {
  const h = g.raw(x, z), n = path.near(x, z);
  if (n.d > g.to) return h;
  const t = Math.max(0, Math.min(1, (n.d - g.from) / (g.to - g.from))), k = t * t * (3 - 2 * t);
  return Math.min(h, n.y - g.clear) * (1 - k) + h * k;
}

export function buildTerrain(g: Ground, path: Corridor, cells: number): Group {
  const group = new Group(), n = cells, step = SIZE / n, x0 = path.cx - SIZE / 2, z0 = path.cz - SIZE / 2;
  const h = new Float32Array((n + 3) * (n + 3)), at = (i: number, j: number) => h[(j + 1) * (n + 3) + i + 1];
  for (let j = -1; j <= n + 1; j++) for (let i = -1; i <= n + 1; i++) h[(j + 1) * (n + 3) + i + 1] = groundHeight(g, path, x0 + i * step, z0 + j * step);
  const c = (v: string) => ({ value: new Color(v) });
  const m = new MeshStandardMaterial({ roughness: g.rough, metalness: 0 });
  const uniforms = { uLow: c(g.low), uMid: c(g.mid), uHigh: c(g.high), uCliff: c(g.cliff), uS: { value: g.steps }, uStrata: { value: g.strata }, uSpark: { value: g.sparkle } };
  m.onBeforeCompile = (p) => {
    Object.assign(p.uniforms, uniforms);
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vN2;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position; vN2=normal;');
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; varying vec3 vN2; uniform vec3 uLow,uMid,uHigh,uCliff; uniform vec2 uS; uniform float uStrata,uSpark;\n${NOISE}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float big=nf(vW.xz*.012), fine=nf(vW.xz*.16+vW.y*.09); float y=vW.y+(big-.5)*26.; float slope=1.-normalize(vN2).y;
        vec3 g1=mix(uLow,uMid,smoothstep(uS.x-9.,uS.x+9.,y)); g1=mix(g1,uHigh,smoothstep(uS.y-14.,uS.y+14.,y)); g1*=.72+.56*fine;
        vec3 wall=uCliff*(.62+.7*nf(vec2((vW.x+vW.z)*.05,vW.y*.12)));
        if(uStrata>0.){ float l=vW.y*.16+nf(vW.xz*.01)*2.2; float b=nv(vec2(floor(l),3.)); float ed=fract(l); wall=mix(wall,wall*mix(vec3(1.35,1.12,.95),vec3(.62,.5,.52),b),uStrata); wall*=1.-.35*smoothstep(.85,1.,ed)*uStrata; }
        diffuseColor.rgb=mix(g1,wall,smoothstep(.2,.42,slope+(fine-.5)*.16));`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        { float d=length(vViewPosition), near=1.-smoothstep(80.,700.,d); float e=.5; vec2 q=vW.xz*.3+vW.y*.21; float a=nf(q); vec2 gr=vec2(nf(q+vec2(e*.3,0.))-a,nf(q+vec2(0.,e*.3))-a)/e; vec3 w=normalize(normalize(vN2)+vec3(-gr.x,0.,-gr.y)*1.5*near); normal=normalize((viewMatrix*vec4(w,0.)).xyz); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if(uSpark>0.){ float s=step(.9965,nh(floor(vW.xz*7.)))*(1.-smoothstep(20.,160.,length(vViewPosition))); totalEmissiveRadiance+=vec3(.7,.9,1.)*s*uSpark; }`);
  };
  const parts = 4, size = Math.ceil(n / parts);
  for (let pj = 0; pj < parts; pj++) for (let pi = 0; pi < parts; pi++) {
    const i0 = pi * size, j0 = pj * size, i1 = Math.min(n, i0 + size), j1 = Math.min(n, j0 + size), w = i1 - i0 + 1, pos: number[] = [], nor: number[] = [], idx: number[] = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      pos.push(x0 + i * step, at(i, j), z0 + j * step);
      const a = at(i - 1, j) - at(i + 1, j), b = at(i, j - 1) - at(i, j + 1), l = Math.hypot(a, 2 * step, b);
      nor.push(a / l, (2 * step) / l, b / l);
      if (i < i1 && j < j1) { const q = (j - j0) * w + i - i0; idx.push(q, q + w, q + 1, q + w, q + w + 1, q + 1); }
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
    geo.setIndex(idx);
    const mesh = new Mesh(geo, m);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
