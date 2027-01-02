/** Ensaio do VeyVox: `npm run build && npm run veyvox`. Duas pessoas na mesma chamada, com o iframe e a política dele. */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, normalize } from 'node:path';

const PORT = 5190, here = `http://localhost:${PORT}`, root = new URL('../', import.meta.url);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json' };
const CSP = `default-src 'none'; script-src ${here} 'wasm-unsafe-eval'; style-src ${here} 'unsafe-inline'; img-src ${here} data: blob:; media-src ${here} blob:; font-src ${here}; worker-src blob:; connect-src 'none'`;
const PAGE = `<!doctype html><meta charset=utf-8><title>Ensaio do VeyVox</title><style>body{margin:0;background:#222;display:flex;height:100vh;gap:4px}iframe{flex:1;border:0;height:100%}</style><script type=module>
import { createGamePlugin } from '/plugin/server.mjs';
const names={ana:'Ana',bia:'Bia'},log=window.log=[],stores={},ports={},frames={};let online=new Set();
const host={gameId:'jace',version:'1',getChannelSpaceId:()=>'s',isUserInVoice:()=>true,getProfiles:(s,ids)=>Object.fromEntries(ids.map(i=>[i,{userId:i,username:i,displayName:names[i],nickname:null}])),notifyChannel:()=>{for(const f of Object.values(frames))f.contentWindow?.postMessage({type:'host:ws_invalidated'},'*')}};
const plugin=window.plugin=createGamePlugin(host);setInterval(()=>plugin.tick(),1000);const {roomId}=plugin.createRoom('c','ana');
const peers=()=>{for(const u in ports)ports[u].postMessage({type:'host:realtime_peers',seat:0,peers:Object.keys(names).filter(o=>o!==u&&online.has(o)).map(o=>({userId:o,displayName:names[o],connected:true,seat:1}))})};
window.add=u=>{const f=frames[u]=document.createElement('iframe');f.sandbox='allow-scripts allow-pointer-lock';f.src='/game/index.html?r='+roomId;f.dataset.u=u;document.body.append(f)};
window.drop=u=>{frames[u].remove();delete frames[u];delete ports[u];online.delete(u);peers()};
addEventListener('message',e=>{const u=Object.keys(frames).find(k=>frames[k].contentWindow===e.source),m=e.data;if(!u)return;if(m.type==='ensaio:erro'){(window.errs??=[]).push([u,m.t]);console.log(u,m.t);return}const say=(x,t=[])=>e.source.postMessage(x,'*',t);
 if(m.type!=='game:key_event')log.push([u,m.type,m.body?.type??m.assetPath??m.endpoint??'']);
 if(m.type==='game:ready')say({type:'host:init',protocolVersion:1,user:{id:u,displayName:names[u]},audio:{deafened:false,sfxVolume:.5},features:{realtime:1,realtimePort:1}});
 if(m.type==='game:storage_get')say({type:'host:storage_response',requestId:m.requestId,ok:true,value:stores[u+m.key]??null});
 if(m.type==='game:storage_set')stores[u+m.key]=m.value;
 if(m.type==='game:api_request'){try{const data=m.endpoint==='state'?plugin.getState(roomId,'c',u,{}):plugin.handleCommand(roomId,'c',u,m.body,{});say({type:'host:api_response',requestId:m.requestId,ok:true,data})}catch(x){say({type:'host:api_response',requestId:m.requestId,ok:false,code:x.message})}}
 if(m.type==='game:leave_room')drop(u);
 if(m.type==='game:realtime_open'){const c=new MessageChannel();ports[u]=c.port1;say({type:'host:realtime_opened',requestId:m.requestId,ok:true,selfId:u},[c.port2]);let n=0,t=performance.now();
  c.port1.onmessage=({data:q})=>{if(q.type!=='game:realtime_send')return;n+=q.to==='all'?1:q.to.length;if(performance.now()-t>1000){window.rate={...window.rate,[u]:n};n=0;t=performance.now()}for(const o of q.to==='all'?Object.keys(ports).filter(o=>o!==u):q.to){const d=typeof q.data==='string'?q.data:q.data.slice(0);setTimeout(()=>ports[o]?.postMessage({type:'host:realtime_message',from:u,channel:q.channel,data:d}),25)}};
  online.add(u);setTimeout(()=>{c.port1.postMessage({type:'host:realtime_state',state:'open'});peers()},60)}
});
add('ana');setTimeout(()=>add('bia'),1500);
</script>`;

createServer(async (q, r) => {
  const path = decodeURIComponent(new URL(q.url, here).pathname);
  if (path === '/') { r.setHeader('content-type', 'text/html'); r.end(PAGE); return; }
  // Dentro do iframe isolado o erro não aparece em lugar nenhum: este script conta para a página de fora.
  if (path === '/game/erros.js') { r.setHeader('content-type', 'text/javascript'); r.end(`const say=(t)=>parent.postMessage({type:'ensaio:erro',t},'*');say('abriu');addEventListener('error',e=>say((e.message||'não carregou '+(e.target.src||e.target.href))+' '+(e.filename??'')),true);addEventListener('unhandledrejection',e=>say(String(e.reason?.stack??e.reason)));addEventListener('securitypolicyviolation',e=>say('política: '+e.violatedDirective+' '+e.blockedURI))`); return; }
  const file = path.startsWith('/game/') ? 'dist/' + path.slice(6) : path === '/plugin/server.mjs' ? 'plugin/server.mjs' : '';
  if (!file || normalize(file).includes('..')) { r.statusCode = 404; r.end(); return; }
  try {
    let data = await readFile(new URL(file, root));
    if (file.startsWith('dist/') && file.endsWith('.js')) data = Buffer.concat([Buffer.from('delete globalThis.RTCPeerConnection;'), data]);
    if (file === 'dist/index.html') data = String(data).replace('<head>', '<head><script src="./erros.js"></script>');
    r.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
    if (file.startsWith('dist/')) { r.setHeader('content-security-policy', CSP); r.setHeader('access-control-allow-origin', '*'); }
    r.end(data);
  } catch { r.statusCode = 404; r.end(); }
}).listen(PORT, '127.0.0.1', () => console.log(here));
