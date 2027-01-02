import { useEffect, useRef, useState } from 'react';
import { controls } from '../game/input';
import type { Session } from '../game/session';
import { toast, useGame } from '../game/store';
import { PAINTS } from '../game/look';
import { driftLevel, DRIFT_LEVELS, speedOf } from '../sim/car';
import { clamp01 } from '../sim/math';
import { ITEMS, type Item, type RaceEvent } from '../sim/race';
import { ITEM_COLOR, ITEM_TEXT, ItemIcon } from './icons';
import { clock, outlineOf } from './map';

interface Slow { place: number; lap: number; laps: number; item: Item | null; rolling: boolean; rows: { seat: number; name: string; gap: string; me: boolean; color: string; done: boolean }[]; count: number | null; fps: number; ping: number; danger: boolean; dead: boolean; best: number; spectate: boolean }
const DRIFT = ['#8fb3b0', '#3fb8ff', '#ff9a1f', '#ff3fd0'];

export function Hud({ game }: { game: Session }) {
  const [s, setS] = useState<Slow | null>(null), [news, setNews] = useState<{ id: number; text: string; sub?: string } | null>(null);
  const loading = useGame((q) => q.loading), results = useGame((q) => q.results), showFps = useGame((q) => q.settings.fps), circuit = useGame((q) => q.room?.state.rules.circuit ?? q.rules.circuit);
  const speed = useRef<HTMLSpanElement>(null), time = useRef<HTMLSpanElement>(null), drift = useRef<HTMLDivElement>(null), needle = useRef<SVGPathElement>(null), dots = useRef<(SVGCircleElement | null)[]>([]), boost = useRef<HTMLDivElement>(null);
  const newsId = useRef(0), track = game.match?.setup.circuit ?? circuit, map = outlineOf(track);

  useEffect(() => {
    let since = 1, last = '';
    const say = (text: string, sub?: string) => { const id = ++newsId.current; setNews({ id, text, sub }); setTimeout(() => setNews((n) => (n?.id === id ? null : n)), 1900); };
    game.onHud = (g, dt) => {
      const m = g.match!, r = m.race.bySeat(m.mySeat)!, b = r.body, v = speedOf(b);
      if (speed.current) speed.current.textContent = String(Math.round(v * 3.6));
      needle.current?.setAttribute('stroke-dashoffset', String(100 - Math.min(100, v / 1.45)));
      if (time.current) time.current.textContent = clock(Math.max(0.0001, r.time || m.race.time)).replace('–:––.–––', '0:00.000');
      if (drift.current) { const l = driftLevel(b.charge), max = DRIFT_LEVELS[2]; drift.current.style.opacity = b.drift ? '1' : '0'; drift.current.style.setProperty('--v', String(clamp01(b.charge / max))); drift.current.style.setProperty('--c', DRIFT[l]); }
      if (boost.current) boost.current.style.opacity = String(clamp01(b.boost * 2));
      m.race.racers.forEach((q, i) => { const e = dots.current[i]; if (!e) return; const [x, y] = map.at(q.body.s); e.setAttribute('cx', x.toFixed(2)); e.setAttribute('cy', y.toFixed(2)); e.style.display = q.gone ? 'none' : ''; });
      since += dt;
      const count = m.race.time < 0 && m.race.time > -3 ? Math.ceil(-m.race.time) : m.race.time >= 0 && m.race.time < 1 ? 0 : null;
      if (since < 0.1 && count === (last === '' ? null : Number(last))) return;
      since = 0; last = count === null ? '' : String(count);
      const order = m.race.order(), lead = order[0], me = order.indexOf(r);
      setS({
        place: me + 1, lap: Math.min(m.race.laps, r.lap), laps: m.race.laps, item: r.item, rolling: r.rolling > 0, count, fps: Math.round(g.fps), ping: g.room && !g.room.host ? g.room.ping : 0, best: r.best, spectate: r.time > 0,
        danger: m.race.shots.some((q) => q.kind === 'missil' && q.target === m.mySeat && b.s > q.s && b.s - q.s < 130), dead: b.dead > 0,
        rows: order.map((q) => ({ seat: q.seat, name: q.name, me: q === r, done: q.time > 0, color: PAINTS[m.setup.cars[q.seat].look.paint][1], gap: q.gone ? 'saiu' : q.time > 0 ? clock(q.time) : q === lead ? 'líder' : '+' + ((lead.time > 0 ? m.race.distance : lead.body.s) - q.body.s > 0 ? (((lead.time > 0 ? m.race.distance : lead.body.s) - q.body.s) / Math.max(40, speedOf(q.body))).toFixed(1) : '0.0') })),
      });
    };
    game.onRaceEvent = (e: RaceEvent) => {
      const m = game.match!, me = m.mySeat, name = (seat: number) => m.race.bySeat(seat)?.name ?? '';
      if (e.type === 'start' && e.seat === me) say(e.good ? 'Largada perfeita!' : 'Queimou o motor!', e.good ? undefined : 'Acelere só quando o 1 aparecer');
      if (e.type === 'lap' && e.seat === me) say(e.lap === m.race.laps - 1 ? 'Última volta!' : `Volta ${e.lap + 1}`, clock(e.time) + (e.best && e.lap > 1 ? ', sua melhor' : ''));
      if (e.type === 'hit' && e.seat === me) say(e.blocked ? 'Escudo segurou!' : e.id ? 'Você foi atingido' : 'Sem motor!', e.by !== me ? 'por ' + name(e.by) : undefined);
      if (e.type === 'hit' && e.by === me && e.seat !== me) say(e.blocked ? 'Bloqueado' : 'Acertou!', name(e.seat));
      if (e.type === 'finish' && e.seat === me) say('Chegou!', clock(e.time));
    };
    return () => { game.onHud = null; game.onRaceEvent = null; };
  }, [game, map]);

  if (loading !== null || !s || !game.match) return null;
  const quiet = results || s.spectate;
  return (
    <div className={'hud' + (quiet ? ' quiet' : '') + (s.dead ? ' dead' : '')}>
      <div className="h-place"><b>{s.place}<sup>º</sup></b><span>de {s.rows.length}</span></div>
      <ol className="h-rows">{s.rows.map((r) => <li key={r.seat} className={(r.me ? 'me' : '') + (r.done ? ' done' : '')}><i style={{ background: r.color }} /><span>{r.name}</span><em>{r.gap}</em></li>)}</ol>
      <div className="h-time"><span ref={time}>0:00.000</span><small>Volta {s.lap}/{s.laps}</small>{s.best > 0 && <small>Melhor {clock(s.best)}</small>}</div>
      <svg className="h-map" viewBox="-4 -4 108 108" aria-hidden>
        <path d={map.path} className="o" /><path d={map.path} className="i" />
        {game.match.race.racers.map((r, i) => <circle key={r.seat} ref={(e) => { dots.current[i] = e; }} r={r.seat === game.match!.mySeat ? 4.4 : 2.9} className={r.seat === game.match!.mySeat ? 'me' : ''} fill={PAINTS[game.match!.setup.cars[r.seat].look.paint][1]} />)}
      </svg>
      <div className="h-speed"><svg viewBox="0 0 220 60" aria-hidden><path d="M6 52H60L96 14H214" pathLength={100} className="b" /><path ref={needle} d="M6 52H60L96 14H214" pathLength={100} className="v" strokeDasharray="100" strokeDashoffset="100" /></svg><span ref={speed}>0</span><small>km/h</small><div ref={boost} className="h-boost">TURBO</div></div>
      {game.match.race.items && <div className={'h-item' + (s.rolling ? ' roll' : s.item ? ' has' : '')} style={{ color: s.item && !s.rolling ? ITEM_COLOR[s.item] : undefined }}>
        {s.rolling ? <div className="reel">{[...ITEMS, ...ITEMS].map((q, i) => <div key={i} style={{ color: ITEM_COLOR[q] }}><ItemIcon item={q} /></div>)}</div> : s.item ? <><ItemIcon item={s.item} /><small>{ITEM_TEXT[s.item]}</small></> : null}
      </div>}
      <div ref={drift} className="h-drift"><i /></div>
      {s.danger && <div className="h-danger">Míssil atrás de você</div>}
      {news && <div key={news.id} className="h-news"><b>{news.text}</b>{news.sub && <span>{news.sub}</span>}</div>}
      {s.count !== null && <div key={s.count} className={'h-count' + (s.count === 0 ? ' go' : '')}>{s.count || 'VAI!'}</div>}
      {(showFps || s.ping > 180) && <div className="h-net">{showFps && <span>{s.fps} fps</span>}{s.ping > 0 && <span className={s.ping > 180 ? 'bad' : ''}>{s.ping} ms</span>}</div>}
      <button className="h-pause" aria-label="Pausar" onClick={() => game.pause()}><svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor" /></svg></button>
      {!quiet && <Touch />}
    </div>
  );
}

