const $=id=>document.getElementById(id),embedded=parent!==window,post=data=>parent.postMessage(data,'*')
const REQUEST_GAP=1100, LOBBY_INTERVAL=15000, MAX_PREDICTION=4.5
const carPaints=[
 ['Vermelho','#e51b23'],['Vermelho vivo','#ff2438'],['Bordô','#80162d'],['Coral','#ff623d'],
 ['Laranja','#ff9b32'],['Dourado','#e7b840'],['Amarelo','#ebff54'],['Âmbar','#c97a18'],
 ['Verde','#25c76b'],['Verde-floresta','#12603e'],['Ciano','#40edff'],['Azul','#3675e8'],
 ['Roxo','#b095ff'],['Violeta','#7039c7'],['Rosa','#ff4999'],['Magenta','#c82084'],
 ['Turquesa','#12b8aa'],['Azul-marinho','#203569'],['Lima','#80c833'],['Branco','#fafafa'],['Prata','#a7b3c4'],
 ['Cobre','#ad6240'],['Grafite','#424b58'],['Preto','#151820']
]
let state,room,uid,me,key=0,keyboardBits=0,touchBits=new Map(),seq=0,pending=new Map(),busy=false,next=0,muted=false,track=null,expiry
let lastRequest=-Infinity,retryAt=0,failures=0,requestGap=REQUEST_GAP,stableResponses=0,invalidated=false,serverOffset=0,inputSerial=0,acked=0,inputHistory=[],predictions=new Map(),predictionWorld=null,lastHud=-Infinity
let localAudio=new Audio()
localAudio.loop=true
let effectsVolume=1,focused=true,visible=true,features={},impacts=new Map(),audioReady=false,hostEffects=1
let audioPrefs={master:.75,music:.5,effects:.8,muted:false},musicLevel=-1,lastSoundUpdate=-Infinity,volumeTimer,saveTimer,prefsEdited=false
const audioPrefsKey='jace.audio.v1'
function loadAudioPrefs(value){
 try{
 const saved=JSON.parse(value||'null')
 if(saved){
  for(const k of ['master','music','effects'])if(Number.isFinite(saved[k]))audioPrefs[k]=Math.max(0,Math.min(1,saved[k]))
  audioPrefs.muted=saved.muted===true
 }
 }catch{}
}
if(!embedded)try{loadAudioPrefs(localStorage.getItem(audioPrefsKey))}catch{}
const gameKeys=['KeyW','KeyA','KeyS','KeyD','KeyX','Escape']
function raceClock(){return state?.start==null?0:(Date.now()+serverOffset-state.start)/1000}
function recordInput(k){
 if(state?.phase!=='playing')return
 const event={n:++inputSerial,t:Math.max(-3500,Math.round(raceClock()*1000)),k}
 inputHistory.push(event)
 const own=predictions.get(uid)
 if(own)own.events.push({t:event.t/1000,k})
 // A stalled connection keeps the most recent input transitions bounded.
 if(inputHistory.length>256)inputHistory.splice(0,inputHistory.length-256)
}
function clearInput(){keyboardBits=0;touchBits.clear();if(key!==0){key=0;recordInput(0)}}
function updateInput(){let old=key;key=keyboardBits;for(const bit of touchBits.values())key|=bit;if(key!==old)recordInput(key)}
function relayKey(e){
 if(e.type==='keydown'&&!embedded&&track&&localAudio.paused)localAudio.play().catch(()=>{})
 if(features.keyEvents&&!e.repeat&&e.code)post({type:'game:key_event',code:e.code,down:e.type==='keydown'})
}
addEventListener('keydown',relayKey,true);addEventListener('keyup',relayKey,true)
function audio(){
 const audible=audioReady&&!audioPrefs.muted&&!muted&&focused&&visible
 effectsVolume=audioPrefs.master*audioPrefs.effects*hostEffects
 raceSound.settings(audible,effectsVolume)
 const level=audible?audioPrefs.master*audioPrefs.music:0
 const k=level>0?(state?.phase==='playing'?'music'+state.track+'.wav':'menu.wav'):null
 if(embedded){
  if(k!==track){
   clearTimeout(volumeTimer)
   post(k?{type:'game:audio_music_play',assetPath:k,volume:level,loop:true}:{type:'game:audio_music_pause'})
  }else if(k&&level!==musicLevel){
   clearTimeout(volumeTimer)
   volumeTimer=setTimeout(()=>post({type:'game:audio_music_volume',volume:musicLevel}),100)
  }
 }else{
  localAudio.volume=level
  if(k!==track){
   localAudio.pause()
   if(k){localAudio.src=k;localAudio.play().catch(()=>{})}
  }
 }
 track=k;musicLevel=level
}
function showAudioPrefs(){
 for(const [id,k] of [['volumeMaster','master'],['volumeMusic','music'],['volumeEffects','effects']]){
  const n=Math.round(audioPrefs[k]*100)
  $(id).value=n;$(id+'Value').textContent=n+'%'
 }
 $('muteAudio').textContent=audioPrefs.muted?'Ativar áudio':'Silenciar áudio'
 $('muteAudio').setAttribute('aria-pressed',String(audioPrefs.muted))
}
function saveAudioPrefs(){
 prefsEdited=true
 clearTimeout(saveTimer)
 saveTimer=setTimeout(()=>{
  const value=JSON.stringify(audioPrefs)
  if(embedded)post({type:'game:storage_set',key:audioPrefsKey,value})
  else try{localStorage.setItem(audioPrefsKey,value)}catch{}
 },350)
}
for(const [id,k] of [['volumeMaster','master'],['volumeMusic','music'],['volumeEffects','effects']]){
 $(id).oninput=e=>{
  audioPrefs[k]=Math.max(0,Math.min(1,Number(e.target.value)/100))
  showAudioPrefs();saveAudioPrefs();audio()
 }
}
$('sound').onclick=()=>{
 raceSound.unlock()
 if(!embedded&&track&&localAudio.paused)localAudio.play().catch(()=>{})
 const panel=$('audioPanel');panel.hidden=!panel.hidden
 $('sound').setAttribute('aria-expanded',String(!panel.hidden))
}
$('muteAudio').onclick=()=>{audioPrefs.muted=!audioPrefs.muted;showAudioPrefs();saveAudioPrefs();audio()}
showAudioPrefs()
function warn(s){$('alert').textContent=s;clearTimeout(expiry);expiry=setTimeout(()=>$('alert').textContent='',3200)}
function request(body){
 if(!embedded)return fetch('/api',{method:'POST',body:JSON.stringify({room,uid,body,name:$('name').value})}).then(async r=>{let data=await r.json();if(!r.ok||data.failure)throw Object.assign(Error(data.failure||'Falha de conexão'),{status:r.status});return data})
 let requestId='req_'+(++seq)
 return new Promise((resolve,reject)=>{
  let timer=setTimeout(()=>{pending.delete(requestId);reject(Error('Servidor sem resposta'))},8000)
  pending.set(requestId,m=>{clearTimeout(timer);pending.delete(requestId);m.ok?resolve(m.data):reject(Object.assign(Error(m.error||'Falha de conexão'),{status:m.status}))})
  post({type:'game:api_request',requestId,endpoint:body?'command':'state',method:body?'POST':'GET',body})
 })
}
addEventListener('message',e=>{
 if(!embedded||e.source!==parent||!e.data)return
 let m=e.data
 if(m.type==='host:init'){
  room=m.roomId;uid=m.user.id;muted=!!m.audio?.deafened;hostEffects=Number.isFinite(m.audio?.sfxVolume)?Math.max(0,Math.min(1,m.audio.sfxVolume)):1;focused=m.focused!==false;visible=m.visible!==false;features=m.features||{};audioReady=true
  post({type:'game:storage_get',requestId:'audio_prefs',key:audioPrefsKey});audio()
  if(features.keyEvents)post({type:'game:set_keys',codes:gameKeys})
  send('join')
 }
 if(m.type==='host:api_response')pending.get(m.requestId)?.(m)
 if(m.type==='host:storage_response'&&m.requestId==='audio_prefs'&&m.key===audioPrefsKey&&!prefsEdited){
  loadAudioPrefs(m.value);showAudioPrefs();audio()
 }
 if(m.type==='host:audio_changed'){muted=!!m.deafened;hostEffects=Number.isFinite(m.sfxVolume)?Math.max(0,Math.min(1,m.sfxVolume)):1;audio()}
 if(m.type==='host:focus_changed'){focused=m.focused!==false;if(!focused)clearInput();else next=0;audio()}
 if(m.type==='host:visibility_changed'){visible=m.visible!==false;if(!visible)clearInput();else next=0;audio()}
 if(m.type==='host:ws_invalidated'&&(!m.roomId||m.roomId===room)){invalidated=true;next=0}
})
let queue=[],garageChoice=null,paintPending=0,garageView=0,garageUiKey=''
const selected=()=>garageChoice||me
function paintChoice(model,color){garageChoice={model,color};paintPending++;if(me&&state?.phase==='lobby')updateGarageControls(state,state.host===uid);send('paint',{model,color})}
function settlePaint(body){if(body?.type==='paint'&&paintPending>0){paintPending--;if(!paintPending)garageChoice=null}}
function updateView(view){garageView=view;$('viewFront').classList.toggle('on',view===0);$('viewRear').classList.toggle('on',view===1)}
$('viewFront').onclick=()=>updateView(0);$('viewRear').onclick=()=>updateView(1)
function send(type,extra={}){
 const index=['paint','track'].includes(type)?queue.findIndex(x=>x.type===type):-1
 if(index>=0){queue[index]={type,...extra};if(type==='paint')paintPending--}
 else queue.push({type,...extra})
 next=0;poll()
}
async function poll(){
 const now=performance.now()
 if(busy||!room||now<retryAt||now<lastRequest+requestGap||(!queue.length&&!invalidated&&now<next))return
 busy=true;lastRequest=now;invalidated=false
 let body=queue.shift()
 if(!body&&state?.phase==='playing'){
  recordInput(key) // heartbeat also expires held inputs on disconnect
  body={type:'drive',events:inputHistory.filter(e=>e.n>acked).slice(0,64)}
 }
 const sentWall=Date.now()
 try{
  let r=await request(body)
  if(Number.isFinite(r.serverTime))serverOffset=r.serverTime-(sentWall+Date.now())/2
  if(body?.type==='drive'&&body.events.length)acked=Math.max(acked,body.events.at(-1).n)
  failures=0;retryAt=0
  if(++stableResponses>=60){requestGap=Math.max(REQUEST_GAP,requestGap-100);stableResponses=0}
  settlePaint(body)
  if(r.left){leave();return}
  if(r.error)warn(r.error)
  accept(r)
 }catch(e){
  const limited=e.status===429||/too many requests|rate.?limit/i.test(e.message||'')
  if(limited&&body&&body.type!=='drive'){
   const newer=queue.find(x=>x.type===body.type&&['paint','track'].includes(body.type))
   if(newer)settlePaint(body);else queue.unshift(body)
  }else settlePaint(body)
  failures++
  stableResponses=0
  if(limited)requestGap=Math.min(2200,Math.ceil(requestGap*1.5))
  const delay=Math.min(30000,(limited?4000:2000)*2**Math.min(failures-1,4))
  retryAt=performance.now()+delay+Math.random()*500
  if(me&&state?.phase==='lobby')updateGarageControls(state,state.host===uid)
  if(failures===1)warn(limited?'Conexão ocupada. Reconectando com calma…':e.message)
 }
 finally{
  busy=false;next=performance.now()+(queue.length?0:state?.phase==='playing'?requestGap:LOBBY_INTERVAL)
 }
}
setInterval(poll,50)
function leave(){raceSound.update(null,[],0);room=null;state=null;me=null;queue=[];inputHistory=[];predictions.clear();audio();if(embedded)post({type:'game:leave_room'});else location.reload()}
$('exit').onclick=()=>room?send('leave'):leave()
const button=(el,name,fn,on=false)=>{
 let b=document.createElement('button');b.textContent=name;b.onclick=fn;b.classList.toggle('on',on);$(el).append(b);return b
}
function row(el,p,label){
 let d=document.createElement('div'),i=document.createElement('i');d.className='row';d.style.borderColor=p.color
 i.textContent=label;d.append(i,document.createTextNode(p.name));$(el).append(d)
}
function sorted(){return [...state.players].sort((a,b)=>(a.time||Infinity)-(b.time||Infinity)||b.d-a.d)}
function rebuildPrediction(r){
 inputHistory=inputHistory.filter(e=>e.n>acked||e.t/1000>r.clock)
 predictions=new Map(r.players.map((p,i)=>{
  const events=p.id===uid
   ?inputHistory.map(e=>({t:e.t/1000,k:e.k}))
   :(p.inputs||[]).map(e=>({...e}))
  return [p.id,{car:{...p},events,index:i}]
 }))
 predictionWorld={track:r.track,clock:r.clock,limit:Infinity,players:[...predictions.values()].map(p=>p.car),
  boxReady:[...(r.boxReady||[])],hazards:(r.hazards||[]).map(h=>({...h})),itemSeq:r.itemSeq||0}
}
function advancePrediction(target){
 const sim=predictionWorld
 if(!sim)return
 while(sim.clock<target){
  const end=Math.min(target,sim.clock+1/60),dt=end-sim.clock
  sim.clock=end
  for(const {car,events,index} of predictions.values()){
   while(events.length&&events[0].t<=end){const e=events.shift();car.key=e.k;car.keyUntil=e.t+4}
   if(end>=0)racePhysics.drive(sim,car,index,dt)
  }
  if(end>=0){racePhysics.collide(sim);racePhysics.itemStep(sim,dt)}
 }
}
function updateGarageControls(r,host){
  let choice=selected();if(!choice)return;const uiKey=[choice.model,choice.color,r.track,host].join('/')
  if(uiKey===garageUiKey)return;garageUiKey=uiKey
  for(let id of ['models','colors','tracks'])$(id).replaceChildren()
  models.forEach((n,i)=>button('models',n,()=>paintChoice(i,selected().color),choice.model===i))
  carPaints.forEach(([name,color])=>{
   let b=button('colors','',()=>paintChoice(selected().model,color));b.title=name;b.setAttribute('aria-label',name);b.style.background=color;b.classList.toggle('chosen',choice.color.toLowerCase()===color)
  })
  if(document.activeElement!==$('paint'))$('paint').value=choice.color
  circuits.forEach((n,i)=>{
   let b=button('tracks','0'+(i+1)+'　'+n,()=>send('track',{track:i}),i===r.track)
   b.disabled=!host;let s=document.createElement('span');s.textContent=(lengths[i]/1000).toFixed(2).replace('.',',')+' km';b.append(s)
  })
}
function accept(r){
 let change=state?.phase!==r.phase
 state=r
 me=r.players.find(x=>x.id===uid)
 if(!me){$('info').textContent=r.error||'Aguardando vaga';if(r.phase==='lobby'&&r.players.length<6)queue.push({type:'join'});return}
 $('home').hidden=true;$('lobby').hidden=r.phase!=='lobby';$('hud').hidden=r.phase!=='playing';$('results').hidden=r.phase!=='finished'
 let host=r.host===uid,ps=r.players,humans=ps.filter(x=>!x.bot)
 $('info').textContent=circuits[r.track].toUpperCase()+'　 /　 '+(r.phase==='lobby'?'SALA '+room.slice(0,5).toUpperCase():'3 VOLTAS')
 document.body.style.setProperty('--ice',themes[r.track])
 audio()
 if(change){impacts.clear();inputHistory=[];inputSerial=acked=0;predictions.clear();smooth={};clearInput();garageUiKey='';$('touchControls').hidden=r.phase!=='playing'
  if(r.phase==='playing')recordInput(key)
  if(features.presentation)post({type:'game:set_presentation',immersive:r.phase==='playing',orientation:'any',keepAwake:r.phase==='playing'})
  if(r.phase!=='lobby'){garageChoice=null;paintPending=0}}
 if(r.phase==='playing')rebuildPrediction(r)
 else raceSound.update(null,[],0)
 if(r.phase==='lobby'){
  updateGarageControls(r,host)
  $('pilots').replaceChildren()
  $('count').textContent='02　 /　 GRID　'+ps.length+' DE 6'
  ps.forEach(p=>row('pilots',p,p.bot?'BOT':p.id===r.host?'LÍDER':p.ready?'PRONTO':'…'))
  for(let i=ps.length;i<6;i++)row('pilots',{name:'Vaga livre',color:'#343d56'},'0'+(i+1))
  $('bots').hidden=!host
  $('bots').textContent=ps.some(p=>p.bot)?'Remover bots':'+ Completar com bots'
  $('bots').onclick=()=>send(ps.some(p=>p.bot)?'clear':'fill')
  $('start').textContent=host?(humans.length===1?'Correr contra 5 bots':'Iniciar corrida ↗'):me.ready?'Cancelar confirmação':'Estou pronto'
  $('start').disabled=host&&humans.some(p=>p.id!==uid&&!p.ready)
  $('hint').textContent=humans.length<2?'Inicie com bots ou aguarde seus amigos.':host?'Todos precisam confirmar a largada.':'O líder escolhe a pista e inicia a corrida.'
  $('start').onclick=()=>{raceSound.unlock();send(host?'start':'ready')}
 }
 if(r.phase==='finished'){
  $('ranking').replaceChildren()
  sorted().forEach((p,i)=>row('ranking',p,p.time?(i+1)+'º　'+p.time.toFixed(3)+' s':'Não concluiu'))
  $('winner').textContent=sorted()[0].time?sorted()[0].name+' venceu!':'Tempo esgotado'
  $('again').hidden=!host;$('again').onclick=()=>send('reset')
 }
}
$('paint').onchange=e=>{if(selected())paintChoice(selected().model,e.target.value)}
function input(e){
 let bit={KeyW:1,KeyA:2,KeyS:4,KeyD:8,KeyX:16}[e.code]
 if(!bit||state?.phase!=='playing')return
 e.preventDefault()
 keyboardBits=e.type==='keydown'?keyboardBits|bit:keyboardBits&~bit;updateInput()
}
onkeyup=onkeydown=input;onblur=clearInput
for(const [id,bit] of [['touchLeft',2],['touchRight',8],['touchBrake',4],['touchGas',1],['itemUse',16]]){
 const b=$(id)
 b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture?.(e.pointerId);touchBits.set(e.pointerId,bit);updateInput()}
 const release=e=>{touchBits.delete(e.pointerId);updateInput()}
 b.onpointerup=release;b.onpointercancel=release;b.onlostpointercapture=release
}
addEventListener('pointerdown',()=>{if(!embedded&&track&&localAudio.paused)localAudio.play().catch(()=>{})},{passive:true})
async function local(){
 audioReady=true;audio()
 $('home').hidden=false
 let join=async id=>{
  if(!$('name').value.trim())return warn('Digite seu apelido')
  try{
   let result=await request({type:'connect',id})
   uid=result.uid;room=result.room;accept(result.state)
  }catch(e){warn(e.message)}
 }
 $('create').onclick=()=>join(null)
 async function list(){
  if(room)return
  try{let rows=await request({type:'list'});$('rooms').replaceChildren()
   rows.forEach(r=>button('rooms','Entrar • '+r.hostName+'　'+r.playerCount+'/6',()=>join(r.roomId)))
  }catch{warn('Abra o jogo pelo servidor local')}
 }
 list();setInterval(list,2000)
}
function begin(){
 if(typeof carSpritesError!=='undefined'&&carSpritesError){$('loadMessage').textContent='Não foi possível carregar os carros.';$('retryLoad').hidden=false;return}
 $('loading').hidden=true
}
if(embedded)post({type:'game:ready',protocolVersion:1});else local()
if(typeof carSpritesReady!=='undefined')carSpritesReady.then(begin);else begin()
let prev=0,smooth={},garageKey='',lastFrame=-Infinity,renderCost=0,qualityFrames=0
function frame(ms){
 requestAnimationFrame(frame)
 if(!visible||ms-lastFrame<16)return
 lastFrame=ms
 let t=ms/1000,k=state?.track||0
 if(!W||!H||(typeof carSpritesLoading!=='undefined'&&carSpritesLoading))return;
 if(!me||state.phase!=='playing'){const c=selected(),m=c?.model||0,color=c?.color||'#ff623d',cacheKey=[W,H,resizeRevision,k,m,color,garageView].join('/');if(cacheKey!==garageKey){garage(k,m,color,0,garageView);garageKey=cacheKey}smooth={};prev=t;return}
 garageKey=''
 const frameStart=performance.now()
 let dt=Math.min(.05,Math.max(0,t-prev));prev=t
 let clock=Math.max(state.clock,Math.min(raceClock(),state.clock+MAX_PREDICTION))
 advancePrediction(clock)
 let cars=state.players.map(p=>{
  const raw=predictions.get(p.id)?.car||p
  let q=smooth[p.id]||{...raw},ease=1-Math.exp(-dt*(p.id===uid?22:12))
  if(Math.abs(q.d-raw.d)>35||Math.abs(q.x-raw.x)>8)q={...raw}
  q.d+=(raw.time?0:raw.v*dt);q.d+=(raw.d-q.d)*ease
  q.x+=raw.dx*dt;q.x+=(raw.x-q.x)*ease
  return smooth[p.id]={...raw,d:q.d,x:q.x}
 })
 let self=smooth[uid]
 for(const p of cars)if(p.impact>(impacts.get(p.id)||0)){
  impacts.set(p.id,p.impact)
  const dist=Math.hypot(self.d-p.d,self.x-p.x)
  if(dist<38)raceSound.impact(p.force*(p.id===uid?1:.55*(1-dist/38)),(p.x-self.x)/12)
 }
 if(ms-lastSoundUpdate>=50){raceSound.update(clock>=0?self:null,cars,key);lastSoundUpdate=ms}
 self.clock=clock
 render(k,self,cars,t,predictionWorld)
 // Adjust pixel density slowly to keep the race responsive on slower devices.
 renderCost=renderCost*.96+(performance.now()-frameStart)*.04
 if(++qualityFrames>=120){
  qualityFrames=0
  if(renderCost>14&&renderQuality>.7){renderQuality=Math.max(.7,renderQuality-.15);resize()}
  else if(renderCost<6&&renderQuality<1){renderQuality=Math.min(1,renderQuality+.15);resize()}
 }
 if(ms-lastHud<100)return
 lastHud=ms
 updateMap(k,cars)
 const itemLabels={boost:'⚡ Impulso',missile:'➤ Míssil',mine:'◉ Mina'}
 $('itemUse').textContent='X · '+(itemLabels[self.item]||'Sem item')
 const ranking=[...cars].sort((a,b)=>(a.time||Infinity)-(b.time||Infinity)||b.d-a.d)
 $('pos').innerHTML='<b>'+(ranking.findIndex(p=>p.id===uid)+1)+'º</b> / '+cars.length
 $('lap').innerHTML='VOLTA　'+Math.min(3,1+Math.floor(Math.max(0,self.d)/lengths[k]))+' / 3<br>'+Math.max(0,clock).toFixed(2)+' s'
 $('speed').innerHTML=(self.turbo?'IMPULSO　':clock-self.hit<.4?'IMPACTO　':'')+'<b>'+Math.round(self.v*3.6)+'</b> km/h'
 $('counter').textContent=raceClock()>state.clock+MAX_PREDICTION?'Reconectando…':self.time?'CHEGADA':clock<0?Math.ceil(-clock):clock<.85?'VAI!':state.limit-clock<30?Math.ceil(state.limit-clock)+' s':''
 $('progress').style.width=Math.max(0,Math.min(92,92*self.d/lengths[k]/3))+'%'
}
requestAnimationFrame(frame)
