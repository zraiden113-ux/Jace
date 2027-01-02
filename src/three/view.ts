import { CanvasTexture, Color, Matrix4, Quaternion, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, type Group, type Mesh } from 'three';
import { FLAMES, GLOWS, type Look } from '../game/look';
import { driftLevel, speedOf, type Body } from '../sim/car';
import { clamp, clamp01, damp, lerp, smoothstep } from '../sim/math';
import { DT, type Race, type RaceEvent, type Racer } from '../sim/race';
import { newFrame } from '../sim/track';
import { CarModel, HOVER } from './car/car';
import { DRIFT_COLORS, Fx, shieldMesh, Trail } from './fx';
import { mineModel, missileModel } from './props';
import type { Stage } from './stage';
import { World } from './world/world';

interface Past { s: number; x: number; h: number; psi: number }
interface Unit {
  racer: Racer; car: CarModel; past: Past; bubble: ReturnType<typeof shieldMesh>; trails: Trail[]; tag: Sprite | null;
  /** Inclinações que só existem no desenho. */
  roll: number; pitch: number; lean: number; spin: number; lastV: number; flash: number; shieldSize: number;
  at: Vector3; up: Vector3; fwd: Vector3; right: Vector3; vel: Vector3; back: Vector3; speed: number;
}
/** O que o som precisa saber do quadro. */
export interface Heard { event(e: RaceEvent, near: number, me: boolean): void }

function nameTag(name: string, color: string): Sprite {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = 512; c.height = 96;
  g.font = 'italic 800 52px "Archivo Variable",sans-serif';
  const w = Math.min(480, g.measureText(name).width + 50), x = (512 - w) / 2;
  g.fillStyle = 'rgba(7,18,22,.72)'; g.beginPath(); g.moveTo(x + 18, 12); g.lineTo(x + w, 12); g.lineTo(x + w - 18, 84); g.lineTo(x, 84); g.fill();
  g.fillStyle = color; g.fillRect(x + 4, 78, w - 26, 6);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, 256, 46, w - 40);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  const s = new Sprite(new SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  s.renderOrder = 20;
  return s;
}

const M = new Matrix4(), Q = new Quaternion(), Y = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0), ZN = new Vector3(0, 0, 1);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Desenha uma corrida: carros, tiros, efeitos e câmera. Não decide nada, só mostra. */
export class RaceView {
  readonly fx: Fx;
  readonly units: Unit[];
  /** Assento que a câmera segue. */
  follow: number;
  lookBack = false;
  shakeLevel = 1;
  heard: Heard | null = null;
  private readonly shots = new Map<number, { obj: Group; tick?: (t: number) => void; kind: string; at: Vector3; up: Vector3 }>();
  private readonly f = newFrame();
  private readonly g = newFrame();
  private readonly ahead = newFrame();
  private readonly behind = newFrame();
  private readonly spot = new Vector3();
  private clock = 0;
  private shake = 0;
  private camX = 0;
  private camYaw = 0;
  private camDist = 7;
  private camFov = 62;
  private camHeave = 0;
  private fresh = true;
  private finishOrbit = 0;
  private readonly vel = new Vector3();

  constructor(readonly stage: Stage, readonly world: World, readonly race: Race, looks: Map<number, Look>, me: number, tags: boolean) {
    this.follow = me;
    this.fx = new Fx(stage.quality === 'low' ? 0 : 3);
    world.scene.add(this.fx.group);
    this.units = race.racers.map((racer) => {
      const look = looks.get(racer.seat)!, car = new CarModel(look, stage.level.car, !!stage.level.shadow), glow = new Color(GLOWS[look.glow][1]);
      const bubble = shieldMesh(), i = car.info.shape;
      // W e L são meias medidas; os foguetes laterais passam da lataria e também ficam dentro.
      const wide = Math.max(i.W, ...car.info.pods.map((p) => p.x + p.r * 1.7));
      bubble.position.y = 0.62;
      bubble.userData.size = [wide * 1.1 + 0.22, i.H - 0.62 + 0.42, i.L * 1.1 + 0.3];
      car.add(bubble);
      const trails = [0, 1].map(() => new Trail(new Color(FLAMES[look.flame][1]).multiplyScalar(1.6), 26));
      for (const t of trails) world.scene.add(t.mesh);
      const tag = tags && racer.seat !== me ? nameTag(racer.name, '#' + glow.getHexString()) : null;
      if (tag) world.scene.add(tag);
      world.scene.add(car);
      const b = racer.body;
      return { racer, car, past: { s: b.s, x: b.x, h: b.h, psi: b.psi }, bubble, trails, tag, roll: 0, pitch: 0, lean: 0, spin: 0, lastV: 0, flash: 0, shieldSize: 0, at: new Vector3(), up: new Vector3(0, 1, 0), fwd: new Vector3(), right: new Vector3(), vel: new Vector3(), back: new Vector3(), speed: 0 };
    });
  }

