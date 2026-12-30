import vm from 'node:vm'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createGamePlugin} from './server.mjs'
const host={gameId:'jace',version:'1.0.0',getProfiles:()=>({}),isUserInVoice:()=>true,getChannelSpaceId:()=>1,notifyChannel(){}}
const plugin=createGamePlugin(host)
const roomId=plugin.createRoom('v','a').roomId
function client(id){
 let events={},elements={},frames=[],songs=[],messages=[],drawTime=performance.now()
 function el(){return {hidden:false,style:{setProperty(){}},classList:{toggle(){}},children:[],setAttribute(k,v){this[k]=v},append(...a){this.children.push(...a)},replaceChildren(){this.children=[]}}}
 let g=new Proxy({},{get:(_,k)=>k.startsWith('create')?()=>({addColorStop(){}}):()=>{}})
 const parent={postMessage(m){
  messages.push(m)
  if(m.type==='game:ready')message({type:'host:init',protocolVersion:1,user:{id},roomId,focused:true,visible:true,features:{keyEvents:1,presentation:1}})
  if(m.type==='game:audio_music_play')songs.push(m.assetPath)
  if(m.type==='game:api_request'){
   let data=m.endpoint==='command'?plugin.handleCommand(roomId,'v',id,m.body):plugin.getState(roomId,'v',id)
   message({type:'host:api_response',requestId:m.requestId,ok:true,data})
  }
 }}
 function message(data){events.message({data,source:parent})}
 const env={window:{},parent,document:{getElementById:n=>elements[n]??=Object.assign(el(),{hidden:n==='audioPanel'}),querySelector:()=>({getContext:()=>g}),createElement:el,createTextNode:x=>x,body:el()},innerWidth:1366,innerHeight:768,devicePixelRatio:1,Audio:class{},requestAnimationFrame:f=>frames.push(f),setInterval(){},performance,clearTimeout,setTimeout,addEventListener:(n,f)=>events[n]=f}
 vm.createContext(env)
 for(let n of ['art','track','sound','physics','client'])vm.runInContext(readFileSync(new URL('./web/'+n+'.js',import.meta.url),'utf8'),env)
 return {elements,songs,messages,message,events,draw:()=>frames.shift()(drawTime+=110),sync:()=>vm.runInContext('next=0;lastRequest=-Infinity;retryAt=0;poll()',env),env,run:s=>vm.runInContext(s,env)}
}
const flush=()=>new Promise(r=>setImmediate(r))
const a=client('a')
await flush()
assert.deepEqual(Array.from(a.messages.find(m=>m.type==='game:set_keys').codes),['KeyW','KeyA','KeyS','KeyD','KeyX','Escape'])
a.events.keydown({type:'keydown',code:'KeyV',repeat:false})
assert.equal(a.messages.at(-1).type,'game:key_event')
assert.equal(a.messages.at(-1).down,true)
assert.equal(a.elements.start.disabled,false)
assert.match(a.elements.start.textContent,/5 bots/)
assert.equal(a.elements.models.children.length,13)
assert.equal(a.elements.colors.children.length,24)
assert.ok(a.elements.colors.children.some(b=>b.title==='Vermelho'))
assert.ok(a.elements.colors.children.some(b=>b.title==='Verde'))
assert.ok(a.elements.colors.children.some(b=>b.title==='Preto'))
assert.deepEqual(a.songs,['menu.wav'])
a.message({type:'host:storage_response',requestId:'audio_prefs',key:'jace.audio.v1',value:'{"master":0.4,"music":0.5,"effects":0.7,"muted":false}'})
assert.equal(a.elements.volumeMaster.value,40)
a.elements.sound.onclick()
assert.equal(a.elements.sound['aria-expanded'],'true')
a.elements.volumeMaster.oninput({target:{value:60}})
assert.equal(a.elements.volumeMasterValue.textContent,'60%')
a.message({type:'host:storage_response',requestId:'audio_prefs',key:'jace.audio.v1',value:'{"master":0.1}'})
assert.equal(a.elements.volumeMaster.value,60)
await new Promise(r=>setTimeout(r,130))
assert.ok(a.messages.some(m=>m.type==='game:audio_music_volume'&&Math.abs(m.volume-.3)<.001))
assert.deepEqual(a.elements.tracks.children.map(b=>b.children[0].textContent),['3,26 km','3,65 km','4,03 km'])
const b=client('b')
await flush()
await a.sync()
a.draw();b.draw()
b.elements.colors.children.find(b=>b.title==='Preto').onclick();await b.sync();await flush()
assert.equal(b.run('me.color'),'#151820')
a.elements.bots.onclick();await a.sync();await flush()
a.elements.tracks.children[2].onclick();await a.sync();await flush()
b.elements.models.children[3].onclick();await b.sync();await flush()
b.elements.start.onclick();await b.sync();await flush()
await a.sync();assert.equal(a.elements.start.disabled,false)
a.elements.start.onclick();await a.sync();await flush();await b.sync()
for(let c of [a,b]){
 c.draw()
 assert.equal(c.elements.hud.hidden,false)
 assert.ok(c.elements.mapRoad.d)
 assert.match(c.elements.mapRacers.innerHTML,/<circle/)
 assert.equal(c.songs[0],'menu.wav')
 assert.equal(c.songs.at(-1),'music2.wav')
 assert.ok(c.messages.some(m=>m.type==='game:set_presentation'&&m.keepAwake))
 c.elements.touchGas.onpointerdown({pointerId:1,preventDefault(){}})
 c.elements.touchLeft.onpointerdown({pointerId:2,preventDefault(){}})
 assert.equal(c.run('key'),3)
 c.elements.touchLeft.onpointercancel({pointerId:2})
 assert.equal(c.run('key'),1)
 c.message({type:'host:focus_changed',focused:false})
 assert.equal(c.run('key'),0)
 c.message({type:'host:focus_changed',focused:true})
 c.env.onkeydown({type:'keydown',code:'KeyW',preventDefault(){}})
 await c.sync()
}
await new Promise(r=>setTimeout(r,400))
assert.ok(a.messages.some(m=>m.type==='game:storage_set'&&JSON.parse(m.value).master===.6))
assert.ok(a.messages.some(m=>m.type==='game:audio_music_volume'))
a.elements.muteAudio.onclick()
assert.equal(a.messages.at(-1).type,'game:audio_music_pause')
a.elements.muteAudio.onclick()
assert.equal(a.messages.at(-1).type,'game:audio_music_play')
console.log('OK: duas interfaces, garagem, bots, confirmação, pista, comando de áudio e teclado.')
