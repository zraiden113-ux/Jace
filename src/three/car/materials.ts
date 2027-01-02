import { CanvasTexture, Color, DoubleSide, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, SRGBColorSpace, Vector4, type Material, type WebGLProgramParametersWithUniforms } from 'three';
import { GLOWS, PAINTS, POD_COLORS, type Look } from '../../game/look';
import type { BodyInfo } from './body';

const HEAD = /* glsl */ `
varying vec3 vObj; varying vec3 vObjN;
uniform vec3 uAccent; uniform int uLivery; uniform int uFinish; uniform vec4 uDims; uniform sampler2D uNumber; uniform vec3 uBase;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float aa(float d){ float w=max(fwidth(d),1e-5); return smoothstep(w,-w,d); }
float band(float v,float c,float h){ return aa(abs(v-c)-h); }
// f: -1 atrás, 1 na frente. s: altura entre a soleira e a cintura.
float liveryMask(vec3 p, vec3 n){
  float L=uDims.x, W=uDims.y, f=-p.z/L, ax=abs(p.x), top=smoothstep(.35,.6,n.y), side=1.-top;
  float s=(p.y-.28)/(uDims.w-.28);
  if(uLivery==1) return (aa(abs(ax-.17)-.105)+aa(abs(ax-.305)-.012))*step(.12,abs(n.y)+abs(n.z)*.9)*step(ax,.34);
  if(uLivery==2){ float y=.60+.12*f; return (band(s,y,.085)+band(s,y-.15,.018))*side*step(.3,abs(n.x)); }
  if(uLivery==3){ float y=uDims.w-.05-.34*smoothstep(.45,1.02,f)*(1.-smoothstep(.0,.55,ax/W)); return aa(p.y-y); }
  if(uLivery==4) return aa(uDims.z-.13-p.y+.0*ax);
  if(uLivery==5) return smoothstep(.75,-.75,f+.25*(s-.5));
  if(uLivery==6){ float d=f*1.5+s*.55-.1; return aa(d)*1.+band(d,.14,.035)+band(d,.24,.015); }
  if(uLivery==7){ vec2 q=(abs(n.x)>.6?vec2(p.z,p.y):vec2(p.z,p.x))*9.; vec2 r=vec2(1,1.732),h=r*.5; vec2 a=mod(q,r)-h,b=mod(q-h,r)-h; vec2 g=dot(a,a)<dot(b,b)?a:b; vec2 id=q-g; vec2 ag=abs(g); float d=max(dot(ag,normalize(r)),ag.x); float k=h21(floor(id*3.1)); return aa(d-.45)*step(k,smoothstep(.55,-.9,f)); }
  if(uLivery==8){ vec2 q=(abs(n.x)>.6?vec2(p.z,p.y):vec2(p.z,p.x))*2.4; float v=vn(q)+.5*vn(q*2.3+7.); return aa(.78-v); }
  if(uLivery==9){ float y=abs(n.x)>.5?s-.45:(ax/W-.5)*1.1; float e=.9-.62*(.5+.5*sin(y*17.+sin(y*7.)*2.))-.35*vn(vec2(y*9.,1.)); return aa(e-.15-f*1.1); }
  if(uLivery==10){ vec2 q=floor((abs(n.x)>.6?vec2(p.z,p.y):vec2(p.z,p.x))*7.); float c=mod(q.x+q.y,2.); return c*aa(f+.38); }
  if(uLivery==11){ float y=p.y-uDims.w*.78-.12*f; return band(y,.0,.055)+band(y,-.17,.055); }
  if(uLivery==13){ float z=f*5.+s*1.2; float zig=abs(fract(z)-.5)*2.; float y=(abs(n.x)>.5?s-.5:ax/W-.5)+.22*(zig-.5); return aa(abs(y)-.07*(1.1-f*.6)); }
  if(uLivery==14){ float y=(abs(n.x)>.5?s:1.+(1.-ax/W)*.8); float v=y*3.2+sin(f*6.)*.55; return aa(abs(fract(v)-.5)-.16*smoothstep(-1.,1.,-f+.4)); }
  return 0.;
}
vec3 hue(vec3 c,float a){ const vec3 k=vec3(.57735); float q=cos(a); return c*q+cross(k,c)*sin(a)+k*dot(k,c)*(1.-q); }
`;

