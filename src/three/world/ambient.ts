import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, LineSegments, NormalBlending, Points, ShaderMaterial, Vector3 } from 'three';
import type { Ambient } from './themes';

const SETUP: Record<Exclude<Ambient, 'none'>, { n: number; box: number; fall: [number, number, number]; color: string; size: number; line: boolean; add: boolean; sway: number; alpha: number }> = {
  rain: { n: 2600, box: 60, fall: [1.5, -46, 1], color: '#9fb0ff', size: 1, line: true, add: true, sway: 0, alpha: 0.26 },
  snow: { n: 2600, box: 80, fall: [3, -4, 1.5], color: '#f4fbff', size: 0.1, line: false, add: false, sway: 1.2, alpha: 0.85 },
  embers: { n: 900, box: 90, fall: [2, 5, 1], color: '#ff7a24', size: 0.13, line: false, add: true, sway: 2.2, alpha: 1 },
  dust: { n: 700, box: 90, fall: [5, 0.3, 2], color: '#ffd9a8', size: 0.09, line: false, add: false, sway: 1.5, alpha: 0.45 },
  fireflies: { n: 500, box: 80, fall: [0.6, 0.3, 0.5], color: '#e9ff8a', size: 0.11, line: false, add: true, sway: 2.5, alpha: 0.9 },
  stars: { n: 500, box: 160, fall: [0, 0, 0], color: '#cfe0ff', size: 0.07, line: false, add: true, sway: 0, alpha: 0.7 },
};

/** Chuva, neve, brasas: um cubo de partículas que se repete em volta da câmera e estica com a velocidade. */
export function makeAmbient(kind: Ambient): { object: Points | LineSegments; update(camera: Vector3, velocity: Vector3, time: number): void } | null {
  if (kind === 'none') return null;
  const s = SETUP[kind], per = s.line ? 2 : 1, pos = new Float32Array(s.n * per * 3), end = new Float32Array(s.n * per);
  for (let i = 0; i < s.n; i++) {
    const p = [Math.random(), Math.random(), Math.random()];
    for (let k = 0; k < per; k++) { pos.set(p, (i * per + k) * 3); end[i * per + k] = k; }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('aEnd', new BufferAttribute(end, 1));
  const m = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: s.add ? AdditiveBlending : NormalBlending,
    uniforms: { uTime: { value: 0 }, uCam: { value: new Vector3() }, uVel: { value: new Vector3() }, uFall: { value: new Vector3(...s.fall) }, uBox: { value: s.box }, uColor: { value: new Color(s.color) }, uSize: { value: s.size }, uSway: { value: s.sway }, uAlpha: { value: s.alpha }, uPx: { value: 800 } },
    vertexShader: /* glsl */ `attribute float aEnd; uniform float uTime,uBox,uSize,uSway,uPx; uniform vec3 uCam,uVel,uFall; varying float vA;
      void main(){ vec3 p=position*uBox+uFall*uTime*(.7+.6*position.x); p+=uSway*vec3(sin(uTime*.9+position.y*40.),sin(uTime*.7+position.z*40.)*.5,cos(uTime*.8+position.x*40.)); p=mod(p-uCam,uBox)-uBox*.5; float d=length(p); vec3 w=p+uCam; w+=(uFall-uVel*.55)*aEnd*.024; vA=smoothstep(uBox*.5,uBox*.3,d)*smoothstep(1.,4.,d); vA*=.6+.4*sin(uTime*3.+position.x*60.); vec4 v=viewMatrix*vec4(w,1.); gl_Position=projectionMatrix*v; gl_PointSize=max(1.5,uSize*uPx/-v.z); }`,
    fragmentShader: s.line ? 'uniform vec3 uColor; uniform float uAlpha; varying float vA; void main(){ gl_FragColor=vec4(uColor,vA*uAlpha); }' : 'uniform vec3 uColor; uniform float uAlpha; varying float vA; void main(){ float r=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.1,r); gl_FragColor=vec4(uColor*(1.+a),a*vA*uAlpha); }',
  });
  const object = s.line ? new LineSegments(g, m) : new Points(g, m);
  object.frustumCulled = false;
  object.renderOrder = 7;
  return {
    object,
    update(camera, velocity, time) {
      m.uniforms.uTime.value = time % 1000;
      (m.uniforms.uCam.value as Vector3).copy(camera);
      (m.uniforms.uVel.value as Vector3).copy(velocity);
    },
  };
}
