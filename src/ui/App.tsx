import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { sound } from '../audio/sound';
import { EXHAUSTS, factoryLook, FINISHES, FLAMES, GLOWS, HOODS, KITS, LIVERIES, packLook, PAINTS, POD_COLORS, PODS, readLook, ROOFS, SOUNDS, SPOILERS, TINTS, type Look } from '../game/look';
import type { Session } from '../game/session';
import { get, set, toast, useGame, type Settings } from '../game/store';
import { cleanCode, cleanName, type Rules } from '../net/room';
import { LEVEL_NAMES } from '../sim/bot';
import { CARS, type CarClass } from '../sim/cars';
import { MAX_CARS } from '../sim/race';
import { CIRCUITS, trackOf } from '../sim/tracks';
import { THEMES } from '../three/world/themes';
import { Hud } from './Hud';
import { Logo } from './Logo';
import { clock, outlineOf } from './map';

const photo = (i: number, big = false) => `${import.meta.env.BASE_URL}tracks/${CIRCUITS[i].id}${big ? '' : '-p'}.jpg`;
const ui = (i: number) => THEMES[CIRCUITS[i].id].ui;
const go = (screen: ReturnType<typeof get>['screen']) => { sound.ui('ok'); set({ screen, panel: null }); };
const back = () => { sound.ui('back'); set({ screen: get().room ? 'lobby' : 'title', panel: null }); };

function Button({ children, onClick, kind = '', disabled, title }: { children: ReactNode; onClick: () => void; kind?: string; disabled?: boolean; title?: string }) {
  return <button className={'btn ' + kind} disabled={disabled} title={title} onClick={onClick} onPointerEnter={(e) => { if (e.pointerType === 'mouse') sound.ui('move'); }}><span>{children}</span></button>;
}
function Top({ title, children }: { title: string; children?: ReactNode }) {
  return <header className="top"><button className="back" onClick={back} aria-label="Voltar"><svg viewBox="0 0 24 24"><path d="M15 4 7 12l8 8" fill="none" stroke="currentColor" strokeWidth="3.4" /></svg></button><h1>{title}</h1>{children}</header>;
}
function Pick<T extends string | number>({ label, value, options, onChange, disabled }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; disabled?: boolean }) {
  return <div className="field"><span>{label}</span><div className="pick" role="radiogroup" aria-label={label}>{options.map(([v, t]) => <button key={v} role="radio" aria-checked={v === value} disabled={disabled} onClick={() => { sound.ui('paint'); onChange(v); }}>{t}</button>)}</div></div>;
}
function Step({ label, value, min, max, onChange, disabled }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; disabled?: boolean }) {
  const to = (v: number) => { sound.ui('paint'); onChange(Math.max(min, Math.min(max, v))); };
  return <div className="field"><span>{label}</span><div className="step"><button aria-label={`Menos ${label.toLowerCase()}`} disabled={disabled || value <= min} onClick={() => to(value - 1)}>−</button><b>{value}</b><button aria-label={`Mais ${label.toLowerCase()}`} disabled={disabled || value >= max} onClick={() => to(value + 1)}>+</button></div></div>;
}