function numberTexture(n: number): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.beginPath(); g.arc(128, 128, 120, 0, 7); g.fill();
  g.lineWidth = 9; g.strokeStyle = '#0b0d10'; g.beginPath(); g.arc(128, 128, 108, 0, 7); g.stroke();
  g.fillStyle = '#0b0d10';
  g.font = `italic 900 ${n > 9 ? 138 : 168}px "Archivo Variable", "Arial Black", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), n > 9 ? 122 : 124, 138);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Pintura em camadas: base, desenho, flocos e verniz. Tudo por conta, sem textura, para ficar nítido de perto. */
export function paintMaterial(look: Look, info: BodyInfo): MeshPhysicalMaterial {
  const base = new Color(PAINTS[look.paint][1]), accent = new Color(PAINTS[look.accent][1]), f = look.finish, s = info.shape;
  const m = new MeshPhysicalMaterial({
    color: 0xffffff, side: DoubleSide,
    metalness: [0.0, 0.62, 0.35, 0.5, 0.05, 1, 0.1, 0.75][f], roughness: [0.34, 0.36, 0.3, 0.42, 0.68, 0.07, 0.4, 0.3][f],
    clearcoat: [1, 1, 1, 0.12, 0, 0.3, 1, 1][f], clearcoatRoughness: [0.03, 0.03, 0.03, 0.4, 0.5, 0.02, 0.05, 0.03][f],
    iridescence: f === 2 ? 0.75 : 0, iridescenceIOR: 1.6, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 420,
  });
  const uniforms = {
    uBase: { value: base }, uAccent: { value: accent }, uLivery: { value: look.livery }, uFinish: { value: f },
    uDims: { value: new Vector4(s.L, s.W, s.H, info.beltY(0)) }, uNumber: { value: look.livery === 12 ? numberTexture(look.number) : null },
  };
  m.userData.dispose = () => uniforms.uNumber.value?.dispose();
  m.onBeforeCompile = (p: WebGLProgramParametersWithUniforms) => {
    Object.assign(p.uniforms, uniforms);
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj; varying vec3 vObjN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position; vObjN=normal;');
    p.fragmentShader = p.fragmentShader
      .replace('#include <common>', '#include <common>\n' + HEAD)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec3 on=normalize(vObjN); vec3 coat=uBase;
        if(uFinish==6){ vec2 q=(abs(on.x)>.6?vObj.zy:vObj.zx)*62.; vec2 c=floor(q); float tw=mod(c.x+c.y*1.,4.); vec2 k=fract(q); float w=tw<2.?k.x:k.y; float fade=1.-smoothstep(.25,.9,length(fwidth(q))); coat=mix(uBase*.14+.012, mix(vec3(.012),uBase*.3+.05,smoothstep(0.,1.,w*(1.-w)*4.)*(tw<2.?1.:.45)), fade); }
        coat=mix(coat,uAccent,clamp(liveryMask(vObj,on),0.,1.));
        if(uLivery==11){ float y=vObj.y-uDims.w*.78-.12*(-vObj.z/uDims.x); coat=mix(coat,vec3(.0,.03,.22),band(y,-.17,.055)); }
        if(uLivery==12){
          vec2 uv=vec2(0.); float ok=0.;
          if(abs(on.x)>.55){ uv=vec2(vObj.z*-sign(vObj.x)-.1*sign(vObj.x)*-1., vObj.y-(uDims.w*.5+.16))/.46+.5; ok=1.; }
          else if(on.y>.7 && -vObj.z>uDims.x*.3){ uv=vec2(vObj.x,-vObj.z-uDims.x*.62)/.5+.5; ok=1.; }
          if(ok>.5 && uv.x>0. && uv.x<1. && uv.y>0. && uv.y<1.){ vec4 t=texture2D(uNumber,uv); coat=mix(coat,t.rgb,t.a); }
        }
        diffuseColor.rgb*=coat;`)
      // Contra o sol o verniz brilha, mas nunca vira uma mancha branca em cima do carro.
      .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
        { float a=max(max(clearcoatSpecularDirect.r,clearcoatSpecularDirect.g),clearcoatSpecularDirect.b); clearcoatSpecularDirect*=.5/(.5+a);
          float b=max(max(reflectedLight.directSpecular.r,reflectedLight.directSpecular.g),reflectedLight.directSpecular.b); reflectedLight.directSpecular*=.5/(.5+b); }`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        if(uFinish==1||uFinish==2||uFinish==7){ vec3 q=vObj*420.; float fade=1.-smoothstep(.3,1.2,length(fwidth(q))); normal=normalize(normal+(h33(floor(q))-.5)*.34*fade); }
        if(uFinish==7){ float fr=1.-abs(dot(normalize(vViewPosition),normal)); diffuseColor.rgb=mix(diffuseColor.rgb,hue(diffuseColor.rgb,2.4),smoothstep(.1,.85,fr)); }`);
  };
  m.customProgramCacheKey = () => 'paint';
  return m;
}

