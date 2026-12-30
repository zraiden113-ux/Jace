import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
import {createGamePlugin} from './server.mjs'

// Six browsers, a delayed bridge and one 429, using a virtual clock.
let now=1_800_000_000_000,origin=now,jobs=[],timerId=0
const realNow=Date.now
Date.now=()=>now
class Clock extends Date{static now(){return now}}
const later=(fn,delay)=>{const id=++timerId;jobs.push({id,at:now+delay,fn});return id}
const cancel=id=>{jobs=jobs.filter(j=>j.id!==id)}
const game=createGamePlugin({gameId:'jace',version:'0.10.3',getChannelSpaceId:()=> 'space',
 getProfiles:(_,ids)=>Object.fromEntries(ids.map(id=>[id,{displayName:id}])),isUserInVoice:()=>true,notifyChannel(){}})
const room=game.createRoom('voice','p0').roomId
const clients=[]
function browser(id){
 const events={},els={},requests=[];let driveCount=0,interval,failedAt
 function element(){return {hidden:false,style:{setProperty(){}},classList:{toggle(){}},children:[],setAttribute(k,v){this[k]=v},append(...x){this.children.push(...x)},replaceChildren(){this.children=[]}}}
 const parent={postMessage(m){
  if(m.type==='game:ready')deliver({type:'host:init',roomId:room,user:{id},focused:true})
  if(m.type!=='game:api_request')return
  requests.push({at:now,body:m.body})
  if(m.body?.type==='drive')driveCount++
  const reject=id==='p0'&&m.body?.type==='drive'&&driveCount===3
  if(reject)failedAt=now
  later(()=>{
   if(reject){deliver({type:'host:api_response',requestId:m.requestId,ok:false,status:429,error:'Too many requests'});return}
   try{
    const data=m.endpoint==='command'?game.handleCommand(room,'voice',id,m.body):game.getState(room,'voice',id)
    later(()=>deliver({type:'host:api_response',requestId:m.requestId,ok:true,data}),100)
   }catch(e){later(()=>deliver({type:'host:api_response',requestId:m.requestId,ok:false,status:500,error:e.message}),100)}
  },100)
 }}
 function deliver(data){events.message({data,source:parent})}
 const ctx=new Proxy({},{get:(_,k)=>k.startsWith('create')?()=>({addColorStop(){}}):()=>{}})
 const env={window:{},parent,Date:Clock,performance:{now:()=>now-origin},
  document:{getElementById:n=>els[n]??=element(),querySelector:()=>({getContext:()=>ctx}),createElement:element,createTextNode:x=>x,body:element()},
  innerWidth:800,innerHeight:450,devicePixelRatio:1,Audio:class{},requestAnimationFrame(){},
  setInterval:f=>{interval=f},setTimeout:later,clearTimeout:cancel,addEventListener:(n,f)=>{events[n]=f},console:{warn(){},error(){}}}
 vm.createContext(env)
 for(const name of ['art','track','sound','physics','client'])vm.runInContext(readFileSync(new URL('./web/'+name+'.js',import.meta.url),'utf8'),env)
 return {env,requests,run:s=>vm.runInContext(s,env),poll:()=>interval(),get failedAt(){return failedAt},invalidate:()=>deliver({type:'host:ws_invalidated',roomId:room})}
}
try{
 for(let i=0;i<6;i++)clients.push(browser('p'+i))
 for(let step=0;step<1200;step++){
  now+=50
  const ready=jobs.filter(j=>j.at<=now);jobs=jobs.filter(j=>j.at>now)
  for(const j of ready)j.fn()
  await new Promise(r=>setImmediate(r))
  if(step%20===0)game.tick()
  if(step===80)for(let i=1;i<6;i++)clients[i].run("send('ready')")
  if(step===160)clients[0].run("send('start')")
  if(step>240){
   for(let i=0;i<6;i++){
    const code=step%20<13?'KeyW':step%20<16?'KeyA':'KeyD'
    for(const k of ['KeyW','KeyA','KeyD'])clients[i].env.onkeydown({type:k===code?'keydown':'keyup',code:k,preventDefault(){}})
    if(step%4===0)clients[i].invalidate()
   }
  }
  if(step===300){
   for(const c of clients){
    const speed=c.run('advancePrediction(Math.min(raceClock(),state.clock+MAX_PREDICTION)); predictions.get(uid).car.v')
    assert.ok(speed>0,'local prediction responds before the next server snapshot')
   }
  }
  for(const c of clients)c.poll()
  await new Promise(r=>setImmediate(r))
 }
 for(const c of clients){
  assert.ok(c.requests.length>20)
  for(let i=1;i<c.requests.length;i++)assert.ok(c.requests[i].at-c.requests[i-1].at>=1100,'request pacing')
  assert.ok(c.requests.length<=56,'at most one request per 1.1 seconds')
  assert.ok(c.requests.some(r=>r.body?.events?.length>2),'batched input transitions')
 }
 const first=clients[0],after=first.requests.find(r=>r.at>first.failedAt)
 assert.ok(first.failedAt&&after&&after.at-first.failedAt>=4000,'429 backoff')
 const state=game.getState(room,'voice','p0')
 assert.equal(state.phase,'playing');assert.ok(state.players.every(p=>p.d>100))
 console.log('OK: seis jogadores, chamadas espaçadas, entradas agrupadas e recuperação de 429.',clients.map(c=>c.requests.length))
}finally{Date.now=realNow}