  /** Chamar antes de cada passo de física: guarda de onde interpolar. */
  remember(): void {
    for (const u of this.units) { const b = u.racer.body; u.past.s = b.s; u.past.x = b.x; u.past.h = b.h; u.past.psi = b.psi; }
  }

  private unit(seat: number): Unit | undefined { return this.units.find((u) => u.racer.seat === seat); }

  /** `alpha` diz quanto do próximo passo de física já passou neste quadro. */
  render(alpha: number, dt: number): void {
    this.clock += dt;
    const { race, world, stage, fx } = this, time = this.clock;
    for (const u of this.units) this.place(u, alpha, dt, time);
    this.events();
    this.drawShots(alpha, time);
    this.camera(alpha, dt, time);
    const me = this.unit(this.follow) ?? this.units[0];
    this.vel.copy(me.vel);
    world.update(time, dt, stage.camera.position, this.vel, me.at.clone().addScaledVector(me.fwd, this.lookBack ? -30 : 30), race.items ? (i) => race.boxReady[i] <= race.time : () => false);
    fx.update(dt, stage.camera.position, time);
    this.shake = Math.max(this.shake * Math.exp(-dt * 4.2), Math.min(1.2, fx.shake));
    fx.shake = 0;
    stage.flash.add(fx.flash); fx.flash.setRGB(0, 0, 0);
    stage.scene = world.scene;
    stage.render(dt, time);
  }