const shared = new Map<string, Material>();
function once<T extends Material>(key: string, make: () => T): T {
  let m = shared.get(key);
  if (!m) shared.set(key, (m = make()));
  return m as T;
}
const std = (key: string, color: string, metalness: number, roughness: number) => once(key, () => new MeshStandardMaterial({ color, metalness, roughness, side: DoubleSide }));
/** Cor acima de 1 passa do limiar do brilho e espalha luz na tela. */
const lit = (key: string, color: string, power: number) => once(key + color + power, () => { const m = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: DoubleSide }); return m; });

export function materialsFor(look: Look, info: BodyInfo) {
  const paint = paintMaterial(look, info), glow = new Color(GLOWS[look.glow][1]);
  const rim = POD_COLORS[look.podColor][1] || PAINTS[look.paint][1], tint = look.tint;
  const grille = once('mesh', () => {
    const m = new MeshStandardMaterial({ color: '#1a1c1f', metalness: 0.7, roughness: 0.42, side: DoubleSide });
    m.onBeforeCompile = (p) => {
      p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position;');
      p.fragmentShader = p.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <color_fragment>', `#include <color_fragment>
        { vec2 q=vObj.xy*26.; vec2 r=vec2(1.,1.732),h=r*.5; vec2 a=mod(q,r)-h,b=mod(q-h,r)-h; vec2 g=abs(dot(a,a)<dot(b,b)?a:b); float d=max(dot(g,normalize(r)),g.x); float fade=1.-smoothstep(.2,.8,length(fwidth(q))); diffuseColor.rgb*=mix(.35,mix(.03,1.6,smoothstep(.36,.44,d)),fade); }`);
    };
    return m;
  });
  const glass = once('glass' + tint, () => new MeshPhysicalMaterial({
    color: ['#8fa3a8', '#14181b', '#050607', '#7a4710', '#123a66', '#9fb2c4'][tint], transparent: true, opacity: [0.34, 0.72, 0.95, 0.62, 0.66, 0.97][tint],
    metalness: tint === 5 ? 1 : 0, roughness: tint === 5 ? 0.05 : 0.02, envMapIntensity: 1.25, side: DoubleSide, depthWrite: true,
  }));
  const lens = (key: string, color: string, opacity: number) => once(key, () => new MeshPhysicalMaterial({ color, transparent: true, opacity, roughness: 0.04, metalness: 0, clearcoat: 1, depthWrite: false, side: DoubleSide }));
  const brake = new MeshBasicMaterial({ color: new Color('#ff1410').multiplyScalar(1.7), side: DoubleSide });
  const glowMat = new MeshBasicMaterial({ color: glow.clone().multiplyScalar(2.1), side: DoubleSide });
  const accent = new MeshPhysicalMaterial({ color: PAINTS[look.accent][1], roughness: 0.35, clearcoat: 1, side: DoubleSide });
  return {
    own: [paint, brake, glowMat, accent], brake, glowMat,
    of: {
      paint, accent, glass, mesh: grille, red: brake, glow: glowMat,
      trim: std('trim', '#17191c', 0.1, 0.72), dark: std('dark', '#07080a', 0.3, 0.5), chrome: std('chrome', '#dfe4e8', 1, 0.09), metal: std('metal', '#4b5158', 0.9, 0.34),
      rim: once('rim' + rim, () => new MeshPhysicalMaterial({ color: rim, metalness: look.podColor === 4 ? 0.1 : 0.88, roughness: 0.24, clearcoat: 0.6, side: DoubleSide })),
      carbon: once('carbon', () => new MeshPhysicalMaterial({ color: '#111317', metalness: 0.35, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.08, side: DoubleSide })),
      lamp: std('lamp', '#2a2e33', 0.85, 0.28), white: lit('white', '#f3f7ff', 2.6), amber: lit('amber', '#ffb340', 2.4), lens: lens('lens', '#dfe8ee', 0.16), redLens: lens('redLens', '#a30a0c', 0.42),
      seat: std('seat', '#23262b', 0, 0.85), wood: std('wood', '#b98a52', 0, 0.7), helmet: once('helmet' + look.accent, () => new MeshPhysicalMaterial({ color: PAINTS[look.accent === 5 ? 0 : look.accent][1], roughness: 0.25, clearcoat: 1 })),
      plate: std('plate', '#e9ecee', 0, 0.5), plateBand: std('plateBand', '#0d3fa6', 0, 0.5),
      flameCore: std('flameCore', '#050505', 0.2, 0.8),
    } as Record<string, Material>,
  };
}
