/** Bancada de corrida: /race.html?pista=0..6&ver=1. Oito bots, sem menu. Não vai para o site. */
import '@fontsource-variable/archivo/wdth.css';
import '@fontsource-variable/archivo/wdth-italic.css';
import { botLook, factoryLook, type Look } from '../src/game/look';
import { rng } from '../src/sim/math';
import { DT, Race } from '../src/sim/race';
import { newFrame } from '../src/sim/track';
import { Stage, type Quality } from '../src/three/stage';
import { RaceView } from '../src/three/view';
import { World } from '../src/three/world/world';

const q = new URLSearchParams(location.search), stage = new Stage(document.querySelector('#c')!), rand = rng(Number(q.get('semente') ?? 7)), used = new Set<number>();
stage.setQuality((q.get('q') as Quality) ?? 'high');
stage.auto = false;
const size = () => stage.resize(innerWidth, innerHeight);
size(); addEventListener('resize', size);
const t0 = performance.now(), world = new World(Number(q.get('pista') ?? 0), stage), t1 = performance.now();
const looks = new Map<number, Look>(), entries = Array.from({ length: 8 }, (_, seat) => { const l = q.has('carro') && seat === 4 ? { ...factoryLook(Number(q.get('carro'))), paint: 0, pod: 1, glow: 1 } : botLook(rand, used); looks.set(seat, l); return { seat, name: 'Bot ' + seat, car: l.car, bot: true, mine: true }; });
const race = new Race(world.track, 3, entries, 2, 5, true, 0.5), view = new RaceView(stage, world, race, looks, 4, true), info = document.querySelector('#i')!;
/** Anda `sec` segundos de corrida sem desenhar e depois tira a foto. */
function run(sec: number, draw = 30) {
  const n = Math.round(sec / DT);
  for (let i = 0; i < n; i++) { view.remember(); race.step(); if (i < n - draw * 2) race.events.length = 0; else if (i % 2) view.render(1, 1 / 60); }
  const r = stage.renderer.info.render;
  return { t: race.time.toFixed(1), s: Math.round(race.bySeat(4)!.body.s), calls: r.calls, tri: r.triangles };
}
/** Câmera livre num ponto da pista. */
function shot(u: number, back = 30, up = 14, side = 0) {
  const f = world.track.frame(u * world.track.length, newFrame()) as unknown as Record<string, number>, c = stage.camera;
  c.position.set(f.px - f.tx * back + f.rx * side, f.py + up, f.pz - f.tz * back + f.rz * side); c.up.set(0, 1, 0); c.lookAt(f.px + f.tx * 40, f.py, f.pz + f.tz * 40); c.fov = 62; c.updateProjectionMatrix();
  stage.blur = 0; stage.scene = world.scene;
  for (let i = 0; i < 2; i++) { world.update(3 + i, 0.016, c.position, c.up.clone().set(0, 0, 0), c.position); stage.render(0.016, 1); }
}
let live = q.get('ver') === '1', last = performance.now(), acc = 0, slow = 0;
requestAnimationFrame(function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (!live || dt <= 0) return;
  acc += dt; while (acc >= DT) { view.remember(); race.step(); acc -= DT; }
  view.render(acc / DT, dt); slow = slow * 0.95 + dt * 0.05; info.textContent = Math.round(1 / slow) + ' fps';
});
Object.assign(window, { run, shot, race, view, stage, world, live: (v: boolean) => { live = v; }, built: Math.round(t1 - t0) });
/** Foto de capa: câmera presa à pista, `ahead` metros à frente do carro seguido, olhando para `look` metros dele. */
function pic(seat: number, ahead: number, side: number, up: number, look: number, fov: number, lookUp = 1) {
  const b = race.bySeat(seat)!.body, c = stage.camera, f = world.track.frame(b.s + ahead, newFrame()) as unknown as Record<string, number>, p = [f.px + f.rx * side + f.ux * up, f.py + f.ry * side + f.uy * up, f.pz + f.rz * side + f.uz * up] as const;
  const u = [f.ux, f.uy, f.uz] as const, g = world.track.frame(b.s + look, newFrame()) as unknown as Record<string, number>;
  c.up.set(...u); c.position.set(...p); c.lookAt(g.px + g.ux * lookUp, g.py + g.uy * lookUp, g.pz + g.uz * lookUp); c.fov = fov; c.updateProjectionMatrix(); c.updateMatrixWorld();
  stage.blur = stage.shift = 0; stage.scene = world.scene;
  for (let i = 0; i < 12; i++) { world.update(3 + i * 0.016, 0.016, c.position, c.up.clone().set(0, 0, 0), c.position); stage.render(0.5, 1); }
}
/** Grava a foto em public/, pelo servidor de desenvolvimento. */
async function save(name: string, w = 1600, h = 900, q = 0.82) {
  const o = document.createElement('canvas'), s = stage.canvas, k = Math.max(w / s.width, h / s.height); o.width = w; o.height = h;
  stage.render(0.001, 1); o.getContext('2d')!.drawImage(s, (w - s.width * k) / 2, (h - s.height * k) / 2, s.width * k, s.height * k);
  const b = await new Promise<Blob>((r) => o.toBlob((v) => r(v!), 'image/jpeg', q)); return (await fetch('/__foto/' + name, { method: 'POST', body: b })).text();
}
/** Arruma o pelotão num ponto da pista, sem rodar a corrida. */
function pose(u: number, spots = [[0, -3, 0], [-9, 3.2, 0], [7, 3.6, 0], [-17, -2.4, 0], [19, -1, 0], [31, 3, 0], [45, -3, 0], [58, 2, 0]], drift = 0) {
  race.events.length = race.shots.length = 0;
  race.racers.forEach((r, i) => { const b = r.body, [ds, x, psi] = spots[i % spots.length]; Object.assign(b, { s: u * world.track.length + ds, x, psi: psi + 0, h: 0, vs: 95, vx: 0, yaw: drift * 1.2, drift, charge: drift ? 1.5 : 0, boost: i % 3 === 0 ? 1 : 0, stun: 0, dead: 0, shield: 0 }); r.input.throttle = 1; r.input.steer = drift; });
  race.time = 20;
  for (const q of view.units) if (q.tag) q.tag.material.visible = false;
  for (let i = 0; i < 26; i++) { race.racers.forEach((r) => { r.body.s += 1.5; }); view.remember(); view.render(1, 1 / 60); }
}
/** Folha de contato: o mesmo enquadramento em vários pontos. */
function contact(us: number[], cam: Parameters<typeof pic>, drift = 0) {
  const o = document.createElement('canvas'), g = o.getContext('2d')!, n = 4, w = innerWidth / n, h = (w * 9) / 16; o.width = innerWidth; o.height = innerHeight; o.style.cssText = 'position:fixed;inset:0;z-index:9;background:#000'; document.querySelector('#folha')?.remove(); o.id = 'folha'; document.body.append(o);
  us.forEach((u, i) => { pose(u, undefined, drift); pic(...cam); g.drawImage(stage.canvas, (i % n) * w, Math.floor(i / n) * h, w, h); g.fillStyle = '#ff0'; g.font = '16px sans-serif'; g.fillText(String(u), (i % n) * w + 6, Math.floor(i / n) * h + 18); });
}
Object.assign(window, { pic, save, pose, contact });
/** Provoca um item e fotografa `frames` quadros depois. */
function act(seat: number, item: 'missil' | 'pulso' | 'turbo' | 'escudo' | 'mina', frames: number, victim = false) {
  const r = race.bySeat(seat)!; view.follow = seat; r.item = item; r.rolling = 0; r.held = false; r.body.stun = 0; r.body.dead = 0;
  const bot = r.bot; let left = victim ? 2000 : frames * 2, hit = false;
  for (let i = 0; left-- > 0; i++) {
    view.remember(); r.input.fire = i === 1; race.step();
    if (victim && !hit) { const e = race.events.find((q) => q.type === 'hit' && q.id && !q.blocked); if (e) { hit = true; view.follow = e.seat; left = frames * 2; } }
    if (i % 2 || hit) view.render(1, 1 / 120);
  }
  r.bot = bot; return hit;
}
Object.assign(window, { act });
/** Capa: a cena de agora com o logo por cima. */
async function cover(w = 1280, h = 640, name = 'cover.jpg') {
  const { LETTERS } = await import('../src/ui/Logo'), o = document.createElement('canvas'), g = o.getContext('2d')!, s = stage.canvas, k = Math.max(w / s.width, h / s.height); o.width = w; o.height = h;
  stage.render(0.001, 1); g.drawImage(s, (w - s.width * k) / 2, (h - s.height * k) / 2, s.width * k, s.height * k);
  const z = w * 0.00092; g.setTransform(z, 0, 0, z, w * 0.045 + 62 * z, h * 0.075 + 6 * z); g.transform(1, 0, Math.tan((-13 * Math.PI) / 180), 1, 0, 0); g.translate(28, 0);
  g.shadowColor = '#07171a99'; g.shadowBlur = 26; g.fillStyle = '#F4F6F0'; for (const d of LETTERS) g.fill(new Path2D(d), 'evenodd');
  for (const [c, x, y, l, t] of [['#FFD21F', -20, 111, 468, 11], ['#FFD21F', -52, 111, 24, 11], ['#00A86B', 30, 126, 270, 6], ['#00A86B', 6, 126, 16, 6], ['#1F4BFF', 120, 136, 110, 3.5]] as [string, number, number, number, number][]) { g.fillStyle = c; g.fillRect(x, y, l, t); }
  const b = await new Promise<Blob>((r) => o.toBlob((v) => r(v!), 'image/jpeg', 0.88)); return (await fetch('/__foto/' + name, { method: 'POST', body: b })).text();
}
Object.assign(window, { cover });