  private place(u: Unit, alpha: number, dt: number, time: number): void {
    const { racer: r, past, car, fx: _ } = { ...u, fx: this.fx }, b = r.body, track = this.race.track, f = this.f;
    void _;
    car.visible = !r.gone;
    if (u.tag) u.tag.visible = !r.gone;
    const s = lerp(past.s, b.s, alpha), x = lerp(past.x, b.x, alpha), h = lerp(past.h, b.h, alpha), psi = lerp(past.psi, b.psi, alpha), v = speedOf(b);
    track.frame(s, f);
    u.right.set(f.rx, f.ry, f.rz); u.up.set(f.ux, f.uy, f.uz);
    M.makeBasis(u.right, u.up, new Vector3(-f.tx, -f.ty, -f.tz));
    // Cabeceio, rolagem e giro: molas do desenho, fora da física.
    const acc = clamp((v - u.lastV) / Math.max(dt, 1e-3), -70, 70);
    u.lastV = v; u.speed = v;
    const level = driftLevel(b.charge), steer = clamp(r.input.steer, -1, 1);
    u.lean = damp(u.lean, b.drift * 0.24, 7, dt);
    u.roll = damp(u.roll, clamp(-b.yaw * 0.16 - b.drift * 0.07, -0.28, 0.28), 7, dt);
    u.pitch = damp(u.pitch, clamp(acc * 0.0016, -0.07, 0.075) + (b.boost > 0 ? 0.035 : 0), 6, dt);
    if (b.stun > 0) u.spin = wrap(u.spin + dt * 13.5 * (b.stun + 0.15)); else u.spin = damp(wrap(u.spin), 0, 9, dt);
    const bob = Math.sin(time * 2.6 + r.seat * 1.7) * 0.035 * (1 - smoothstep(10, 70, v)) + Math.sin(time * 23 + r.seat) * 0.006 * smoothstep(50, 110, v);
    car.quaternion.setFromRotationMatrix(M).multiply(Q.setFromAxisAngle(Y, -(psi + u.lean + u.spin)));
    u.fwd.set(0, 0, -1).applyQuaternion(car.quaternion);
    car.body.quaternion.setFromAxisAngle(X, u.pitch).multiply(Q.setFromAxisAngle(ZN, u.roll + (b.dead > 0 ? Math.sin(time * 40) * 0.02 : 0)));
    const [up, aside] = this.settle(u, s, x, h + bob, psi + u.lean + u.spin), y = h + bob + up, lx = x + aside;
    u.at.set(f.px + f.rx * lx + f.ux * y, f.py + f.ry * lx + f.uy * y, f.pz + f.rz * lx + f.uz * y);
    car.position.copy(u.at);
    u.vel.set(f.tx * b.vs + f.rx * b.vx, f.ty * b.vs + f.ry * b.vx, f.tz * b.vs + f.rz * b.vx);
    u.back.copy(u.fwd).negate();
    car.pose({ steer: steer * (b.drift && steer * b.drift < 0 ? 1.4 : 1), speed: v, throttle: b.dead > 0 ? 0 : r.input.throttle, braking: r.input.brake > 0.1, boost: b.boost, time: time + r.seat }, dt);
    car.updateMatrixWorld(true);

    // Escudo
    u.shieldSize = damp(u.shieldSize, b.shield > 0 ? 1 : 0, b.shield > 0 ? 9 : 16, dt);
    u.bubble.visible = u.shieldSize > 0.02;
    if (u.bubble.visible) {
      const [a, c, d] = u.bubble.userData.size as number[], k = u.shieldSize * (1 + Math.sin(time * 5) * 0.015), blink = b.shield > 0 && b.shield < 1.6 ? 0.5 + 0.5 * Math.sin(time * 24) : 1;
      u.bubble.scale.set(a * k, c * k, d * k);
      u.flash = Math.max(0, u.flash - dt * 3);
      u.bubble.material.uniforms.uTime.value = time; u.bubble.material.uniforms.uHit.value = u.flash; u.bubble.material.uniforms.uT.value = 1 - blink;
    }
    if (r.gone) return;
    const near = u.at.distanceTo(this.stage.camera.position), i = car.info.shape;
    // Rastro dos foguetes de trás
    const power = smoothstep(60, 130, v) * 0.16 + (b.boost > 0 ? 0.75 : 0) + Math.abs(u.lean) * 1.6;
    u.trails.forEach((t, k) => {
      const q = k ? 1 : -1, pod = car.info.pods[1], p = new Vector3(q * pod.x, pod.y + 0.06, -pod.f + pod.l * 0.5).applyMatrix4(car.matrixWorld);
      const w = new Vector3().copy(u.right).multiplyScalar(0.045);
      t.mesh.visible = near < 260;
      t.push(p.clone().sub(w), p.add(w), power);
    });
    if (near < 170) {
      if (b.drift && v > 20) {
        const side = -b.drift, p = u.at.clone().addScaledVector(u.back, i.L * 0.3).addScaledVector(u.right, side * i.W * 0.42).addScaledVector(u.up, 0.12);
        const n = this.per(dt, 75);
        for (let k = 0; k < n; k++) { this.fx.drift(p, u.up, u.back, u.vel, level); this.fx.drift(p.clone().addScaledVector(u.right, b.drift * i.W * 0.84), u.up, u.back, u.vel, level); }
      }
      if (b.boost > 0) for (const e of car.exhaustWorld) { const n = this.per(dt, 60); if (n) this.fx.particles.emit({ kind: 0, at: e, vel: u.vel.clone().multiplyScalar(0.8).addScaledVector(u.back, 16), spread: 5, size: 0.06, life: 0.35, color: new Color('#ffb347'), power: 4 }, n); }
      if (b.dead > 0 && Math.random() < dt * 24) this.fx.shock(u.at.clone().addScaledVector(u.up, 0.8), u.vel);
      if (b.stun > 0 && Math.random() < dt * 50) this.fx.particles.emit({ kind: 2, at: u.at.clone().addScaledVector(u.up, 0.9), vel: u.vel.clone().multiplyScalar(0.4).addScaledVector(u.up, 4), spread: 2, size: 0.7, grow: 3, life: 1, drag: 1, color: new Color('#15110e') }, 1);
    }
    if (u.tag) {
      const k = clamp(near * 0.055, 1.6, 7);
      u.tag.position.copy(u.at).addScaledVector(u.up, 1.9 + k * 0.17);
      u.tag.scale.set(k, k * 0.1875, 1);
      u.tag.material.opacity = smoothstep(8, 14, near) * (1 - smoothstep(130, 190, near));
    }
  }

