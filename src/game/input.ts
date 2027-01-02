import { idle, type Input } from '../sim/car';

/** Teclado, controle e toque num só comando. */
const KEYS: Record<string, 'up' | 'down' | 'left' | 'right' | 'drift' | 'fire' | 'back'> = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'drift', ShiftLeft: 'drift', ShiftRight: 'drift', KeyE: 'fire', KeyX: 'fire', Enter: 'fire', KeyC: 'back', KeyQ: 'back',
};
const typing = (e: Event) => e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);

export class Controls {
  readonly held = new Set<string>();
  /** Botões na tela. Encostou, acelera sozinho. */
  readonly touch = { on: false, steer: 0, drift: false, fire: false, brake: false };
  active = false;
  onPause: () => void = () => {};
  private start = false;

  constructor() {
    addEventListener('keydown', (e) => {
      if (!this.active || typing(e)) return;
      if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat) this.onPause(); return; }
      const k = KEYS[e.code];
      if (k) { this.held.add(k); e.preventDefault(); }
    });
    addEventListener('keyup', (e) => { const k = KEYS[e.code]; if (k) this.held.delete(k); });
    addEventListener('blur', () => this.held.clear());
  }
  /** Dentro de outra página o navegador pode proibir o controle, e perguntar já é um erro. */
  private pad(): Gamepad | null { try { return navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard') ?? null; } catch { return null; } }
  get lookBack(): boolean { return this.held.has('back') || !!this.pad()?.buttons[4]?.pressed; }

  read(): Input {
    const i = idle(), h = this.held, t = this.touch, p = this.pad();
    if (!this.active) return i;
    i.throttle = h.has('up') || (t.on && !t.brake) ? 1 : 0;
    i.brake = h.has('down') || t.brake ? 1 : 0;
    i.steer = (h.has('right') ? 1 : 0) - (h.has('left') ? 1 : 0) || t.steer;
    i.drift = h.has('drift') || t.drift;
    i.fire = h.has('fire') || t.fire;
    if (p) {
      const x = p.axes[0] ?? 0, a = Math.abs(x), b = (n: number) => p.buttons[n]?.value ?? 0;
      if (a > 0.12) i.steer = Math.sign(x) * ((a - 0.12) / 0.88) ** 1.4;
      if (b(14)) i.steer = -1;
      if (b(15)) i.steer = 1;
      i.throttle = Math.max(i.throttle, b(7), b(0)); i.brake = Math.max(i.brake, b(6));
      i.drift ||= b(5) > 0.5 || b(1) > 0.5; i.fire ||= b(2) > 0.5 || b(3) > 0.5;
    }
    return i;
  }
  /** Botão Start do controle. */
  poll(): void { const s = !!this.pad()?.buttons[9]?.pressed; if (s && !this.start && this.active) this.onPause(); this.start = s; }
}
export const controls = new Controls();
