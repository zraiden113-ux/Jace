import { Color, DirectionalLight, FogExp2, HemisphereLight, Mesh, Scene, Vector3, type Material, type Object3D, type Texture } from 'three';
import type { Track } from '../../sim/track';
import { CIRCUITS, trackOf, type Circuit } from '../../sim/tracks';
import { Boxes } from '../props';
import type { Stage } from '../stage';
import { makeAmbient } from './ambient';
import { buildRoad } from './road';
import { buildScenery, type Scene as Scenery } from './scenery';
import { makeSky, skyEnvironment } from './sky';
import { THEMES, type Theme } from './themes';

export function disposeTree(root: Object3D): void {
  root.traverse((o) => {
    const m = o as Mesh;
    m.geometry?.dispose();
    for (const q of ([] as Material[]).concat((m.material as Material | Material[]) ?? [])) {
      for (const v of Object.values(q)) if (v && (v as Texture).isTexture) (v as Texture).dispose();
      q.dispose();
    }
    (o as { dispose?: () => void }).dispose?.();
  });
}

/** Um circuito inteiro na cena: pista, céu, cenário, luz e clima. */
export class World {
  readonly scene = new Scene();
  readonly circuit: Circuit;
  readonly track: Track;
  readonly theme: Theme;
  readonly boxes: Boxes;
  readonly sun: DirectionalLight;
  private readonly sky;
  private readonly env: Texture;
  private readonly scenery: Scenery;
  private readonly weather;
  private readonly time = { value: 0 };
  private readonly dir = new Vector3();
  private readonly right = new Vector3();
  private readonly up = new Vector3();

  constructor(index: number, stage: Stage) {
    this.circuit = CIRCUITS[index];
    this.track = trackOf(index);
    const th = (this.theme = THEMES[this.circuit.id]), { scene } = this, level = stage.level;
    this.sky = makeSky(th.sky);
    this.env = skyEnvironment(stage.renderer, th.sky);
    scene.environment = this.env;
    scene.environmentIntensity = th.env;
    scene.fog = new FogExp2(new Color(th.fog), th.fogDensity);
    this.sun = new DirectionalLight(th.light, th.lightPower);
    this.dir.set(...th.sky.sun).normalize();
    if (this.dir.y < 0.35) { this.dir.y = 0.35; this.dir.normalize(); }
    this.right.set(0, 1, 0).cross(this.dir).normalize();
    this.up.copy(this.dir).cross(this.right);
    if (level.shadow) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(level.shadow, level.shadow);
      const c = this.sun.shadow.camera;
      c.left = c.bottom = -64; c.right = c.top = 64; c.near = 1; c.far = 560;
      this.sun.shadow.normalBias = 0.14;
      this.sun.shadow.bias = -0.0006;
    }
    this.scenery = buildScenery(this.track, this.circuit, th, this.time, level.rich);
    this.boxes = new Boxes(this.track);
    this.weather = makeAmbient(th.ambient);
    scene.add(this.sky, this.sun, this.sun.target, new HemisphereLight(th.hemi[0], th.hemi[1], th.hemi[2]), buildRoad(this.track, th.road, this.time), this.scenery.group, this.boxes.group);
    if (this.weather) scene.add(this.weather.object);
    stage.exposure = th.exposure;
    stage.bloomPower = th.bloom;
  }

  ready(i: number): boolean { void i; return true; }

  update(time: number, dt: number, camera: Vector3, velocity: Vector3, focus: Vector3, ready: (i: number) => boolean = this.ready): void {
    this.time.value = time;
    this.sky.material.uniforms.uTime.value = time;
    this.sky.position.copy(camera);
    this.weather?.update(camera, velocity, time);
    for (const f of this.scenery.tick) f(time, dt);
    this.boxes.update(ready, time, dt);
    // A sombra anda em passos de um texel, para as bordas não ferverem.
    const texel = 128 / (this.sun.shadow.mapSize.x || 1024), a = Math.round(focus.dot(this.right) / texel) * texel, b = Math.round(focus.dot(this.up) / texel) * texel, c = focus.dot(this.dir);
    const t = this.sun.target.position.set(0, 0, 0).addScaledVector(this.right, a).addScaledVector(this.up, b).addScaledVector(this.dir, c);
    this.sun.position.copy(t).addScaledVector(this.dir, 280);
  }

  dispose(): void {
    this.env.dispose();
    disposeTree(this.scene);
    this.sun.shadow.map?.dispose();
  }
}
