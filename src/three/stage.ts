import { ACESFilmicToneMapping, Color, HalfFloatType, NoToneMapping, PCFShadowMap, PerspectiveCamera, Scene, ShaderMaterial, Vector2, WebGLRenderer, WebGLRenderTarget } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { damp } from '../sim/math';

export type Quality = 'low' | 'medium' | 'high';
interface Level { ratio: number; samples: number; shadow: number; car: number; rich: number; bloom: boolean }
export const LEVELS: Record<Quality, Level> = {
  low: { ratio: 1, samples: 2, shadow: 0, car: 0.4, rich: 0.4, bloom: false },
  medium: { ratio: 1, samples: 2, shadow: 1024, car: 0.5, rich: 0.75, bloom: true },
  high: { ratio: 1.5, samples: 4, shadow: 2048, car: 0.62, rich: 1, bloom: true },
};

/** Última passada: borrão de velocidade, aberração, vinheta, clarão e a conversão para a tela. */
class LensPass extends Pass {
  readonly material = new ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { tDiffuse: { value: null }, uBlur: { value: 0 }, uShift: { value: 0 }, uFlash: { value: new Color(0, 0, 0) }, uCenter: { value: new Vector2(0.5, 0.56) }, toneMappingExposure: { value: 1 }, uTime: { value: 0 }, uFade: { value: 0 }, uVignette: { value: 0.32 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: /* glsl */ `#define OWN_TONE
      #include <common>
      uniform sampler2D tDiffuse; uniform float uBlur,uShift,uTime,uFade,uVignette; uniform vec3 uFlash; uniform vec2 uCenter; varying vec2 vUv;
      uniform float toneMappingExposure;
      vec3 rrt(vec3 v){ vec3 a=v*(v+.0245786)-.000090537; vec3 b=v*(.983729*v+.4329510)+.238081; return a/b; }
      vec3 aces(vec3 c){ const mat3 A=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777); const mat3 B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); c*=toneMappingExposure/.6; return clamp(B*rrt(A*c),0.,1.); }
      float r1(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+uTime)*43758.5453); }
      void main(){
        vec2 d=vUv-uCenter; float e=dot(d,d); vec3 c;
        float amt=uBlur*smoothstep(.02,.42,e);
        if(amt>.0008){ c=vec3(0.); float j=r1(vUv)*.9, w=0.; for(int i=0;i<9;i++){ float t=(float(i)+j)/9.; c+=min(texture2D(tDiffuse,vUv-d*amt*t).rgb,vec3(12.)); w+=1.; } c/=w; } else c=texture2D(tDiffuse,vUv).rgb;
        float sh=uShift*(.15+e*1.6); if(sh>.0004){ c.r=mix(c.r,texture2D(tDiffuse,vUv+d*sh).r,.85); c.b=mix(c.b,texture2D(tDiffuse,vUv-d*sh).b,.85); }
        if(!(c.r>=0.&&c.g>=0.&&c.b>=0.)) c=vec3(0.); c=min(c,vec3(60.)); c*=1.-uVignette*smoothstep(.12,.62,e); c+=uFlash;
        c=aces(c); c=mix(c,vec3(0.),uFade);
        c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c)); c+=(r1(vUv+.37)-.5)/255.;
        gl_FragColor=vec4(c,1.); }`,
  });
  private readonly quad = new FullScreenQuad(this.material);
  render(renderer: WebGLRenderer, _write: WebGLRenderTarget, read: WebGLRenderTarget): void {
    this.material.uniforms.tDiffuse.value = read.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : _write);
    this.quad.render(renderer);
  }
}

