import vm from 'node:vm'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createGamePlugin} from './server.mjs'
const host={gameId:'jace',version:'1.0.0',getProfiles:()=>({}),isUserInVoice:()=>true,getChannelSpaceId:()=>1,notifyChannel(){}}
const plugin=createGamePlugin(host)
const roomId=plugin.createRoom('v','a').roomId
function client(id){
 let events={},elements={},frames=[],songs=[],messages=[]
 function el(){return {hidden:false,style:{setProperty(){}},classList:{toggle(){}},children:[],append(...a){this.children.push(...a)},replaceChildren(){this.children=[]}}}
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
 const env={window:{},parent,document:{getElementById:n=>elements[n]??=el(),querySelector:()=>({getContext:()=>g}),createElement:el,createTextNode:x=>x,body:el()},innerWidth:1366,innerHeight:768,devicePixelRatio:1,Audio:class{},requestAnimationFrame:f=>frames.push(f),setInterval(){},performance,clearTimeout,setTimeout,addEventListener:(n,f)=>events[n]=f}
 vm.createContext(env)
 for(let n of ['art','track','sound','physics','client'])vm.runInContext(readFileSync(new URL('./web/'+n+'.js',import.meta.url),'utf8'),env)
 return {elements,songs,messages,message,events,draw:()=>frames.shift()(performance.now()),sync:()=>vm.runInContext('next=0;lastRequest=-Infinity;retryAt=0;poll()',env),env,run:s=>vm.runInContext(s,env)}
}
const flush=()=>new Promise(r=>setImmediate(r))
const a=client('a')
await flush()
assert.deepEqual(Array.from(a.messages.find(m=>m.type==='game:set_keys').codes),['KeyW','KeyA','KeyS','KeyD','Escape'])
a.events.keydown({type:'keydown',code:'KeyV',repeat:false})
assert.equal(a.messages.at(-1).type,'game:key_event')
assert.equal(a.messages.at(-1).down,true)
assert.equal(a.elements.start.disabled,false)
assert.match(a.elements.start.textContent,/5 bots/)
assert.equal(a.elements.models.children.length,13)
assert.deepEqual(a.elements.tracks.children.map(b=>b.children[0].textContent),['3,26 km','3,65 km','4,03 km'])
const b=client('b')
await flush()
await a.sync()
a.draw();b.draw()
a.elements.bots.onclick();await a.sync();await flush()
a.elements.tracks.children[2].onclick();await a.sync();await flush()
b.elements.models.children[3].onclick();await b.sync();await flush()
b.elements.start.onclick();await b.sync();await flush()
await a.sync();assert.equal(a.elements.start.disabled,false)
a.elements.start.onclick();await a.sync();await flush();await b.sync()
for(let c of [a,b]){
 c.draw()
 assert.equal(c.elements.hud.hidden,false)
 assert.deepEqual(c.songs,['music2.wav'])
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
console.log('OK: duas interfaces, garagem, bots, confirmação, pista, comando de áudio e teclado.')