// ---- Início
function Title({ game }: { game: Session }) {
  const name = useGame((s) => s.name), look = useGame((s) => s.look), rules = useGame((s) => s.rules);
  return (
    <main className="title">
      <h1 className="brand"><Logo /></h1>
      <nav>
        <button className="first" onClick={() => go('track')} onPointerEnter={() => sound.ui('move')}>Correr</button>
        <button onClick={() => void game.createRoom()} onPointerEnter={() => sound.ui('move')}>Criar sala</button>
        <button onClick={() => { sound.ui('ok'); set({ panel: 'join' }); }} onPointerEnter={() => sound.ui('move')}>Entrar em uma sala</button>
        <button onClick={() => go('garage')} onPointerEnter={() => sound.ui('move')}>Garagem</button>
        <button onClick={() => { sound.ui('ok'); set({ panel: 'settings' }); }} onPointerEnter={() => sound.ui('move')}>Ajustes</button>
      </nav>
      <div className="driver">
        <label>Piloto<input value={name} maxLength={14} placeholder="Seu nome" onChange={(e) => set({ name: e.target.value.slice(0, 14) })} onBlur={(e) => set({ name: e.target.value.trim() ? cleanName(e.target.value) : '' })} /></label>
        <button onClick={() => go('garage')}><b>{CARS[look.car].name}</b><small>Trocar de carro</small></button>
      </div>
      <button className="quick" onClick={() => { sound.ui('ok'); game.solo(); }}><img src={photo(rules.circuit)} alt="" /><span><small>Largar direto em</small><b>{CIRCUITS[rules.circuit].name}</b></span></button>
    </main>
  );
}

// ---- Garagem
const STATS: [keyof (typeof CARS)[0]['stats'], string][] = [['speed', 'Velocidade'], ['accel', 'Aceleração'], ['turn', 'Curva'], ['grip', 'Aderência'], ['boost', 'Turbo']];
const CLASSES: CarClass[] = ['Compacto', 'Sedã', 'Utilitário', 'Esportivo', 'Clássico', 'Hiper'];
const TABS: [string, string][] = [['car', 'Carro'], ['paint', 'Pintura'], ['livery', 'Adesivos'], ['pods', 'Foguetes'], ['body', 'Carroceria'], ['roof', 'Teto e capô'], ['exhaust', 'Escape'], ['glow', 'Luzes'], ['sound', 'Som']];