/** Botões na tela para celular: dois polegares, aceleração sozinha. */
function Touch() {
  const t = controls.touch, [on, setOn] = useState(t.on || matchMedia('(pointer: coarse)').matches);
  useEffect(() => { const f = () => setOn(true); addEventListener('touchstart', f, { once: true }); return () => { removeEventListener('touchstart', f); Object.assign(t, { on: false, steer: 0, drift: false, fire: false, brake: false }); }; }, [t]);
  useEffect(() => { t.on = on; }, [on, t]);
  if (!on) return null;
  const hold = (down: () => void, up: () => void) => ({ onPointerDown: (e: React.PointerEvent) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); down(); }, onPointerUp: up, onPointerCancel: up, onContextMenu: (e: React.MouseEvent) => e.preventDefault() });
  const steer = (e: React.PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(), v = ((e.clientX - r.left) / r.width) * 2 - 1; t.steer = Math.max(-1, Math.min(1, v * 1.5)); e.currentTarget.style.setProperty('--x', String(Math.max(-1, Math.min(1, v)))); };
  return (
    <div className="touch">
      <div className="t-steer" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); steer(e); }} onPointerMove={(e) => { if (e.buttons) steer(e); }} onPointerUp={(e) => { t.steer = 0; e.currentTarget.style.setProperty('--x', '0'); }} onPointerCancel={(e) => { t.steer = 0; e.currentTarget.style.setProperty('--x', '0'); }}><i /></div>
      <button className="t-brake" {...hold(() => { t.brake = true; }, () => { t.brake = false; })}>Freio</button>
      <button className="t-drift" {...hold(() => { t.drift = true; }, () => { t.drift = false; })}>Deriva</button>
      <button className="t-fire" {...hold(() => { t.fire = true; }, () => { t.fire = false; })}>Item</button>
    </div>
  );
}
void toast;
