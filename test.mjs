import assert from 'node:assert/strict'
import {createGamePlugin} from './server.mjs'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
let now=0,real=Date.now
Date.now=()=>now
const game=createGamePlugin({gameId:'jace',version:'1.0.0',getProfiles:()=>({}),isUserInVoice:()=>true,getChannelSpaceId:()=>1,notifyChannel(){}})
let room=game.createRoom('a','A').roomId
const act=(u,type,opts={})=>game.handleCommand(room,'a',u,{type,...opts})
assert.throws(()=>game.getState(room,'b','A'))
for(let k=0;k<3;k++){
 act('A','track',{track:k})
 if(k===1)act('A','fill')
 let solo=act('A','start')
 assert.equal(solo.phase,'playing')
 assert.equal(solo.players.filter(p=>p.bot).length,5)
 for(let j=0;j<2500&&solo.phase==='playing';j++){
  now+=100
  let p=solo.players[0],bias=p.x+.19*p.dx
  solo=act('A','drive',{key:1|(bias>1?2:bias<-1?8:0)})
  if(j%10===0)game.tick()
 }
 assert.equal(solo.phase,'finished')
 assert.ok(solo.players.every(p=>p.time>0))
 console.log('Solo + 5 bots OK',k)
 act('A','reset');act('A','clear')
}
act('A','fill')
assert.equal(act('B','join').players.length,6)
assert.equal(act('B','clear').players.length,6)
assert.equal(act('B','paint',{color:'#ff3445',model:12}).players.at(-1).model,12)
assert.equal(act('A','start').phase,'lobby')
assert.equal(act('B','paint',{color:'#ff3445',model:13}).players.at(-1).model,12)
let draws=0
const ctx=new Proxy({},{get:(_,k)=>k.startsWith('create')?()=>({addColorStop(){}}):(...args)=>{draws++;for(let a of args)if(typeof a==='number')assert.ok(Number.isFinite(a))}})
const sandbox={innerWidth:1366,innerHeight:768,devicePixelRatio:1,addEventListener(){},document:{querySelector:()=>({getContext:()=>ctx})}}
vm.createContext(sandbox)
for(let n of ['art','track'])vm.runInContext(readFileSync(new URL('./web/'+n+'.js',import.meta.url),'utf8'),sandbox)
for(let k=0;k<3;k++){
 for(let m=0;m<13;m++)sandbox.garage(k,m,'#ff0011',1)
 act('A','track',{track:k});act('B','ready')
 let r=act('A','start')
 assert.equal(r.phase,'playing')
 assert.equal(act('C','join').players.length,6)
 for(let j=0;j<2500&&r.phase==='playing';j++){
  now+=100
  for(let u of ['A','B']){
   let p=r.players.find(x=>x.id===u)
   let bias=p.x+.19*p.dx-2*sandbox.curve(p.d,k)
   r=act(u,'drive',{key:1|(bias>1?2:bias<-1?8:0)})
  }
  if(j%120===0)sandbox.render(k,r.players[0],r.players,now/1000)
  if(j%10===0)game.tick()
 }
 console.log(k,r.phase,r.players.map(p=>p.time.toFixed(2)))
 assert.equal(r.phase,'finished')
 assert.ok(r.players.every(p=>p.time>0))
 act('A','reset')
}
// Two human pilots: force rear-end contact by stopping the leader.
act('A','clear')
act('A','track',{track:0})
act('B','ready')
let crash=act('A','start')
assert.equal(crash.phase,'playing')
let impactSeen=false
for(let i=0;i<220;i++){
 now+=100
 const p=crash.players[0],q=crash.players[1]
 crash=act('A','drive',{key:i<65?9:i<90?5:0})
 crash=act('B','drive',{key:i<65?1:1|((q.x-p.x)>0?2:8)})
 if(crash.players[0].impact&&crash.players[1].impact&&Math.abs(crash.players[0].d-crash.players[1].d)<6){impactSeen=true;break}
}
assert.ok(impactSeen,'impact between racers')
act('A','leave')
assert.equal(game.listRooms('a')[0].hostId,'B')
act('B','leave')
assert.equal(game.hasActiveRooms(),false)
Date.now=real
console.log('OK',draws)