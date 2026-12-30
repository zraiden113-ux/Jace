// Jace | Veyvox API 1. No imports or background timers.
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
const colors=['#e51b23','#40edff','#b095ff','#ebff54','#ff4999','#fafafa']
const len=[3264,3648,4032]
const LIMIT=11.5, MODEL_COUNT=13
const INPUT_DELAY=1.6, INPUT_TTL=4
const widths=[1,1.08,1.10,.96,.94,1.11,.94,.95,1.05,.94,.96,1.03,.99]
const halves=[2.16,2.42,2.26,2.39,1.94,2.32,1.98,2.12,2.24,2.08,2.15,2.53,2.15]
function impact(r,p,power){
 if(r.clock-p.hit>=.25){p.hit=r.clock;p.impact=(p.impact||0)+1;p.force=Math.min(1,power)}
}
function bend(d,k){
 const t=d/len[k]*Math.PI*2
 return Math.sin(t*(3+k)+k)*.7+Math.sin(t*(7+k)+.3)*.45
}
function pad(n,k){return ((n*7+2*k)%3-1)*7}
function player(id,name,i,bot=false){
 return {id,name,bot,color:colors[i],model:i,seen:Date.now(),ready:bot}
}
function drive(r,p,i,dt){
 if(p.time)return
 const k=r.track,curve=bend(p.d,k),n=Math.floor(p.d/192),z=p.d-192*n
 let key=r.clock<=p.keyUntil?p.key:0
 let steer=((key&8)?1:0)-((key&2)?1:0)
 if(p.bot){
  let goal=6.3*Math.sin(p.d/75+i*7)
  if(z>90&&i%3!==1)goal=pad(n,k)
  steer=clamp((goal-p.x)*.32-p.dx*.08+curve*.55,-1,1)
  key=p.v<76+i*2.2+5*Math.sin(i+r.clock*.5)?1:0
 }
 if(z>=164&&z<=181&&Math.abs(p.x-pad(n,k))<2.15&&p.tile!==n){
  p.tile=n;p.turbo=1.35;p.v=Math.max(112,p.v)
 }
 p.turbo=Math.max(0,p.turbo-dt)
 p.v=clamp(p.v+dt*((key&4)?-70:p.turbo?33:(key&1)?34-.34*p.v:-18),0,p.turbo?137:Math.max(100,p.v-33*dt))
 const f=p.v/100
 p.dx+=dt*(steer*53*Math.min(1,f*3)-curve*34*f*f-3.7*p.dx)
 p.x+=p.dx*dt
 if(Math.abs(p.x)>LIMIT){
  p.x=Math.sign(p.x)*LIMIT;p.dx=-Math.sign(p.x)*4
  impact(r,p,.35+p.v/150+Math.abs(p.dx)/15);p.v*=.77;p.turbo=0
 }
 p.d+=p.v*dt
 if(p.d>=3*len[k]){p.time=r.clock-(p.d-3*len[k])/p.v;r.limit=Math.min(r.limit,r.clock+35)}
}
function collide(r){
// Server resolves each pair once. Car-size-aware contact with positional
// separation and impulses along the axis of least penetration.
for(let i=0;i<r.players.length;i++)for(let j=i+1;j<r.players.length;j++){
 const a=r.players[i],b=r.players[j]
 if(a.time||b.time)continue
 const side=b.x-a.x,along=b.d-a.d
 const halfWidth=1.25*(widths[a.model]+widths[b.model])
 const halfLength=halves[a.model]+halves[b.model]+.1
 const px=halfWidth-Math.abs(side),pz=halfLength-Math.abs(along)
 if(px<=0||pz<=0)continue
 if(px/halfWidth<pz/halfLength){
  const sign=side>=0?1:-1,closing=(a.dx-b.dx)*sign
  a.x=clamp(a.x-sign*(px*.5+.015),-LIMIT,LIMIT)
  b.x=clamp(b.x+sign*(px*.5+.015),-LIMIT,LIMIT)
  const push=Math.max(0,closing)*.65+.8
  a.dx-=sign*push;b.dx+=sign*push
  if(closing>1.4){a.v*=.965;b.v*=.965;impact(r,a,.25+closing/13);impact(r,b,.25+closing/13)}
 }else{
  const rear=along>=0?a:b,front=along>=0?b:a,closing=rear.v-front.v
  rear.d-=pz*.5+.015;front.d+=pz*.5+.015
  if(closing>0){
   const impulse=closing*.62
   rear.v=Math.max(0,rear.v-impulse);front.v=Math.min(137,front.v+impulse*.65)
   if(closing>1.8){rear.turbo=0;impact(r,rear,.35+closing/26);impact(r,front,.25+closing/35)}
  }
 }
}
}
// Twelve pickups per lap. Their positions are fixed for every participant.
function boxPosition(k,id){
 const lap=Math.floor(id/12),slot=id%12
 return {d:lap*len[k]+(slot+.5)*len[k]/12,x:[-8,0,8,0,-8,8][slot%6]}
}
function itemStep(r,dt){
 if(!r.boxReady)return
 for(let i=0;i<r.players.length;i++){
  const p=r.players[i]
  if(p.time)continue
  const pressed=r.clock<=p.keyUntil&&!!(p.key&16)
  if(p.item&&((pressed&&!p.itemHeld)||(p.bot&&r.clock>=p.itemReady))){
   const item=p.item;p.item=null
   if(item==='boost'){p.turbo=Math.max(p.turbo,2);p.v=Math.max(p.v,115)}
   else{
    let target=null
    if(item==='missile'){
     let gap=Infinity
     for(const q of r.players)if(q!==p&&!q.time&&q.d<p.d&&p.d-q.d<gap){target=q.id;gap=p.d-q.d}
    }
    r.hazards.push({id:++r.itemSeq,kind:item,owner:p.id,target,d:p.d-4,x:p.x,until:r.clock+(item==='mine'?9:3)})
    if(r.hazards.length>24)r.hazards.shift()
   }
  }
  p.itemHeld=pressed
  if(p.item||p.d<0)continue
  const lap=Math.floor(p.d/len[r.track]),slot=Math.floor((p.d-lap*len[r.track])/len[r.track]*12),id=lap*12+slot
  if(id<0||id>=36||r.boxReady[id]>r.clock)continue
  const box=boxPosition(r.track,id)
  if(Math.abs(p.d-box.d)<3.4&&Math.abs(p.x-box.x)<2.5){
   p.item=['boost','missile','mine'][(id*7+(++r.itemSeq)*11+i*5)%3]
   p.itemReady=r.clock+1.2;r.boxReady[id]=r.clock+7
  }
 }
 for(let i=r.hazards.length-1;i>=0;i--){
  const h=r.hazards[i]
  if(r.clock>=h.until){r.hazards.splice(i,1);continue}
  const old=h.d
  if(h.kind==='missile'){
   const target=r.players.find(p=>p.id===h.target&&!p.time)
   if(target)h.x+=clamp(target.x-h.x,-12*dt,12*dt)
   h.d-=110*dt
  }
  for(const p of r.players){
   if(p.id===h.owner||p.time||Math.abs(p.x-h.x)>2.5)continue
   if(p.d>=Math.min(old,h.d)-2.7&&p.d<=Math.max(old,h.d)+2.7){
    p.v*=.62;p.turbo=0;impact(r,p,.9)
    r.hazards.splice(i,1);break
   }
  }
 }
}
function advance(r,now){
 if(r.phase!=='playing')return
 const target=(now-r.start)/1000-INPUT_DELAY
 while(r.clock<target&&r.phase==='playing'){
  const dt=Math.min(1/60,target-r.clock)
  r.clock+=dt
  for(const p of r.players){
   while(p.inputs?.length&&p.inputs[0].t<=r.clock){
    const event=p.inputs.shift();p.key=event.k;p.keyUntil=event.t+INPUT_TTL
   }
  }
  if(r.clock<0)continue
  r.players.forEach((p,i)=>drive(r,p,i,dt))
  collide(r)
  itemStep(r,dt)
  if(r.clock>=r.limit||r.players.every(p=>p.time))r.phase='finished'
 }
}
export function createGamePlugin(host){
 const rooms=new Map()
 function notify(r){host.notifyChannel(r.channel,r.id,true)}
 function person(c,u,i){
  const space=host.getChannelSpaceId(c)
  let a=space?host.getProfiles(space,[u])[u]:null
  return player(u,(a?.nickname||a?.displayName||a?.username||'Piloto').slice(0,22),i)
 }
 function snap(r,u,error=''){
  return {roomId:r.id,you:u,phase:r.phase,host:r.owner,track:r.track,clock:r.clock,limit:r.limit,
   start:r.start??null,serverTime:Date.now(),error,boxReady:r.boxReady||[],hazards:r.hazards||[],itemSeq:r.itemSeq||0,
   players:r.players.map(({seen,inputSeq,inputs,...p})=>({...p,inputs:inputs||[]}))}
 }
 function remove(r,p){
  if(r.phase==='playing'){p.bot=true;p.name='CPU · '+p.name;p.id='bot-'+(++r.seq)}
  else r.players.splice(r.players.indexOf(p),1)
  const human=r.players.find(x=>!x.bot)
  if(!human)rooms.delete(r.id)
  else if(!r.players.some(x=>x.id===r.owner))r.owner=human.id
  notify(r)
 }
 function update(r,now){
  let old=r.phase;advance(r,now)
  if(old!==r.phase)notify(r)
 }
 function request(id,c,u,b){
  const r=rooms.get(id)
  if(!r||r.channel!==c)throw Error('game_room_not_found')
  if(!host.isUserInVoice(c,u))throw Error('not_in_voice')
  const now=Date.now()
  update(r,now)
  let p=r.players.find(x=>x.id===u&&!x.bot)
  if(!p&&b?.type==='join'&&r.phase==='lobby'){
   if(r.players.length===6){
    let j=r.players.findIndex(x=>x.bot)
    if(j<0)return snap(r,u,'Sala cheia')
    r.players.splice(j,1)
   }
   p=person(c,u,r.players.length);r.players.push(p);notify(r)
  }
  if(!p)return snap(r,u,'Aguarde uma vaga na próxima largada')
  p.seen=now
  if(!b)return snap(r,u)
  if(b.type==='leave'){remove(r,p);return {left:true}}
  if(r.phase==='playing'&&b.type==='drive'){
   if(Array.isArray(b.events)){
    const latest=(now-r.start)/1000
    for(const event of b.events.slice(0,64)){
     if(!event||!Number.isSafeInteger(event.n)||event.n<=(p.inputSeq||0)||
        !Number.isSafeInteger(event.t)||event.t< -3500||event.t>latest*1000+250||
        !Number.isInteger(event.k)||event.k<0||event.k>31)continue
     p.inputSeq=event.n
     p.inputs.push({t:Math.max(r.clock,Math.min(latest,event.t/1000)),k:event.k})
    }
    p.inputs.sort((a,b)=>a.t-b.t)
   }else if(Number.isInteger(b.key)){
    // Local simulations using the original command format.
    p.key=b.key&31;p.keyUntil=r.clock+INPUT_TTL
   }
  }
  if(r.phase==='lobby'){
   if(b.type==='paint'&&Number.isInteger(b.model)&&b.model>=0&&b.model<MODEL_COUNT&&typeof b.color==='string'&&/^#[a-f0-9]{6}$/i.test(b.color)){
    p.model=b.model;p.color=b.color;p.ready=false
   }
   if(b.type==='ready')p.ready=!p.ready
   if(u===r.owner){
    if(b.type==='track'&&[0,1,2].includes(b.track)&&b.track!==r.track){
     r.track=b.track;r.players.forEach(x=>x.ready=x.bot)
    }
    if(b.type==='fill'||(b.type==='start'&&r.players.length===1))while(r.players.length<6){
     let i=r.players.length;let bot=player('bot-'+(++r.seq),['Io','Zed','Nox','Lux','Rai','Sol'][i],i,true);bot.model=(r.seq*3+i)%MODEL_COUNT;r.players.push(bot)
    }
    if(b.type==='clear')r.players=r.players.filter(x=>!x.bot)
    if(b.type==='start'){
     if(r.players.length<2||r.players.some(x=>x.id!==u&&!x.ready))return snap(r,u,'Faltam pilotos ou confirmações')
     r.phase='playing';r.start=now+3500;r.clock=-3.5-INPUT_DELAY;r.limit=240
     r.boxReady=Array(36).fill(0);r.hazards=[];r.itemSeq=0
     r.players.forEach((x,i)=>Object.assign(x,{x:i%2?4:-4,d:-Math.floor(i/2)*6,v:0,dx:0,key:0,keyUntil:-1e9,inputSeq:0,inputs:[],tile:-1,time:0,turbo:0,hit:-9,impact:0,force:0,item:null,itemHeld:false,itemReady:0}))
     notify(r)
    }
    if(['fill','clear'].includes(b.type))notify(r)
   }
  }else if(r.phase==='finished'&&u===r.owner&&b.type==='reset'){
   r.phase='lobby';r.clock=0;r.players.forEach(x=>x.ready=x.bot);notify(r)
  }
  return snap(r,u)
 }
 return {
  createRoom(c,u){
   if(!host.isUserInVoice(c,u))throw Error('not_in_voice')
   let id=crypto.randomUUID(),r={id,owner:u,channel:c,players:[person(c,u,0)],phase:'lobby',clock:0,track:0,seq:0}
   rooms.set(id,r);notify(r);return {roomId:id,result:snap(r,u)}
  },
  getState:(id,c,u)=>request(id,c,u),
  handleCommand:(id,c,u,b)=>request(id,c,u,b),
  listRooms:c=>[...rooms.values()].filter(r=>r.channel===c).map(r=>({roomId:r.id,gameId:host.gameId,version:host.version,phase:r.phase,playerCount:r.players.length,maxPlayers:6,hostId:r.owner,hostName:r.players.find(x=>x.id===r.owner)?.name||null})),
  tick(){
   const now=Date.now()
   for(const r of rooms.values()){
    update(r,now)
    const checkVoice=now>=(r.nextVoiceCheck||0)
    if(checkVoice)r.nextVoiceCheck=now+10000
    for(let p of [...r.players])if(!p.bot&&(now-p.seen>60000||(checkVoice&&!host.isUserInVoice(r.channel,p.id))))remove(r,p)
   }
  },
  hasActiveRooms:()=>rooms.size>0,dispose:()=>rooms.clear()
 }
}