function Swatches({ label, list, value, onChange, fallback }: { label: string; list: [string, string][]; value: number; onChange: (v: number) => void; fallback?: string }) {
  return <div className="opt"><h3>{label}<em>{list[value][0]}</em></h3><div className="swatches">{list.map(([n, c], i) => <button key={n} aria-label={n} title={n} aria-pressed={i === value} style={{ background: c || fallback }} onClick={() => { sound.ui('paint'); onChange(i); }} />)}</div></div>;
}
function Chips({ label, list, value, onChange }: { label: string; list: string[]; value: number; onChange: (v: number) => void }) {
  return <div className="opt"><h3>{label}</h3><div className="chips">{list.map((n, i) => <button key={n} aria-pressed={i === value} onClick={() => { sound.ui('paint'); onChange(i); }}>{n}</button>)}</div></div>;
}
function Garage({ game }: { game: Session }) {
  const look = useGame((s) => s.look), tab = useGame((s) => s.tab), room = useGame((s) => s.room), car = CARS[look.car];
  const put = (v: Partial<Look>) => { const next = { ...get().look, ...v }; set({ look: next, looks: { ...get().looks, [next.car]: packLook(next) } }); game.room?.setMe({ look: next }); };
  const choose = (i: number) => { sound.ui('ok'); const saved = get().looks[i], next = saved ? readLook(saved) : factoryLook(i); set({ look: next }); game.room?.setMe({ look: next }); };
  const random = () => { sound.ui('paint'); const r = (n: number) => Math.floor(Math.random() * n); put({ paint: r(PAINTS.length), finish: r(FINISHES.length), livery: r(LIVERIES.length), accent: r(PAINTS.length), pod: r(PODS.length), podColor: r(POD_COLORS.length), glow: r(GLOWS.length), spoiler: r(SPOILERS.length), kit: r(KITS.length), hood: r(HOODS.length), roof: r(ROOFS.length), exhaust: r(EXHAUSTS.length), flame: r(FLAMES.length), tint: r(TINTS.length), number: r(99) + 1, sound: r(SOUNDS.length) }); };
  const c = <K extends keyof Look>(k: K) => ({ value: look[k], onChange: (v: number) => put({ [k]: v }) });
  return (
    <main className="garage">
      <Top title="Garagem"><div className="grow" /><Button onClick={random}>Sortear tudo</Button><Button onClick={() => { sound.ui('back'); put(factoryLook(look.car)); }}>Voltar ao de fábrica</Button>{room && <Button kind="go" onClick={back}>Voltar à sala</Button>}</Top>
      <section className="spec"><h2>{car.name}</h2><p>{car.blurb}</p><dl>{STATS.map(([k, t]) => <div key={k}><dt>{t}</dt><dd><i style={{ '--v': car.stats[k] / 10 } as CSSProperties} /></dd></div>)}</dl></section>
      <section className="bench">
        <div className="tabs" role="tablist">{TABS.map(([id, t]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => { sound.ui('move'); set({ tab: id }); }}>{t}</button>)}</div>
        <div className="opts" key={tab}>
          {tab === 'car' && CLASSES.map((cls) => <div className="opt" key={cls}><h3>{cls}</h3><div className="cars">{CARS.map((q, i) => q.cls === cls && <button key={q.id} aria-pressed={i === look.car} onClick={() => choose(i)}>{q.name}</button>)}</div></div>)}
          {tab === 'paint' && <><Swatches label="Cor" list={PAINTS} {...c('paint')} /><Chips label="Acabamento" list={FINISHES} {...c('finish')} /><Chips label="Vidros" list={TINTS} {...c('tint')} /></>}
          {tab === 'livery' && <><Chips label="Desenho" list={LIVERIES} {...c('livery')} /><Swatches label="Segunda cor" list={PAINTS} {...c('accent')} /><div className="opt"><Step label="Número" min={0} max={99} {...c('number')} /></div></>}
          {tab === 'pods' && <><Chips label="Foguetes laterais" list={PODS} {...c('pod')} /><Swatches label="Cor dos foguetes" list={POD_COLORS} fallback={PAINTS[look.paint][1]} {...c('podColor')} /><Swatches label="Chama" list={FLAMES} {...c('flame')} /></>}
          {tab === 'body' && <><Chips label="Aerofólio" list={SPOILERS} {...c('spoiler')} /><Chips label="Kit de carroceria" list={KITS} {...c('kit')} /></>}
          {tab === 'roof' && <><Chips label="Teto" list={ROOFS} {...c('roof')} /><Chips label="Capô" list={HOODS} {...c('hood')} /></>}
          {tab === 'exhaust' && <><Chips label="Escape" list={EXHAUSTS} {...c('exhaust')} /><Swatches label="Chama" list={FLAMES} {...c('flame')} /></>}
          {tab === 'glow' && <Swatches label="Luz embaixo do carro" list={GLOWS} {...c('glow')} />}
          {tab === 'sound' && <><Chips label="Som no porta-malas" list={SOUNDS} {...c('sound')} /><p className="note">É só para mostrar: aparece na garagem e na sala. Na corrida o porta-malas vai fechado.</p></>}
        </div>
      </section>
    </main>
  );
}

