import '@fontsource-variable/archivo/wdth.css';
import '@fontsource-variable/archivo/wdth-italic.css';
import { createRoot } from 'react-dom/client';
import { sound } from './audio/sound';
import { Session } from './game/session';
import { get, set, STORE_KEY, storeIn } from './game/store';
import { App } from './ui/App';
import './ui/style.css';
import { Call, insideVeyvox } from './veyvox/call';

const root = createRoot(document.querySelector('#ui')!);
/** Dentro do VeyVox, os ajustes, a música e a sala são dele. */
async function join(): Promise<Call> {
  const call = await Call.open();
  storeIn(await call.recall(STORE_KEY), (text) => call.remember(STORE_KEY, text), call.init.user.displayName);
  sound.outside = { music: (n, v) => call.music(n, v), musicVolume: (v) => call.musicVolume(v), level: () => (call.init.audio.deafened ? 0 : call.init.audio.sfxVolume) };
  call.onAudio = () => sound.level();
  return call;
}
async function start(): Promise<void> {
  const call = insideVeyvox() ? await join() : null, game = new Session(document.querySelector<HTMLCanvasElement>('#c')!, call);
  if (import.meta.env.DEV) Object.assign(window, { game, store: { get, set } });
  root.render(<App game={game} />);
  if (call) { void game.enterCall(); return; }
  const code = /^#sala=([a-z]{5})$/i.exec(location.hash)?.[1];
  if (code) void game.joinRoom(code);
}
start().catch((e: unknown) => {
  console.error(e);
  root.render(<div className="broken"><h1>JACE</h1><p>Este jogo precisa de WebGL, e o navegador não liberou. Ative a aceleração de hardware nas configurações ou tente em outro navegador.</p></div>);
});