/** Placa de vídeo, câmera e pós-processamento. Uma só para o jogo inteiro. */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly camera = new PerspectiveCamera(62, 1, 0.25, 14000);
  quality: Quality = 'high';
  scene = new Scene();
  exposure = 1;
  bloomPower = 0.5;
  /** Alvos do efeito de velocidade; a tela chega neles aos poucos. */
  blur = 0;
  shift = 0;
  fade = 0;
  readonly flash = new Color(0, 0, 0);
  private composer!: EffectComposer;
  private pass!: RenderPass;
  private bloom!: UnrealBloomPass;
  private lens!: LensPass;
  private scale = 1;
  private slow = 0;
  private mean = 1 / 60;
  private before = 0;
  private gaveUp = false;
  private fast = 0;
  private w = 1;
  private h = 1;
  auto = true;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.setQuality('high');
    void ACESFilmicToneMapping;
  }

  get level(): Level { return LEVELS[this.quality]; }

  setQuality(q: Quality): void {
    this.quality = q;
    this.scale = 1;
    this.gaveUp = false;
    this.composer?.dispose();
    this.bloom?.dispose();
    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: this.level.samples });
    this.composer = new EffectComposer(this.renderer, target);
    this.pass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.pass);
    this.bloom = new UnrealBloomPass(new Vector2(1, 1), 0.5, 0.62, 1.0);
    // Teto do que cada ponto espalha: sem ele o sol e as explosões lavam a tela de branco.
    this.bloom.materialHighPassFilter.fragmentShader = this.bloom.materialHighPassFilter.fragmentShader.replace(/gl_FragColor\s*=\s*mix\(\s*outputColor,\s*texel,\s*alpha\s*\);/, 'vec4 lit = mix(outputColor, texel, alpha); gl_FragColor = vec4(lit.rgb * min(1., 1.7 / max(max(lit.r, lit.g), max(lit.b, 1e-4))), lit.a);');
    this.bloom.enabled = this.level.bloom;
    this.composer.addPass(this.bloom);
    this.composer.addPass((this.lens = new LensPass()));
    this.resize(this.w, this.h);
  }

  resize(w: number, h: number): void {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    const ratio = Math.min(window.devicePixelRatio || 1, this.level.ratio) * this.scale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.w, this.h, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(this.w, this.h);
    this.camera.aspect = this.w / this.h;
    this.camera.updateProjectionMatrix();
  }

  render(dt: number, time: number): void {
    const u = this.lens.material.uniforms;
    u.uBlur.value = damp(u.uBlur.value, this.blur, 6, dt);
    u.uShift.value = damp(u.uShift.value, this.shift, 7, dt);
    u.uFade.value = this.fade;
    u.uTime.value = time % 10;
    u.toneMappingExposure.value = this.exposure;
    (u.uFlash.value as Color).copy(this.flash);
    this.flash.multiplyScalar(Math.exp(-dt * 7));
    this.bloom.strength = this.bloomPower;
    this.pass.scene = this.scene;
    this.composer.render(dt);
    if (this.auto) this.pace(dt);
  }

  /**
   * Abaixa a nitidez quando a placa não dá conta, e devolve quando sobra. Se baixar não acelera nada, o limite é outro
   * (bateria, navegador, monitor): devolve a nitidez e para de tentar.
   */
  private pace(dt: number): void {
    if (dt > 0.1 || this.gaveUp) return;
    this.mean += (dt - this.mean) * 0.03;
    if (dt > 1 / 48) { this.slow += dt; this.fast = 0; } else { this.fast += dt; this.slow = Math.max(0, this.slow - dt * 0.5); }
    if (this.slow > 1.6 && this.scale > 0.55) {
      if (this.scale === 1) this.before = this.mean;
      else if (this.scale < 0.8 && this.mean > this.before * 0.92) { this.gaveUp = true; this.scale = 1; this.resize(this.w, this.h); return; }
      this.scale = Math.max(0.55, this.scale - 0.12); this.slow = 0; this.resize(this.w, this.h);
    } else if (this.fast > 14 && this.scale < 1) { this.scale = Math.min(1, this.scale + 0.12); this.fast = 0; this.resize(this.w, this.h); }
  }
}