// ---- Pistas
function RulesForm({ rules, onChange, people = 1, disabled }: { rules: Rules; onChange: (r: Partial<Rules>) => void; people?: number; disabled?: boolean }) {
  const most = MAX_CARS - people;
  return <div className="rules">
    <Step label="Voltas" value={rules.laps} min={1} max={9} disabled={disabled} onChange={(laps) => onChange({ laps })} />
    <Step label="Bots" value={Math.min(most, rules.bots)} min={people > 1 ? 0 : 1} max={most} disabled={disabled} onChange={(bots) => onChange({ bots })} />
    <Pick label="Nível dos bots" value={rules.level} options={LEVEL_NAMES.map((n, i) => [i as Rules['level'], n])} disabled={disabled} onChange={(level) => onChange({ level })} />
    <Pick label="Itens" value={rules.items ? 1 : 0} options={[[1, 'Com itens'], [0, 'Só corrida']]} disabled={disabled} onChange={(v) => onChange({ items: !!v })} />
  </div>;
}
function Tracks({ rules, onChange, children }: { rules: Rules; onChange: (r: Partial<Rules>) => void; children: ReactNode }) {
  const records = useGame((s) => s.records), i = rules.circuit, c = CIRCUITS[i], r = records[c.id], strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d && !(e.target instanceof HTMLInputElement)) { sound.ui('move'); onChange({ circuit: (i + d + CIRCUITS.length) % CIRCUITS.length }); } };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  });
  useEffect(() => { const s = strip.current, b = s?.children[i] as HTMLElement | undefined; if (s && b) s.scrollTo({ left: b.offsetLeft - (s.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' }); }, [i]);
  return (
    <div className="tracks" style={{ '--ui': ui(i) } as CSSProperties}>
      <img key={i} className="bg" src={photo(i, true)} alt="" />
      <section className="about" key={c.id}><h2>{c.name}</h2><p className="place">{c.place}</p><p>{c.blurb}</p>
        <dl><div><dt>Extensão</dt><dd>{(lengthOf(i) / 1000).toFixed(1).replace('.', ',')} km</dd></div><div><dt>Dificuldade</dt><dd className="pips" aria-label={`${c.difficulty} de 5`}>{[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= c.difficulty ? 'on' : ''} />)}</dd></div><div><dt>Sua melhor volta</dt><dd>{r?.lap ? clock(r.lap) : 'Ainda não correu'}</dd></div></dl></section>
      <svg className="plan" viewBox="0 0 100 100" aria-hidden key={'m' + i}><path d={outlineOf(i).path} className="o" /><path d={outlineOf(i).path} className="i" pathLength={100} /></svg>
      <aside>{children}</aside>
      <div className="strip" ref={strip}>{CIRCUITS.map((q, k) => <button key={q.id} aria-pressed={k === i} style={{ '--ui': ui(k) } as CSSProperties} onClick={() => { sound.ui('move'); onChange({ circuit: k }); }}><img src={photo(k)} alt="" loading="lazy" /><b>{q.name}</b>{q.isNew && <em>Nova</em>}</button>)}</div>
    </div>
  );
}
const lengthOf = (i: number) => trackOf(i).length;
function TrackScreen({ game }: { game: Session }) {
  const rules = useGame((s) => s.rules), change = (r: Partial<Rules>) => set({ rules: { ...get().rules, ...r } });
  return <main className="full"><Top title="Escolha a pista" /><Tracks rules={rules} onChange={change}><RulesForm rules={rules} onChange={change} /><Button kind="go big" onClick={() => { sound.ui('ok'); game.solo(); }}>Largar</Button></Tracks></main>;
}

// ---- Sala
function Lobby({ game }: { game: Session }) {
  const call = useGame((s) => s.call);
  const room = useGame((s) => s.room), labels = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let id = 0;
    const tick = () => { id = requestAnimationFrame(tick); const box = labels.current; if (box) game.garage.labels.forEach((l, i) => { const e = box.children[i] as HTMLElement | undefined; if (e) e.style.transform = `translate(${l.x.toFixed(1)}px,${l.y.toFixed(1)}px) translate(-50%,-100%)`; }); };
    tick(); return () => cancelAnimationFrame(id);
  }, [game]);
  if (!room) return null;
  const { state, host, me } = room, mine = state.players.find((p) => p.id === me), c = CIRCUITS[state.rules.circuit], link = `${location.origin}${location.pathname}#sala=${room.code}`, missing = state.players.filter((p) => !p.ready).length;
  const copy = async (text: string, done: string) => { sound.ui('ok'); try { await navigator.clipboard.writeText(text); toast(done); } catch { toast(text); } };
  const share = () => { if (navigator.share && matchMedia('(pointer: coarse)').matches) void navigator.share({ title: 'JACE', text: 'Corre comigo no JACE', url: link }).catch(() => {}); else void copy(link, 'Link copiado. Mande para a galera.'); };
  return (
    <main className="lobby">
      <div className="labels" ref={labels} aria-hidden>{state.players.map((p) => <div key={p.id} className={p.ready ? 'ok' : ''}>{p.name}<small>{p.id === 0 ? 'criou a sala' : p.ready ? 'pronto' : 'se arrumando'}</small></div>)}</div>
      <header className="top"><button className="back" onClick={() => { sound.ui('back'); game.leaveRoom(); }} aria-label="Sair da sala"><svg viewBox="0 0 24 24"><path d="M15 4 7 12l8 8" fill="none" stroke="currentColor" strokeWidth="3.4" /></svg></button>
        {call ? <div className="grow" /> : <><div className="code"><small>Código da sala</small><button onClick={() => void copy(room.code, 'Código copiado.')} title="Copiar o código">{room.code}</button></div><Button onClick={share}>Convidar</Button><div className="grow" /></>}<Button onClick={() => { sound.ui('ok'); set({ panel: 'settings' }); }}>Ajustes</Button></header>
      <ul className="people">{state.players.map((p) => <li key={p.id} className={p.id === me ? 'me' : ''}><i className={p.ready ? 'on' : ''} /><b>{p.name}</b><span>{CARS[p.look.car].name}</span>{p.id !== 0 && <small>{p.ping ? p.ping + ' ms' : ''}</small>}{host && p.id !== 0 && <button aria-label={`Remover ${p.name}`} title="Remover" onClick={() => { sound.ui('back'); game.room?.kick(p.id); }}>×</button>}</li>)}</ul>
      {state.racing && !host && <p className="running">Tem corrida rolando. Você entra na próxima.</p>}
      <footer>
        <button className="chosen" disabled={!host} onClick={() => { sound.ui('ok'); set({ panel: 'tracks' }); }}><img src={photo(state.rules.circuit)} alt="" /><span><b>{c.name}</b><small>{state.rules.laps} {state.rules.laps === 1 ? 'volta' : 'voltas'}, {Math.min(state.rules.bots, MAX_CARS - state.players.length)} bots, {state.rules.items ? 'com itens' : 'sem itens'}</small>{host && <em>Trocar pista e regras</em>}</span></button>
        <div className="grow" />
        <Button kind="big" onClick={() => go('garage')}>Mexer no carro</Button>
        {host ? <Button kind="go big" disabled={state.racing || missing > 0 || (state.players.length < 2 && !state.rules.bots)} onClick={() => { sound.ui('ok'); game.room?.start(); }}>{state.racing ? 'Corrida em andamento' : missing ? `Falta${missing > 1 ? 'm' : ''} ${missing} ficar pronto` : 'Largar'}</Button>
          : <Button kind={'big ' + (mine?.ready ? '' : 'go')} onClick={() => { sound.ui(mine?.ready ? 'back' : 'ok'); game.room?.setMe({ ready: !mine?.ready }); }}>{mine?.ready ? 'Espera, ainda não' : 'Estou pronto'}</Button>}
      </footer>
    </main>
  );
}

// ---- Janelas
function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const old = document.activeElement as HTMLElement | null; (box.current?.querySelector('input,button.go,button') as HTMLElement | null)?.focus(); const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }; addEventListener('keydown', key, true); return () => { removeEventListener('keydown', key, true); old?.focus?.(); }; }, [onClose]);
  return <div className="veil" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><div className={'sheet' + (wide ? ' wide' : '')} role="dialog" aria-modal aria-label={title} ref={box}><h2>{title}</h2>{children}</div></div>;
}
const shut = () => { sound.ui('back'); set({ panel: null }); };
function Join({ game }: { game: Session }) {
  const [code, setCode] = useState(''), busy = useGame((s) => s.busy), name = useGame((s) => s.name);
  return <Sheet title="Entrar em uma sala" onClose={shut}><form onSubmit={(e) => { e.preventDefault(); void game.joinRoom(code); }}>
    <label className="line">Código da sala<input className="codein" value={code} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="ABCDE" onChange={(e) => setCode(cleanCode(e.target.value))} /></label>
    <label className="line">Seu nome<input value={name} maxLength={14} placeholder="Piloto" onChange={(e) => set({ name: e.target.value.slice(0, 14) })} /></label>
    <div className="row"><Button onClick={shut}>Cancelar</Button><button className="btn go" disabled={code.length < 5 || !!busy}><span>Entrar</span></button></div></form></Sheet>;
}
function SettingsForm() {
  const s = useGame((q) => q.settings), put = (v: Partial<Settings>) => set({ settings: { ...get().settings, ...v } });
  const slide = (label: string, k: 'fx' | 'music' | 'shake') => <label className="line slide">{label}<input type="range" min={0} max={1} step={0.05} value={s[k]} style={{ '--v': s[k] } as CSSProperties} onChange={(e) => put({ [k]: Number(e.target.value) })} /><b>{Math.round(s[k] * 100)}%</b></label>;
  return <>
    <Pick label="Gráficos" value={s.quality} options={[['low', 'Leve'], ['medium', 'Médio'], ['high', 'Alto']]} onChange={(quality) => put({ quality })} />
    <Pick label="Nitidez automática" value={s.auto ? 1 : 0} options={[[1, 'Ligada'], [0, 'Desligada']]} onChange={(v) => put({ auto: !!v })} />
    {slide('Efeitos', 'fx')}{slide('Música', 'music')}{slide('Tremor da câmera', 'shake')}
    <Pick label="Nomes sobre os carros" value={s.tags ? 1 : 0} options={[[1, 'Mostrar'], [0, 'Esconder']]} onChange={(v) => put({ tags: !!v })} />
    <Pick label="Contador de FPS" value={s.fps ? 1 : 0} options={[[1, 'Mostrar'], [0, 'Esconder']]} onChange={(v) => put({ fps: !!v })} />
  </>;
}
const KEYS: [string, string][] = [['W ou ↑', 'Acelerar'], ['S ou ↓', 'Frear e dar ré'], ['A D ou ← →', 'Virar'], ['Espaço ou Shift', 'Derivar na curva. Solte para ganhar turbo'], ['E ou X', 'Usar o item'], ['C', 'Olhar para trás'], ['Esc ou P', 'Pausar']];
const KeyList = () => <dl className="keys">{KEYS.map(([k, t]) => <div key={k}><dt>{k}</dt><dd>{t}</dd></div>)}</dl>;

