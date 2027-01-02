import { BackSide, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3, type Texture, type WebGLRenderer } from 'three';
import { NOISE } from './noise';
import type { SkyLook } from './themes';

export function makeSky(look: SkyLook): Mesh<SphereGeometry, ShaderMaterial> {
  const c = (v: string) => ({ value: new Color(v) });
  const material = new ShaderMaterial({
    side: BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: {
      uTop: c(look.top), uMid: c(look.mid), uHorizon: c(look.horizon), uGround: c(look.ground), uSunColor: c(look.sunColor), uCloud: c(look.cloudColor),
      uSun: { value: new Vector3(...look.sun).normalize() }, uSunSize: { value: look.sunSize }, uDisc: { value: 2.2 }, uGlow: { value: look.glow }, uStars: { value: look.stars },
      uClouds: { value: look.clouds }, uAurora: { value: look.aurora }, uNebula: { value: look.nebula }, uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir; uniform vec3 uTop,uMid,uHorizon,uGround,uSunColor,uCloud,uSun; uniform float uDisc,uSunSize,uGlow,uStars,uClouds,uAurora,uNebula,uTime;
      ${NOISE}
      float sh(vec3 p){ p=fract(p*vec3(.1031,.11369,.13787)); p+=dot(p,p.yzx+19.19); return fract((p.x+p.y)*p.z); }
      float stars(vec3 d,float k){ vec3 p=d*k; vec3 i=floor(p); float r=sh(i); vec3 o=vec3(sh(i+3.1),sh(i+7.7),sh(i+1.3))*.6+.2; float m=length(fract(p)-o); return step(.965,r)*smoothstep(.16,.0,m)*(.35+.65*sh(i+9.))*(.75+.25*sin(uTime*(1.+4.*r)+r*90.)); }
      void main(){
        vec3 d=normalize(vDir); float y=d.y;
        vec3 col=mix(uHorizon,uMid,smoothstep(0.,.28,y)); col=mix(col,uTop,smoothstep(.2,.85,y)); col=mix(col,uGround,smoothstep(.0,-.16,y));
        float s=max(dot(d,uSun),0.);
        col+=uSunColor*(pow(s,6.)*.2+pow(s,48.)*.3)*uGlow;
        if(uNebula>0.){ vec2 q=vec2(atan(d.z,d.x)*1.6,d.y*2.6); float n=nf(q*1.7+3.); float band=exp(-pow((d.y*.8+d.x*.35-.12),2.)*9.); float m=pow(n,2.)*band; col+=uNebula*(vec3(.16,.2,.55)*m*1.5+vec3(.62,.2,.42)*pow(nf(q*3.1+11.),3.)*band*1.3+vec3(.95,.8,.6)*pow(n*band,5.)*2.); }
        if(uStars>0.){ float st=stars(d,90.)+stars(d.yzx,170.)*.7+stars(d.zxy,300.)*.5; col+=vec3(.9,.95,1.)*st*uStars*1.6*smoothstep(-.05,.18,y+uNebula); }
        if(uAurora>0.&&y>.02){ vec2 q=d.xz/(y+.32); float a=0.; for(int i=0;i<3;i++){ float f=float(i); float w=q.x*1.1+f*.9+sin(q.y*.9+f*2.+uTime*.06)*.9+nv(q*1.4+uTime*.03)*.8; a+=pow(1.-abs(fract(w*.34)-.5)*2.,7.)*(.5+.5*nv(vec2(q.y*5.+f*7.,uTime*.25+w*3.))); } float v=smoothstep(.02,.2,y)*smoothstep(.95,.3,y); col+=uAurora*v*a*mix(vec3(.06,.95,.55),vec3(.42,.2,.95),smoothstep(.18,.62,y+.1*a))*1.15; }
        if(uClouds>0.&&y>-.02){ vec2 q=d.xz/(y+.13)*.55+uTime*.0035; float n=nf(q*1.4)+.35*nf(q*4.2+5.); float m=smoothstep(.74-.3*uClouds,1.05-.2*uClouds,n)*smoothstep(-.01,.12,y); float lit=.72+.5*(nf(q*1.4+uSun.xz*.09)-n*.62); vec3 cc=uCloud*(.62+lit*.55)+uSunColor*pow(s,10.)*.5*uGlow; col=mix(col,cc,m*min(1.,uClouds*1.25)); }
        col=mix(col,uSunColor*uDisc,smoothstep(uSunSize,uSunSize+.00035,dot(d,uSun)));
        gl_FragColor=vec4(col,1.);
      }`,
  });
  const sky = new Mesh(new SphereGeometry(1, 48, 32), material);
  sky.scale.setScalar(100);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  return sky;
}

/** Reflexos dos carros: o próprio céu do circuito. */
export function skyEnvironment(renderer: WebGLRenderer, look: SkyLook): Texture {
  const scene = new Scene(), sky = makeSky({ ...look, stars: look.stars * 0.5 });
  scene.add(sky);
  const gen = new PMREMGenerator(renderer), t = gen.fromScene(scene, 0.008, 0.1, 500).texture;
  gen.dispose();
  sky.geometry.dispose();
  sky.material.dispose();
  return t;
}
