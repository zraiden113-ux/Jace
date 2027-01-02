import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, Mesh, MeshStandardMaterial, RepeatWrapping, ShaderMaterial, SRGBColorSpace, type WebGLProgramParametersWithUniforms } from 'three';
import { newFrame, PAD_HALF_WIDTH, PAD_LENGTH, type Track } from '../../sim/track';
import { mod } from '../../sim/math';
import { NOISE } from './noise';
import type { RoadLook } from './themes';

const DECK = 14;
const CHUNK = 42;

/** Patrocinadores de mentira nos muros. */
const ADS = ['CALDO DE CANA 98', 'TAPIOCA SÔNICA', 'PÃO DE QUEIJO TURBO', 'JACE GP', 'GUARANÁ ÍON', 'OFICINA DO TONHO', 'PNEU PRA QUÊ', 'BORRACHARIA ORBITAL', 'AÇAÍ DE 5 LITROS', 'FUSÍVEL & FILHOS', 'RÁDIO MAGNÉTICA', 'PASTEL QUÂNTICO'];
function adTexture(look: RoadLook): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4096;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.font = 'italic 900 46px "Archivo Variable","Arial Black",sans-serif';
  g.textBaseline = 'middle';
  const w = c.width / ADS.length, colors = [[look.accent, '#0a0c10'], ['#f4f5f2', '#0a0c10'], ['#0c0f14', look.accent2], [look.accent2, '#0a0c10']];
  ADS.forEach((text, i) => {
    const [bg, fg] = colors[i % 4];
    g.fillStyle = bg;
    g.fillRect(i * w, 0, w, 64);
    g.fillStyle = fg;
    const m = g.measureText(text).width, k = Math.min(1, (w - 36) / m);
    g.save(); g.translate(i * w + w / 2, 34); g.scale(k, 1); g.textAlign = 'center'; g.fillText(text, 0, 0); g.restore();
  });
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** A pista inteira: piso, muros e estrutura, em pedaços para a câmera descartar o que não vê. */
export function buildRoad(track: Track, look: RoadLook, time: { value: number }): Group {
  const group = new Group(), N = track.count, F = newFrame();
  const uniforms = {
    uTime: time, uLine: { value: new Color(look.line) }, uAccent: { value: new Color(look.accent) }, uAccent2: { value: new Color(look.accent2) },
    uWet: { value: look.wet }, uPattern: { value: look.pattern }, uPower: { value: look.power }, uLength: { value: track.length }, uAds: { value: adTexture(look) },
  };
  const attach = (p: WebGLProgramParametersWithUniforms) => {
    Object.assign(p.uniforms, uniforms);
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aRoad; varying vec4 vRoad;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad=aRoad;');
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vRoad; uniform float uTime,uWet,uPower,uLength; uniform int uPattern; uniform vec3 uLine,uAccent,uAccent2; uniform sampler2D uAds;
      ${NOISE}
      float ln(float d,float h){ float w=max(fwidth(d),1e-4); return smoothstep(h+w,h-w,abs(d))*min(1.,h*2.2/w+.25); }`);
  };
  const deck = new MeshStandardMaterial({ color: look.base, roughness: look.rough, metalness: look.pattern === 3 ? 0.55 : look.pattern === 1 ? 0.3 : 0.05, side: DoubleSide });
  deck.onBeforeCompile = (p) => {
    attach(p);
    p.fragmentShader = p.fragmentShader
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float x=vRoad.x, s=vRoad.y, hw=vRoad.z, k=vRoad.w; vec2 q=vec2(x,s); float fw=length(fwidth(q)); float near=1.-smoothstep(.05,.5,fw);
        float grain=nv(q*9.)*.5+nv(q*31.)*.5; float big=nf(q*.11); vec3 emit=vec3(0.); float gloss=0.;
        diffuseColor.rgb*=.82+.36*big; diffuseColor.rgb*=mix(1.,.8+.4*grain,near);
        // Borracha deixada no traçado
        float rub=exp(-pow((x+sign(k)*-min(abs(k)*520.,hw*.45))/(hw*.3),2.)); diffuseColor.rgb*=1.-.28*rub*smoothstep(.2,.75,nf(vec2(x*1.4,s*.03)));
        if(uPattern==0){ float crack=smoothstep(.03,.0,abs(nf(q*.35)-.47)); diffuseColor.rgb*=1.-.22*crack*near; }
        if(uPattern==1){ vec2 h=q*.42; vec2 r=vec2(1.,1.732),o=r*.5; vec2 a=mod(h,r)-o,b=mod(h-o,r)-o; vec2 g=dot(a,a)<dot(b,b)?a:b; vec2 id=h-g; vec2 ag=abs(g); float e=max(dot(ag,normalize(r)),ag.x); float seam=smoothstep(.455,.49,e)*(1.-smoothstep(.1,.9,fw)); float tone=nh(id*3.7); diffuseColor.rgb*=.88+.24*tone; diffuseColor.rgb*=1.-.6*seam; gloss+=.16*(tone-.5); emit+=uAccent*step(.985,nh(id*1.3+2.))*.12*(.5+.5*sin(uTime*2.+id.y)); }
        if(uPattern==2){ float seam=max(ln(mod(s,9.)-4.5,.035),ln(mod(x+hw,hw*.6667)-hw*.3333,.03)); diffuseColor.rgb*=1.-.45*seam; diffuseColor.rgb*=.92+.16*nh(floor(vec2(s/9.,(x+hw)/(hw*.6667)))); }
        if(uPattern==3){ vec2 t=q*vec2(.5,.25); vec2 f=abs(fract(t)-.5); float seam=smoothstep(.478,.495,max(f.x,f.y)); diffuseColor.rgb*=1.-.6*seam; diffuseColor.rgb*=.85+.3*nh(floor(t)); vec2 riv=abs(fract(t)-.5)-.42; diffuseColor.rgb*=1.+.5*smoothstep(.03,.0,length(riv))*near; gloss-=.1*big; }
        // Pintura: bordas, faixas e zebras nas curvas
        float ax=abs(x), worn=.72+.28*smoothstep(.3,.6,nf(q*1.3));
        float paint=ln(ax-(hw-1.15),.09)*worn; paint=max(paint,ln(ax-hw*.3333,.06)*step(.5,fract(s/12.))*worn*.8);
        diffuseColor.rgb=mix(diffuseColor.rgb,uLine,paint*.85);
        float curb=smoothstep(.0035,.006,abs(k))*step(hw-.95,ax);
        vec3 zeb=mix(uLine,uAccent,step(.5,fract(s/5.))); diffuseColor.rgb=mix(diffuseColor.rgb,zeb*.85,curb);
        // Setas no lado de fora das curvas fechadas
        float turn=smoothstep(.0055,.0085,abs(k)); float side=-sign(k)*x; float az=mod(s+ (side-hw*.62)*1.1,9.)/9.; float lane=step(abs(side-hw*.62),hw*.16);
        float chev=lane*smoothstep(.0,.04,az)*smoothstep(.36,.32,az); diffuseColor.rgb=mix(diffuseColor.rgb,uAccent*.5,chev*turn*.55); emit+=uAccent*chev*turn*.55*(.55+.45*sin(uTime*7.-s*.35));
        // Filete aceso nas beiradas, com pulsos correndo
        float edge=ln(ax-(hw-.32),.1); float pulse=.55+1.5*pow(.5+.5*sin(s*.045-uTime*5.),12.); emit+=(x<0.?uAccent:uAccent2)*edge*uPower*pulse; diffuseColor.rgb*=1.-edge*.8;
        // Largada: xadrez e vagas
        float st=s>uLength*.5?s-uLength:s; if(st>-.2&&st<3.2){ vec2 c=floor(vec2(x,st)/.8); float ck=mod(c.x+c.y,2.); diffuseColor.rgb=mix(vec3(.02),vec3(.92),ck); }
        if(st<-2.&&st>-62.){ float gy=mod(-st-2.,7.5), row=floor((-st-2.)/7.5), lx=mod(row,2.)>.5?4.6:-4.6; float in1=step(abs(x-lx),1.7); float mark=in1*ln(gy-1.,.09)+ (ln(abs(x-lx)-1.7,.07))*step(gy,3.2)*step(1.,gy); diffuseColor.rgb=mix(diffuseColor.rgb,uLine,clamp(mark,0.,1.)*.9); }
        float pud=uWet*smoothstep(.42,.66,nf(q*.085+4.)+.12*nf(q*.5));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor+gloss-.1*rub+(grain-.5)*.14*near,.08,1.); roughnessFactor=mix(roughnessFactor,.045,pud); diffuseColor.rgb*=1.-.45*pud;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float e=.045; vec2 g=vec2(nv((q+vec2(e,0.))*14.)-nv(q*14.),nv((q+vec2(0.,e))*14.)-nv(q*14.)); vec3 dx=normalize(dFdx(vViewPosition)+1e-6),dy=normalize(dFdy(vViewPosition)+1e-6); normal=normalize(normal+(dx*g.x+dy*g.y)*.07*near*(1.-pud)); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance+=emit;');
  };
  const wall = new MeshStandardMaterial({ color: look.wall, roughness: 0.5, metalness: 0.35, side: DoubleSide });
  wall.onBeforeCompile = (p) => {
    attach(p);
    // aRoad do muro: lado, s, altura na peça (0 a 1) e a peça (0 face interna, 1 topo, 2 fora, 3 embaixo)
    p.fragmentShader = p.fragmentShader.replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float sd=vRoad.x, s=vRoad.y, v=vRoad.z, part=vRoad.w; vec3 emit=vec3(0.); vec3 ac=sd<0.?uAccent:uAccent2; float fw=fwidth(s);
        float near=1.-smoothstep(.3,2.5,fw);
        if(part<.5){ float seam=smoothstep(.06,.02,abs(fract(s/6.)-.5)*6.); diffuseColor.rgb*=1.-.5*seam*near; float ad=step(.28,v)*step(v,.8);
          float on=step(.5,fract(s/240.+(sd>0.?.25:0.))); vec2 uv=vec2(s*(sd<0.?1.:-1.)/66.,(v-.28)/.52); vec3 t=texture2D(uAds,vec2(uv.x,uv.y)).rgb; diffuseColor.rgb=mix(diffuseColor.rgb,t*.9,ad*on); emit+=t*ad*on*.2;
          diffuseColor.rgb*=.5+.5*smoothstep(0.,.25,v); float st=smoothstep(.9,.93,v)*smoothstep(.99,.96,v); emit+=ac*st*uPower*.8; }
        else if(part<1.5){ float d=step(.5,fract(s/3.)); diffuseColor.rgb*=.8+.2*d; }
        else if(part<2.5){ float rib=smoothstep(.1,.04,abs(fract(s/12.)-.5)); diffuseColor.rgb*=.7-.3*rib; float w=step(.42,v)*step(v,.5); emit+=ac*w*uPower*.55*(.35+.65*step(.2,fract(s/12.))); }
        else { float rib=smoothstep(.2,.12,abs(fract(s/12.)-.5)); diffuseColor.rgb*=.34+.3*rib; }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance+=emit;');
  };

  const H = 1.15;
  // Perfil do muro direito: [para fora, altura, v, peça]
  const profile: [number, number, number, number][] = [[0, 0, 0, 0], [0.12, H, 1, 0], [0.12, H, 0, 1], [0.62, H, 1, 1], [0.62, H, 0, 2], [0.95, 0.2, 0.45, 2], [0.5, -1.25, 1, 2], [0.5, -1.25, 0, 3]];
  for (let start = 0; start < N; start += CHUNK) {
    const rows = Math.min(CHUNK, N - start);
    const dp: number[] = [], dn: number[] = [], da: number[] = [], di: number[] = [], wp: number[] = [], wa: number[] = [], wi: number[] = [];
    for (let r = 0; r <= rows; r++) {
      const i = (start + r) % N, s = (start + r) * track.step;
      track.frame(i * track.step, F);
      const half = F.half, kap = track.kappa[i];
      const at = (x: number, y: number): [number, number, number] => [F.px + F.rx * x + F.ux * y, F.py + F.ry * x + F.uy * y, F.pz + F.rz * x + F.uz * y];
      for (let c = 0; c <= DECK; c++) {
        const x = (c / DECK * 2 - 1) * half;
        dp.push(...at(x, 0)); dn.push(F.ux, F.uy, F.uz); da.push(x, s, half, kap);
        if (r < rows && c < DECK) { const a = r * (DECK + 1) + c, b = a + DECK + 1; di.push(a, b, a + 1, b, b + 1, a + 1); }
      }
      const M = profile.length * 2;
      for (const side of [-1, 1]) for (const [o, y, v, part] of profile) { wp.push(...at(side * (half + o), y)); wa.push(side, s, v, part); }
      if (r < rows) for (let q = 0; q < 2; q++) for (let j = 0; j < profile.length - 1; j++) {
        if (profile[j][3] !== profile[j + 1][3]) continue;
        const a = r * M + q * profile.length + j, b = a + M;
        if (q) wi.push(a, a + 1, b, b, a + 1, b + 1); else wi.push(a, b, a + 1, b, b + 1, a + 1);
      }
      // Fundo ligando os dois lados
      if (r < rows) { const a = r * M + profile.length - 1, a2 = r * M + M - 1, b = a + M, b2 = a2 + M; wi.push(a, b, a2, b, b2, a2); }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(dp), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(dn), 3));
    g.setAttribute('aRoad', new BufferAttribute(new Float32Array(da), 4));
    g.setIndex(di);
    const w = new BufferGeometry();
    w.setAttribute('position', new BufferAttribute(new Float32Array(wp), 3));
    w.setAttribute('aRoad', new BufferAttribute(new Float32Array(wa), 4));
    w.setIndex(wi);
    w.computeVertexNormals();
    const a = new Mesh(g, deck), b = new Mesh(w, wall);
    a.receiveShadow = b.receiveShadow = true;
    b.castShadow = true;
    group.add(a, b);
  }

  // Turbinas no chão
  const pads = new ShaderMaterial({
    transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    uniforms: { uTime: time, uA: { value: new Color('#16d8ff') }, uB: { value: new Color('#eafcff') } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: /* glsl */ `varying vec2 vUv; uniform float uTime; uniform vec3 uA,uB;
      void main(){ vec2 p=vec2(abs(vUv.x*2.-1.),vUv.y); float z=fract(p.y*4.-p.x*.85-uTime*2.6); float w=fwidth(p.y*4.)*1.5; float ch=smoothstep(.0,.05+w,z)*smoothstep(.5,.45-w,z)*step(p.x,.84);
        float rim=smoothstep(.06,.0,abs(p.x-.93)); float end=smoothstep(0.,.08,p.y)*smoothstep(1.,.9,p.y); float run=.5+.9*pow(fract(p.y-uTime*1.3),2.);
        vec3 c=uA*(ch*1.7*run+rim*2.2+.16)+uB*ch*pow(run,3.)*.5; gl_FragColor=vec4(c*end,1.); }`,
  });
  for (const pad of track.pads) {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], rows = 6;
    for (let r = 0; r <= rows; r++) {
      track.frame(mod(pad.s + (r / rows) * PAD_LENGTH, track.length), F);
      for (const [k, u] of [[-1, 0], [1, 1]]) {
        const x = pad.x + k * PAD_HALF_WIDTH, y = 0.03;
        pos.push(F.px + F.rx * x + F.ux * y, F.py + F.ry * x + F.uy * y, F.pz + F.rz * x + F.uz * y);
        uv.push(u, r / rows);
      }
      if (r < rows) idx.push(r * 2, r * 2 + 2, r * 2 + 1, r * 2 + 1, r * 2 + 2, r * 2 + 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(idx);
    const m = new Mesh(g, pads);
    m.renderOrder = 1;
    group.add(m);
  }
  return group;
}
