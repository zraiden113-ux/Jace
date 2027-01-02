import type { Tuning } from './cars';
import { clamp, damp, smoothstep } from './math';
import type { Track } from './track';

export interface Input {
  throttle: number;
  brake: number;
  /** -1 esquerda, 1 direita. */
  steer: number;
  drift: boolean;
  fire: boolean;
}
export const idle = (): Input => ({ throttle: 0, brake: 0, steer: 0, drift: false, fire: false });

export interface Body {
  /** Distância total desde a linha de largada, somando as voltas. */
  s: number;
  x: number;
  /** Altura acima do ponto de repouso. */
  h: number;
  vh: number;
  /** Para onde o bico aponta em relação à pista, em radianos, positivo para a direita. */
  psi: number;
  /** Velocidade ao longo da pista e para o lado. */
  vs: number;
  vx: number;
  /** Giro atual, suavizado. */
  yaw: number;
  drift: number;
  charge: number;
  boost: number;
  /** Rodando depois de levar um golpe. */
  stun: number;
  /** Motor sem força por causa de um pulso. */
  dead: number;
  shield: number;
  slip: number;
}

export const newBody = (): Body => ({
  s: 0, x: 0, h: 0, vh: 0, psi: 0, vs: 0, vx: 0, yaw: 0, drift: 0, charge: 0, boost: 0, stun: 0, dead: 0, shield: 0, slip: 0,
});

export const speedOf = (b: Body) => Math.hypot(b.vs, b.vx);

/** Quanto de carga vale cada nível da deriva, e quanto turbo ela devolve. */
export const DRIFT_LEVELS = [0.55, 1.25, 2.2];
export const DRIFT_BOOST = [0.55, 1.0, 1.6];
export const driftLevel = (charge: number) => DRIFT_LEVELS.filter((l) => charge >= l).length;

export interface StepHooks {
  onWall(power: number, side: number): void;
  onPad(pad: number): void;
  onDriftBoost(level: number): void;
}

/** Um passo de física. Roda a passo fixo; é a mesma conta para gente e para bots. */
export function stepBody(b: Body, input: Input, car: Tuning, track: Track, dt: number, hooks: StepHooks): void {
  const v = speedOf(b);
  const stunned = b.stun > 0;
  b.stun = Math.max(0, b.stun - dt);
  b.dead = Math.max(0, b.dead - dt);
  b.shield = Math.max(0, b.shield - dt);
  b.boost = Math.max(0, b.boost - dt);
  const kappa = track.kappaAt(b.s);
  const half = track.halfAt(b.s);

  // Deriva: começa com o botão e a direção, e guarda o lado até soltar.
  const steer = stunned ? 0 : clamp(input.steer, -1, 1);
  if (b.drift === 0) {
    if (input.drift && Math.abs(steer) > 0.25 && v > 34 && !stunned) {
      b.drift = Math.sign(steer);
      b.charge = 0;
    }
  } else if (!input.drift || v < 26 || stunned) {
    const level = stunned || v < 26 ? 0 : driftLevel(b.charge);
    if (level > 0) {
      b.boost = Math.max(b.boost, DRIFT_BOOST[level - 1] * car.boost);
      hooks.onDriftBoost(level);
    }
    b.drift = 0;
    b.charge = 0;
  }
  const drifting = b.drift !== 0;

  // Giro. Em alta velocidade o carro vira menos; em baixa, só vira andando.
  const agility = car.turn * (1.14 - 0.24 * smoothstep(40, 130, v)) * smoothstep(0, 14, v);
  let want = steer * agility;
  if (drifting) {
    const along = steer * b.drift;
    want = b.drift * agility * (along >= 0 ? 0.86 + 0.66 * along : 0.86 + 0.68 * along);
    b.charge += dt * (0.55 + 0.75 * Math.max(0, along));
  }
  b.yaw = damp(b.yaw, want, drifting ? 9 : 11, dt);

  // Um quinto da curva é feito pela própria pista magnética, e o bico volta devagar quando se solta a direção.
  const ds = (b.vs * dt) / Math.max(0.4, 1 - kappa * b.x);
  const assist = 0.22 * kappa * ds;
  const settle = (1 - Math.min(1, Math.abs(steer) * 1.4)) * (drifting ? 0 : 1.5) * smoothstep(10, 40, v);
  b.psi += b.yaw * dt - kappa * ds + assist;
  b.psi = damp(b.psi, 0, settle, dt);
  b.psi = clamp(b.psi, -1.25, 1.25);

  // A velocidade não gira junto com a pista.
  const turn = kappa * ds;
  const c = Math.cos(turn), sn = Math.sin(turn);
  [b.vs, b.vx] = [b.vs * c + b.vx * sn, b.vx * c - b.vs * sn];

  // No referencial do carro: f para a frente, l para o lado.
  const cp = Math.cos(b.psi), sp = Math.sin(b.psi);
  let f = b.vs * cp + b.vx * sp;
  let l = b.vx * cp - b.vs * sp;
  const boosting = b.boost > 0;
  const top = car.vmax * (boosting ? 1.34 : 1 + 0.06 * b.slip);
  const power = stunned || b.dead > 0 ? 0 : boosting ? 1 : clamp(input.throttle, 0, 1);
  const drag = (Math.max(0, f) / top) ** 1.7;
  f += (car.accel * (boosting ? 2 : 1) * (power - drag * (power > 0 ? 1 : 0.55)) - (power ? 0 : 5) * Math.sign(f) * Math.min(1, Math.abs(f))) * dt;
  if (!stunned && input.brake > 0) f = f > 0 ? Math.max(0, f - 62 * input.brake * dt) : Math.max(-14, f - 18 * input.brake * dt);
  const grip = drifting ? 1.75 : stunned ? 1.1 : car.grip;
  const before = l;
  l = damp(l, 0, grip, dt);
  // Parte do que a aderência tira do escorregão volta como avanço, senão toda curva viraria freio.
  if (f > 0) f += Math.abs(before - l) * (drifting ? 0.2 : 0.13);
  b.vs = f * cp - l * sp;
  b.vx = f * sp + l * cp;

  b.s += (b.vs * dt) / Math.max(0.4, 1 - kappa * b.x);
  b.x += b.vx * dt;

  // Muros
  const lim = half - car.halfWidth - 0.35;
  if (Math.abs(b.x) > lim) {
    const side = Math.sign(b.x), into = b.vx * side;
    b.x = side * lim;
    if (into > 0) {
      b.vx = -side * Math.min(9, into * 0.38);
      const hit = clamp(into / 34, 0, 1);
      b.vs *= 1 - 0.34 * hit - 0.006;
      // O bico volta para a pista: bater não prende ninguém no muro.
      if (b.psi * side > 0) b.psi *= 0.45;
      if (into > 3) hooks.onWall(hit, side);
      if (hit > 0.35) { b.drift = 0; b.charge = 0; }
    }
  }

  // Suspensão magnética: o carro afunda nas depressões e flutua nas cristas.
  b.vh += (-95 * b.h - 9 * b.vh - clamp(track.kvAt(b.s) * b.vs * b.vs, -38, 38)) * dt;
  b.h = clamp(b.h + b.vh * dt, -0.3, 1.6);
}