function Results({ game }: { game: Session }) {
  const r = useGame((s) => s.results), room = useGame((s) => s.room);
  if (!r) return null;
  const word = r.place === 1 ? 'Você venceu!' : `${r.place}º lugar`;
  return <div className={'results' + (r.place === 1 ? ' win' : '')}><div>
    <h2>{word}</h2>{(r.newLap || r.newRace) && <p className="rec">{r.newRace ? 'Seu melhor tempo de corrida nesta pista' : 'Sua volta mais rápida nesta pista'}</p>}
    <table><thead><tr><th /><th>Piloto</th><th>Carro</th><th>Melhor volta</th><th>Tempo</th></tr></thead><tbody>{r.rows.map((q, i) => <tr key={q.seat} className={q.me ? 'me' : ''}><td>{i + 1}</td><td><i style={{ background: q.color }} />{q.name}</td><td>{CARS[q.car].name}</td><td>{q.best > 0 ? clock(q.best) : ''}</td><td>{q.time > 0 ? clock(q.time) : q.gone ? 'saiu' : r.over ? 'não chegou' : 'na pista'}</td></tr>)}</tbody></table>
    <div className="row">{!room && <Button onClick={() => { sound.ui('back'); game.leave(); }}>Escolher outra pista</Button>}{room ? <Button kind="go big" onClick={() => { sound.ui('ok'); game.leave(); }}>Voltar à sala</Button> : <Button kind="go big" onClick={() => { sound.ui('ok'); game.restart(); }}>Correr de novo</Button>}</div></div></div>;
}
function Loading() {
  const i = useGame((s) => s.loading), room = useGame((s) => s.room), seen = useGame((s) => s.seenHelp);
  useEffect(() => () => set({ seenHelp: true }), []);
  if (i === null) return null;
  return <div className="loading" style={{ '--ui': ui(i) } as CSSProperties}><img src={photo(i, true)} alt="" /><div><h2>{CIRCUITS[i].name}</h2><p>{CIRCUITS[i].place}</p>{room?.waiting.length ? <p className="wait">Esperando {room.waiting.join(', ')}</p> : null}</div>{!matchMedia('(pointer: coarse)').matches && !seen && <KeyList />}<i className="bar" /></div>;
}