  /**
   * Quanto o desenho do carro tem de subir e ir para o lado para ficar inteiro em cima da pista. Inclinado na curva, o
   * foguete de fora desce; em vez de afundar no piso, ele passa rente e o carro todo sobe.
   */
  private settle(u: Unit, s: number, x: number, y: number, yaw: number): [number, number] {
    const { f, ahead: a, behind: b, spot: p } = this, track = this.race.track, c = Math.cos(yaw), n = Math.sin(yaw), D = 2.2;
    track.frame(s + D, a); track.frame(s - D, b);
    // Altura da pista na frente e atrás, vista daqui: conta subidas, depressões e a mudança de inclinação.
    const rise = (g: typeof f, side: number) => (g.px + g.rx * side - f.px) * f.ux + (g.py + g.ry * side - f.py) * f.uy + (g.pz + g.rz * side - f.pz) * f.uz;
    const shift = (g: typeof f) => (g.px - f.px) * f.rx + (g.py - f.py) * f.ry + (g.pz - f.pz) * f.rz;
    const bend = [shift(b), shift(a)];
    let up = 0, left = 0, right = 0;
    for (const { at, r } of u.car.hull) {
      p.copy(at).applyQuaternion(u.car.body.quaternion);
      const side = p.x * c - p.z * n, front = -p.z * c - p.x * n, k = Math.min(1, Math.abs(front) / D), g = front > 0 ? a : b, lat = x + side;
      up = Math.max(up, 0.05 + rise(g, lat) * k - (y + HOVER + p.y - r));
      const wall = f.half - 0.04, drift = bend[front > 0 ? 1 : 0] * k * k;
      right = Math.max(right, lat - drift + r - wall); left = Math.max(left, -(lat - drift) + r - wall);
    }
    return [up, left - right];
  }

