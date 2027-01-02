import { Color, CustomBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NoBlending, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { NOISE } from './world/noise';

export const enum Kind { Spark, Fire, Smoke, Glow, Star, Ring, Shard }

interface P { on: boolean; kind: Kind; x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; grow: number; life: number; max: number; drag: number; gravity: number; r: number; g: number; b: number; seed: number }
export interface Emit { kind: Kind; at: Vector3; vel?: Vector3; spread?: number; size: number; grow?: number; life: number; drag?: number; gravity?: number; color: Color; power?: number; jitter?: number }

/** Todas as partículas em uma chamada de desenho. O alfa pré-multiplicado deixa fogo e fumaça na mesma lista. */
export class Particles {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly list: P[];
  private next = 0;
  private readonly a: InstancedBufferAttribute;
  private readonly b: InstancedBufferAttribute;
  private readonly c: InstancedBufferAttribute;

  constructor(private readonly max = 2200) {
    const g = new InstancedBufferGeometry(), q = new PlaneGeometry(2, 2);
    g.index = q.index;
    g.setAttribute('position', q.attributes.position);
    this.a = new InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.b = new InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.c = new InstancedBufferAttribute(new Float32Array(max * 4), 4);
    g.setAttribute('aPos', this.a); g.setAttribute('aVel', this.b); g.setAttribute('aCol', this.c);
    this.list = Array.from({ length: max }, () => ({ on: false, kind: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1, grow: 0, life: 0, max: 1, drag: 0, gravity: 0, r: 1, g: 1, b: 1, seed: 0 }));
    const m = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `attribute vec4 aPos,aVel,aCol; varying vec2 vQ; varying vec3 vC; varying float vT,vK,vS,vN;
        void main(){ vQ=position.xy; vC=aCol.rgb; vK=floor(aVel.w); vS=fract(aVel.w); vT=aCol.w; vec4 v=viewMatrix*vec4(aPos.xyz,1.); float s=aPos.w;
          if(vK<.5){ vec3 d=mat3(viewMatrix)*aVel.xyz; vec2 n=length(d.xy)>.001?normalize(d.xy):vec2(0.,1.); float l=s*(1.+min(length(d)*.055,16.)); v.xy+=n*position.y*l+vec2(n.y,-n.x)*position.x*s; }
          else { float a=vS*6.283+vT*(vS-.5)*3.; if(vK>2.5&&vK<5.5) a=vS*.6; if(vK>5.5) a=vS*6.28+vT*14.; mat2 r=mat2(cos(a),sin(a),-sin(a),cos(a)); vec2 p=position.xy; if(vK>5.5) p.y*=.35+.65*abs(sin(vT*19.+vS*9.)); v.xyz+=vec3(r*p*s,0.); }
          vN=vK<.5?smoothstep(1.,3.,-v.z):smoothstep(1.5+s*.5,4.5+s*1.4,-v.z); gl_Position=projectionMatrix*v; if(vK>.5&&vK<5.5){ vec4 q=v; q.z=min(-.4,q.z+s*.8+.5); q=projectionMatrix*q; gl_Position.z=q.z/q.w*gl_Position.w; } }`,
      fragmentShader: /* glsl */ `varying vec2 vQ; varying vec3 vC; varying float vT,vK,vS,vN; ${NOISE}
        void main(){ float r=length(vQ); vec4 o=vec4(0.); float f=1.-vT;
          if(vK<.5){ float a=pow(max(0.,1.-abs(vQ.x)),2.)*smoothstep(1.,.2,abs(vQ.y)); o=vec4(mix(vC,vec3(1.,.95,.85)*max(vC.r,max(vC.g,vC.b)),pow(a,3.)*f)*a*f,0.); }
          else if(vK<1.5){ float n=nf(vQ*1.6+vS*40.+vec2(0.,-vT*1.4)); float a=smoothstep(1.,.15,r+(n-.45)*1.1)*smoothstep(0.,.06,vT); float heat=clamp(f*1.5-r*.5+(n-.5)*.9,0.,1.); float top=max(vC.r,max(vC.g,vC.b)); vec3 c=mix(vec3(.09,.05,.04),vC*vec3(.75,.3,.22),smoothstep(.02,.28,heat)); c=mix(c,vC,smoothstep(.25,.55,heat)); c=mix(c,mix(vC,vec3(top),.16)*1.4,smoothstep(.6,1.,heat)); float al=a*min(1.,f*2.2); o=vec4(c*al,al*.94); }
          else if(vK<2.5){ float n=nf(vQ*1.5+vS*40.+vT*.35); float a=smoothstep(1.,.1,r+(n-.45)*1.2); float l=.55+.6*smoothstep(-.7,.9,vQ.y*.6+n-.3); float al=a*f*smoothstep(0.,.12,vT)*.5; o=vec4(vC*l*al,al); }
          else if(vK<3.5){ float a=pow(max(0.,1.-r),2.4); o=vec4(vC*a*f*f,0.); }
          else if(vK<4.5){ vec2 q=abs(vQ); float a=pow(max(0.,1.-r),3.)*1.4+max(0.,.045/(q.y*9.+.045)-.06)*pow(max(0.,1.-q.x),2.)+max(0.,.045/(q.x*14.+.045)-.06)*pow(max(0.,1.-q.y),3.); o=vec4(vC*a*f,0.); }
          else if(vK<5.5){ float w=.05+.16*vT; float a=smoothstep(w,0.,abs(r-.84))*smoothstep(1.,.95,r); o=vec4(vC*a*f*f,0.); }
          else { float a=step(vQ.y,.55-vQ.x*(vS-.5)*1.6)*step(-.5-vS*.4,vQ.y+vQ.x*1.3)*step(-.6,vQ.y-vQ.x*(.7+vS)); float al=a*smoothstep(1.,.75,vT); o=vec4(vC*(.35+.65*abs(sin(vT*23.+vS*30.)))*al,al); }
          // Os tipos que só somam luz pesam menos: muitos juntos viravam um clarão branco.
          if(vK<.5) o.rgb*=.6; else if(vK>2.5&&vK<5.5) o.rgb*=.5; else if(vK<1.5) o.rgb*=.72;
          o*=vN; if(o.r+o.g+o.b+o.a<.002) discard; gl_FragColor=o; }`,
    });
    void NoBlending;
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    g.instanceCount = 0;
  }

  emit(e: Emit, n = 1): void {
    for (let i = 0; i < n; i++) {
      const p = this.list[this.next];
      this.next = (this.next + 1) % this.max;
      const u = Math.random() * 2 - 1, a = Math.random() * 6.2832, s = Math.sqrt(1 - u * u), k = (e.spread ?? 0) * (0.25 + 0.75 * Math.random()), j = e.jitter ?? 0;
      p.on = true; p.kind = e.kind;
      p.x = e.at.x + Math.cos(a) * s * j; p.y = e.at.y + u * j; p.z = e.at.z + Math.sin(a) * s * j;
      p.vx = (e.vel?.x ?? 0) + Math.cos(a) * s * k; p.vy = (e.vel?.y ?? 0) + u * k; p.vz = (e.vel?.z ?? 0) + Math.sin(a) * s * k;
      const q = 0.7 + Math.random() * 0.6;
      p.size = e.size * q; p.grow = (e.grow ?? 0) * q; p.max = e.life * (0.65 + Math.random() * 0.7); p.life = 0; p.drag = e.drag ?? 0; p.gravity = e.gravity ?? 0;
      const w = e.power ?? 1;
      p.r = e.color.r * w; p.g = e.color.g * w; p.b = e.color.b * w; p.seed = Math.random() * 0.998;
    }
  }

  update(dt: number): void {
    let n = 0;
    const A = this.a.array as Float32Array, B = this.b.array as Float32Array, C = this.c.array as Float32Array;
    for (const p of this.list) {
      if (!p.on) continue;
      p.life += dt;
      if (p.life >= p.max) { p.on = false; continue; }
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.size += p.grow * dt;
      const o = n++ * 4;
      A[o] = p.x; A[o + 1] = p.y; A[o + 2] = p.z; A[o + 3] = p.size;
      B[o] = p.vx; B[o + 1] = p.vy; B[o + 2] = p.vz; B[o + 3] = p.kind + p.seed;
      C[o] = p.r; C[o + 1] = p.g; C[o + 2] = p.b; C[o + 3] = p.life / p.max;
    }
    this.mesh.geometry.instanceCount = n;
    for (const q of [this.a, this.b, this.c]) { q.clearUpdateRanges(); q.addUpdateRange(0, n * 4); q.needsUpdate = true; }
  }
  clear(): void { for (const p of this.list) p.on = false; }
}