export function App({ game }: { game: Session }) {
  const { screen, panel, toast: t, busy, room, results, call } = useGame();
  const drag = useRef<{ x: number; y: number } | null>(null);
  return (
    <div className={'app ' + screen}
      onPointerDown={(e) => { if ((e.target as HTMLElement).closest('button,input,a,.bench,.sheet,.people,.strip,aside')) return; drag.current = { x: e.clientX, y: e.clientY }; }}
      onPointerMove={(e) => { if (drag.current && e.buttons) { game.garage.drag(e.clientX - drag.current.x, e.clientY - drag.current.y); drag.current = { x: e.clientX, y: e.clientY }; } }}
      onPointerUp={() => { drag.current = null; }}
      onWheel={(e) => { if (!(e.target as HTMLElement).closest('.bench,.sheet,.strip,aside,.results')) game.garage.wheel(e.deltaY); }}>
      {screen === 'title' && (call ? <main className="calling"><Logo /><p>Entrando na sala da chamada…</p><Button onClick={() => game.leaveRoom()}>Sair</Button></main> : <Title game={game} />)}
      {screen === 'garage' && <Garage game={game} />}
      {screen === 'track' && <TrackScreen game={game} />}
      {screen === 'lobby' && <Lobby game={game} />}
      {screen === 'race' && <><Hud game={game} /><Loading /></>}
      {results && <Results game={game} />}
      {panel === 'join' && <Join game={game} />}
      {panel === 'settings' && <Sheet title="Ajustes" onClose={shut} wide><SettingsForm /><h3>Controles</h3><KeyList /><div className="row"><Button kind="go" onClick={shut}>Pronto</Button></div></Sheet>}
      {panel === 'tracks' && room && <div className="full over"><Top title="Pista e regras" /><Tracks rules={room.state.rules} onChange={(r) => { game.room?.setRules(r); }}><RulesForm rules={room.state.rules} people={room.state.players.length} onChange={(r) => { game.room?.setRules(r); }} /><Button kind="go big" onClick={shut}>Usar esta pista</Button></Tracks></div>}
      {panel === 'pause' && <Sheet title={room ? 'Menu' : 'Pausado'} onClose={() => game.resume()} wide><div className="row stack"><Button kind="go big" onClick={() => game.resume()}>Continuar</Button>{!room && <Button kind="big" onClick={() => game.restart()}>Recomeçar</Button>}<Button kind="big" onClick={() => (room ? game.leaveRoom() : game.leave())}>{room ? 'Sair da sala' : 'Sair da corrida'}</Button></div><SettingsForm /><KeyList /></Sheet>}
      {busy && <div className="veil"><div className="busy">{busy}</div></div>}
      {t && <div key={t.id} className={'toast' + (t.bad ? ' bad' : '')} role="status">{t.text}</div>}
    </div>
  );
}