  /** Quantas vezes algo que acontece `rate` vezes por segundo cai neste quadro. */
  private per(dt: number, rate: number): number { const n = dt * rate; return Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); }

  private events(): void {
    const { race, fx } = this, cam = this.stage.camera.position;
    for (const e of race.events) {
      const u = this.unit(e.seat);
      if (!u) continue;
      const me = e.seat === this.follow, mid = () => u.at.clone().addScaledVector(u.up, 0.8);
      this.heard?.event(e, clamp01(1 - u.at.distanceTo(cam) / 170), me);
      if (e.type === 'take') {
        const box = race.track.boxes[e.box];
        race.track.frame(box.s, this.g);
        const g = this.g, at = new Vector3(g.px + g.rx * box.x + g.ux * 1.35, g.py + g.ry * box.x + g.uy * 1.35, g.pz + g.rz * box.x + g.uz * 1.35);
        fx.pickup(at, u.up, u.vel);
        if (me) this.stage.flash.add(new Color('#ffd21f').multiplyScalar(0.07));
      } else if (e.type === 'pad') { fx.boost(mid(), u.back, u.vel, new Color('#35dcff'), false); if (me) this.shake = Math.max(this.shake, 0.18); }
      else if (e.type === 'drift') { fx.boost(mid(), u.back, u.vel, DRIFT_COLORS[e.level], e.level > 1); if (me) this.shake = Math.max(this.shake, 0.08 + e.level * 0.06); }
      else if (e.type === 'start' && e.good) fx.boost(mid(), u.back, u.vel, new Color('#ffd21f'), true);
      else if (e.type === 'fire') {
        if (e.item === 'turbo') { fx.boost(mid(), u.back, u.vel, new Color('#ff7a1f'), true); if (me) { this.shake = Math.max(this.shake, 0.42); this.stage.flash.add(new Color('#ff7a1f').multiplyScalar(0.06)); } }
        else if (e.item === 'escudo') fx.shieldUp(mid, u.up, u.vel);
        else if (e.item === 'missil') fx.muzzle(mid().addScaledVector(u.fwd, 2.5), u.fwd, u.vel);
        else if (e.item === 'pulso') fx.pulse(mid, u.up, u.vel, this.units.filter((o) => o !== u && !o.racer.gone && o.racer.body.s - u.racer.body.s > -18 && o.racer.body.s - u.racer.body.s < 75).map((o) => () => o.at.clone().addScaledVector(o.up, 0.7)));
      } else if (e.type === 'hit') {
        if (e.blocked) { fx.shieldBreak(mid, u.up, u.vel); u.flash = 1; }
        else if (e.id) { fx.explode(u.at, u.up, u.vel, 1.05); if (me) this.shake = 1.2; }
        else fx.shock(mid(), u.vel);
      } else if (e.type === 'wall') {
        const i = u.car.info.shape, at = u.at.clone().addScaledVector(u.right, e.side * i.W * 0.5).addScaledVector(u.up, 0.6).addScaledVector(u.fwd, i.L * 0.3);
        fx.scrape(at, u.up, u.right.clone().multiplyScalar(-e.side), u.vel, e.power);
        if (me) this.shake = Math.max(this.shake, e.power * 0.8);
      } else if (e.type === 'bump') {
        const o = this.unit(e.other);
        if (o) fx.scrape(u.at.clone().lerp(o.at, 0.5).addScaledVector(u.up, 0.6), u.up, u.up, u.vel, e.power * 0.6);
        if (me || e.other === this.follow) this.shake = Math.max(this.shake, e.power * 0.5);
      } else if (e.type === 'finish') {
        const f = u.at.clone().addScaledVector(u.fwd, 14);
        if (me || u.at.distanceTo(cam) < 200) for (const q of [-7, 7]) fx.confetti(f.clone().addScaledVector(u.right, q), u.up);
      }
    }
    race.events.length = 0;
  }

  private drawShots(alpha: number, time: number): void {
    const { race, shots, f } = this, seen = new Set<number>();
    for (const q of race.shots) {
      seen.add(q.id);
      let o = shots.get(q.id);
      if (!o) {
        if (q.kind === 'missil') o = { obj: missileModel(), kind: q.kind, at: new Vector3(), up: new Vector3() };
        else { const m = mineModel(); o = { obj: m.group, tick: m.tick, kind: q.kind, at: new Vector3(), up: new Vector3() }; }
        this.world.scene.add(o.obj);
        shots.set(q.id, o);
      }
      const age = race.time - q.born, y = q.kind === 'missil' ? 0.95 : 0.78 + 2.2 * Math.max(0, 1 - age * 2.4) * age * 2.4;
      race.track.frame(q.s - (q.kind === 'missil' ? 172 * DT * (1 - alpha) : 0), f);
      o.at.set(f.px + f.rx * q.x + f.ux * y, f.py + f.ry * q.x + f.uy * y, f.pz + f.rz * q.x + f.uz * y);
      o.up.set(f.ux, f.uy, f.uz);
      o.obj.position.copy(o.at);
      M.makeBasis(new Vector3(f.rx, f.ry, f.rz), o.up, new Vector3(-f.tx, -f.ty, -f.tz));
      o.obj.quaternion.setFromRotationMatrix(M);
      if (q.kind === 'missil') {
        o.obj.rotateZ(time * 7);
        if (o.at.distanceTo(this.stage.camera.position) < 380) this.fx.trail(o.at.clone().add(new Vector3(-f.tx, -f.ty, -f.tz).multiplyScalar(1.5)), new Vector3(-f.tx, -f.ty, -f.tz));
      } else { o.obj.scale.setScalar(Math.min(1, age * 4 + 0.2)); o.tick?.(time); }
    }
    for (const [id, o] of shots) if (!seen.has(id)) {
      // Míssil que se perdeu também termina em explosão.
      if (o.kind === 'missil' && !this.units.some((u) => u.at.distanceTo(o.at) < 9)) this.fx.explode(o.at, o.up, new Vector3(), 0.6);
      this.world.scene.remove(o.obj);
      o.obj.traverse((m) => { (m as Mesh).geometry?.dispose(); });
      shots.delete(id);
    }
  }

  private camera(alpha: number, dt: number, time: number): void {
    const u = this.unit(this.follow) ?? this.units[0], b: Body = u.racer.body, { camera } = this.stage, track = this.race.track, f = this.f;
    const s = lerp(u.past.s, b.s, alpha), x = lerp(u.past.x, b.x, alpha), psi = lerp(u.past.psi, b.psi, alpha), v = u.speed, fast = smoothstep(20, 125, v), boosting = b.boost > 0;
    const intro = this.race.time < 0 ? smoothstep(0, 1, clamp01((-this.race.time - 1.1) / 2.9)) : 0;
    const rate = this.fresh ? 1e3 : 1;
    this.camX = damp(this.camX, x, 9 * rate, dt);
    this.camYaw = damp(this.camYaw, psi * 0.62 + b.drift * 0.13, 6.5 * rate, dt);
    this.camDist = damp(this.camDist, 6.1 + fast * 1.1 + (boosting ? 1.5 : 0) + (b.stun > 0 ? 1.5 : 0), 3.6 * rate, dt);
    this.camFov = damp(this.camFov, 60 + fast * 17 + (boosting ? 11 : 0), 4 * rate, dt);
    this.camHeave = damp(this.camHeave, b.h * 0.5, 10 * rate, dt);
    this.fresh = false;
    this.finishOrbit = u.racer.time > 0 ? Math.min(1, this.finishOrbit + dt * 0.7) : 0;
    const dir = this.lookBack ? -1 : 1, yaw = this.lookBack ? 0 : this.camYaw, spin = intro * 2.5 + this.finishOrbit * (2.45 + Math.sin(time * 0.24) * 0.5);
    const dist = this.camDist + intro * 1.5 + this.finishOrbit * 0.8, lon = -Math.cos(spin) * dist * dir, lat = Math.sin(spin) * dist - Math.sin(yaw) * dist * 0.8, height = 2.35 + fast * 0.1 - intro * 0.75 - this.finishOrbit * 0.6 + this.camHeave;
    // A câmera mora na pista, atrás do carro: nunca atravessa muro nem terreno.
    const half = track.halfAt(s + lon) - 0.7, cx = clamp(this.camX + lat, -half, half);
    track.frame(s + lon, f);
    camera.position.set(f.px + f.rx * cx + f.ux * height, f.py + f.ry * cx + f.uy * height, f.pz + f.rz * cx + f.uz * height);
    const turned = intro + this.finishOrbit, ahead = this.lookBack ? -12 : lerp(13, 0.6, Math.min(1, turned)), lx = lerp(x, this.camX, 0.35) + Math.sin(yaw) * ahead;
    track.frame(s + ahead, f);
    const ly = 0.95, look = new Vector3(f.px + f.rx * lx + f.ux * ly, f.py + f.ry * lx + f.uy * ly, f.pz + f.rz * lx + f.uz * ly);
    camera.up.copy(u.up);
    camera.lookAt(look);
    const k = this.shake * this.shake * this.shakeLevel + fast * 0.0009 * this.shakeLevel + (boosting ? 0.004 * this.shakeLevel : 0), n = (a: number, w: number) => Math.sin(time * w + a) * 0.6 + Math.sin(time * w * 1.83 + a * 2.3) * 0.4;
    camera.rotateX(n(1, 47) * 0.05 * k); camera.rotateY(n(4, 41) * 0.045 * k);
    camera.rotateZ(n(7, 37) * 0.07 * k - this.camYaw * 0.06 - u.roll * 0.12);
    camera.position.addScaledVector(u.up, n(9, 53) * 0.22 * k);
    camera.fov = lerp(this.camFov, 46, Math.min(1, turned));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.stage.blur = (boosting ? 0.1 : 0) + smoothstep(95, 150, v) * 0.05;
    this.stage.shift = (boosting ? 0.004 : 0) + this.shake * 0.007;
  }

  dispose(): void {
    for (const u of this.units) u.car.dispose();
    this.stage.blur = this.stage.shift = 0;
  }
}
