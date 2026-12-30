import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
import {createGamePlugin} from './server.mjs'

const ctx=vm.createContext({})
vm.runInContext(readFileSync(new URL('./web/physics.js',import.meta.url),'utf8'),ctx)
const physics=vm.runInContext('racePhysics',ctx)
const car=(id,d,x=0)=>({id,d,x,v:80,dx:0,turbo:0,hit:-9,key:0,keyUntil:100,item:null,itemHeld:false})
const world=()=>({track:0,clock:0,players:[],boxReady:Array(36).fill(0),hazards:[],itemSeq:0})
const seen=new Set()
for(let seq=0;seq<3;seq++){
 const r=world(),box=physics.boxPosition(0,1),p=car('a',box.d,box.x)
 r.players=[p];r.itemSeq=seq
 physics.itemStep(r,1/60)
 assert.ok(p.item);seen.add(p.item);assert.equal(r.boxReady[1],7)
 const item=p.item;p.key=16
 physics.itemStep(r,1/60)
 assert.equal(p.item,null)
 if(item==='boost'){assert.ok(p.turbo>=2);assert.ok(p.v>=115)}
 else assert.equal(r.hazards[0].kind,item)
 physics.itemStep(r,1/60);assert.equal(p.item,null)
 p.key=0;physics.itemStep(r,1/60)
 r.clock=7.01;physics.itemStep(r,1/60);assert.ok(p.item,'box respawns')
}
assert.equal(seen.size,3)
for(const kind of ['mine','missile']){
 const r=world(),a=car('front',100),b=car('rear',96)
 a.item=kind;a.key=16;r.players=[a,b]
 physics.itemStep(r,1/60)
 assert.equal(b.v,80*.62);assert.equal(r.hazards.length,0);assert.ok(b.impact)
}
const realNow=Date.now;let now=1_800_000_000_000
Date.now=()=>now
try{
 const game=createGamePlugin({gameId:'jace',getChannelSpaceId:()=>1,getProfiles:()=>({}),isUserInVoice:()=>true,notifyChannel(){}})
 const id=game.createRoom('voice','a').roomId
 game.handleCommand(id,'voice','a',{type:'start'})
 now+=3500
 let r=game.handleCommand(id,'voice','a',{type:'drive',events:[{n:1,t:0,k:16}]})
 assert.ok(r.players[0].inputs.some(e=>e.k===16))
 now+=2000;r=game.getState(id,'voice','a')
 assert.equal(r.players[0].key,16)
}finally{Date.now=realNow}
console.log('OK: caixas, três itens, uso, impacto, respawn e repetição de tecla.')
