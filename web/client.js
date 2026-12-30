const $=id=>document.getElementById(id),embedded=parent!==window,post=data=>parent.postMessage(data,'*')
let state,room,uid,me,key=0,keyboardBits=0,touchBits=new Map(),seq=0,pending=new Map(),busy=false,updated=0,next=0,music=true,muted=false,track=-1,expiry
let localAudio=new Audio()
localAudio.loop=true;localAudio.volume=.38
let effectsVolume=1,focused=true,visible=true,features={},impacts=new Map()
const gameKeys=['KeyW','KeyA','KeyS','KeyD','Escape']
function clearInput(){keyboardBits=0;touchBits.clear();key=0}
function updateInput(){key=keyboardBits;for(const bit of touchBits.values())key|=bit}
function relayKey(e){if(features.keyEvents&&!e.repeat&&e.code)post({type:'game:key_event',code:e.code,down:e.type==='keydown'})}
addEventListener('keydown',relayKey,true);addEventListener('keyup',relayKey,true)
function audio(){
 raceSound.settings(music&&!muted&&focused,effectsVolume)
 let k=music&&!muted&&focused&&state?.phase==='playing'?state.track:-1
 if(k===track)return
 track=k
 if(embedded)post(k<0?{type:'game:audio_music_pause'}:{type:'game:audio_music_play',assetPath:'music'+k+'.wav',volume:.38,loop:true})
 else{
  localAudio.pause()
  if(k>=0){localAudio.src='music'+k+'.wav';localAudio.play().catch(()=>warn('Música indisponível'))}
 }
}
$('sound').onclick=()=>{raceSound.unlock();music=!music;$('sound').textContent=music?'♫ Som':'Som desligado';audio()}
function warn(s){$('alert').textContent=s;clearTimeout(expiry);expiry=setTimeout(()=>$('alert').textContent='',3200)}
function request(body){
 if(!embedded)return fetch('/api',{method:'POST',body:JSON.stringify({room,uid,body,name:$('name').value})}).then(r=>r.json()).then(r=>{if(r.failure)throw Error(r.failure);return r})
 let requestId='req_'+(++seq)
 return new Promise((resolve,reject)=>{
  let timer=setTimeout(()=>{pending.delete(requestId);reject(Error('Servidor sem resposta'))},5000)
  pending.set(requestId,m=>{clearTimeout(timer);pending.delete(requestId);m.ok?resolve(m.data):reject(Error(m.error||'Falha de conexão'))})
  post({type:'game:api_request',requestId,endpoint:body?'command':'state',method:body?'POST':'GET',body})
 })
}
addEventListener('message',e=>{
 if(!embedded||e.source!==parent||!e.data)return
 let m=e.data
 if(m.type==='host:init'){
  room=m.roomId;uid=m.user.id;muted=m.audio?.deafened;effectsVolume=Number.isFinite(m.audio?.sfxVolume)?m.audio.sfxVolume:1;focused=m.focused!==false;visible=m.visible!==false;features=m.features||{}
  if(features.keyEvents)post({type:'game:set_keys',codes:gameKeys})
  send('join')
 }
 if(m.type==='host:api_response')pending.get(m.requestId)?.(m)
 if(m.type==='host:audio_changed'){muted=m.deafened;effectsVolume=Number.isFinite(m.sfxVolume)?m.sfxVolume:1;audio()}
 if(m.type==='host:focus_changed'){focused=m.focused!==false;if(!focused)clearInput();else next=0;audio()}
 if(m.type==='host:visibility_changed'){visible=m.visible!==false;if(!visible)clearInput();else next=0}
 if(m.type==='host:ws_invalidated')next=0
})
let queue=[],garageChoice=null,paintPending=0,garageView=0,garageUiKey=''
const selected=()=>garageChoice||me
function paintChoice(model,color){garageChoice={model,color};paintPending++;if(me&&state?.phase==='lobby')updateGarageControls(state,state.host===uid);send('paint',{model,color})}
function settlePaint(body){if(body?.type==='paint'&&paintPending>0){paintPending--;if(!paintPending)garageChoice=null}}
function updateView(view){garageView=view;$('viewFront').classList.toggle('on',view===0);$('viewRear').classList.toggle('on',view===1)}
$('viewFront').onclick=()=>updateView(0);$('viewRear').onclick=()=>updateView(1)
function send(type,extra={}){queue.push({type,...extra});next=0;poll()}
async function poll(){
 if(busy||!room||performance.now()<next)return
 busy=true
 let body=queue.shift()||(state?.phase==='playing'?{type:'drive',key}:undefined)
 try{
  let r=await request(body)
  settlePaint(body)
  if(r.left){leave();return}
  if(r.error)warn(r.error)
  accept(r)
 }catch(e){settlePaint(body);if(me&&state?.phase==='lobby')updateGarageControls(state,state.host===uid);warn(e.message)}
 finally{
  busy=false;next=performance.now()+(queue.length?0:state?.phase==='playing'?100:800)
 }
}
setInterval(poll,16)
function leave(){raceSound.update(null,[],0);room=null;state=null;me=null;queue=[];audio();if(embedded)post({type:'game:leave_room'});else location.reload()}
$('exit').onclick=()=>room?send('leave'):leave()
const button=(el,name,fn,on=false)=>{
 let b=document.createElement('button');b.textContent=name;b.onclick=fn;b.classList.toggle('on',on);$(el).append(b);return b
}
function row(el,p,label){
 let d=document.createElement('div'),i=document.createElement('i');d.className='row';d.style.borderColor=p.color
 i.textContent=label;d.append(i,document.createTextNode(p.name));$(el).append(d)
}
function sorted(){return [...state.players].sort((a,b)=>(a.time||Infinity)-(b.time||Infinity)||b.d-a.d)}
function updateGarageControls(r,host){
  let choice=selected();if(!choice)return;const uiKey=[choice.model,choice.color,r.track,host].join('/')
  if(uiKey===garageUiKey)return;garageUiKey=uiKey
  for(let id of ['models','colors','tracks'])$(id).replaceChildren()
  models.forEach((n,i)=>button('models',n,()=>paintChoice(i,selected().color),choice.model===i))
  ;['#ff623d','#40edff','#b095ff','#ebff54','#ff4999','#fafafa'].forEach(color=>{
   let b=button('colors','',()=>paintChoice(selected().model,color));b.title=color;b.style.background=color;b.classList.toggle('chosen',choice.color===color)
  })
  if(document.activeElement!==$('paint'))$('paint').value=choice.color
  circuits.forEach((n,i)=>{
   let b=button('tracks','0'+(i+1)+'　'+n,()=>send('track',{track:i}),i===r.track)
   b.disabled=!host;let s=document.createElement('span');s.textContent=(lengths[i]/1000).toFixed(2).replace('.',',')+' km';b.append(s)
  })
}
function accept(r){
 let change=state?.phase!==r.phase
 state=r;updated=performance.now()
 me=r.players.find(x=>x.id===uid)
 if(!me){$('info').textContent=r.error||'Aguardando vaga';if(r.phase==='lobby'&&r.players.length<6)queue.push({type:'join'});return}
 $('home').hidden=true;$('lobby').hidden=r.phase!=='lobby';$('hud').hidden=r.phase!=='playing';$('results').hidden=r.phase!=='finished'
 let host=r.host===uid,ps=r.players,humans=ps.filter(x=>!x.bot)
 $('info').textContent=circuits[r.track].toUpperCase()+'　 /　 '+(r.phase==='lobby'?'SALA '+room.slice(0,5).toUpperCase():'3 VOLTAS')
 document.body.style.setProperty('--ice',themes[r.track])
 audio()
 if(change){impacts.clear();clearInput();garageUiKey='';$('touchControls').hidden=r.phase!=='playing'
  if(features.presentation)post({type:'game:set_presentation',immersive:r.phase==='playing',orientation:'any',keepAwake:r.phase==='playing'})
  if(r.phase!=='lobby'){garageChoice=null;paintPending=0}}
 if(r.phase==='playing'){
  const impactPlayers=r.players.filter(p=>p.impact>(impacts.get(p.id)||0))
  for(const p of impactPlayers){
   impacts.set(p.id,p.impact)
   const dist=Math.hypot(me.d-p.d,me.x-p.x)
   if(dist<38)raceSound.impact(p.force*(p.id===uid?1:.55*(1-dist/38)),(p.x-me.x)/12)
  }
 }else raceSound.update(null,[],0)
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
 let bit={KeyW:1,KeyA:2,KeyS:4,KeyD:8}[e.code]
 if(!bit||state?.phase!=='playing')return
 e.preventDefault()
 keyboardBits=e.type==='keydown'?keyboardBits|bit:keyboardBits&~bit;updateInput()
}
onkeyup=onkeydown=input;onblur=clearInput
for(const [id,bit] of [['touchLeft',2],['touchRight',8],['touchBrake',4],['touchGas',1]]){
 const b=$(id)
 b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture?.(e.pointerId);touchBits.set(e.pointerId,bit);updateInput()}
 const release=e=>{touchBits.delete(e.pointerId);updateInput()}
 b.onpointerup=release;b.onpointercancel=release;b.onlostpointercapture=release
}
addEventListener('pointerdown',()=>{if(!embedded&&track>=0&&localAudio.paused)localAudio.play().catch(()=>{})},{passive:true})
async function local(){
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
let prev=0,smooth={},garageKey=''
function frame(ms){
 requestAnimationFrame(frame)
 if(!visible)return
 let t=ms/1000,k=state?.track||0
 if(!W||!H||(typeof carSpritesLoading!=='undefined'&&carSpritesLoading))return;
 if(!me||state.phase!=='playing'){const c=selected(),m=c?.model||0,color=c?.color||'#ff623d',cacheKey=[W,H,resizeRevision,k,m,color,garageView].join('/');if(cacheKey!==garageKey){garage(k,m,color,0,garageView);garageKey=cacheKey}smooth={};prev=t;return}
 garageKey=''
 let dt=Math.min(.08,t-prev);prev=t
 let age=Math.min(.26,(ms-updated)/1000)
 let clock=state.clock+age
 let cars=state.players.map(p=>{
  let q=smooth[p.id]||{...p},d=p.d+(p.time?0:p.v*age),x=p.x+p.dx*age
  let ease=1-Math.exp(-dt*10)
  q.d+=(p.time?0:p.v*dt);q.d+=(d-q.d)*ease
  q.x+=p.dx*dt;q.x+=(x-q.x)*ease
  return smooth[p.id]={...p,d:q.d,x:q.x}
 })
 let self=smooth[uid]
 raceSound.update(clock>=0?self:null,cars,key)
 self.clock=clock
 render(k,self,cars,t)
 $('pos').innerHTML='<b>'+(sorted().indexOf(me)+1)+'º</b> / '+cars.length
 $('lap').innerHTML='VOLTA　'+Math.min(3,1+Math.floor(Math.max(0,me.d)/lengths[k]))+' / 3<br>'+Math.max(0,clock).toFixed(2)+' s'
 $('speed').innerHTML=(me.turbo?'IMPULSO　':clock-me.hit<.4?'IMPACTO　':'')+'<b>'+Math.round(me.v*3.6)+'</b> km/h'
 $('counter').textContent=me.time?'CHEGADA':clock<0?Math.ceil(-clock):clock<.85?'VAI!':state.limit-clock<30?Math.ceil(state.limit-clock)+' s':''
 $('progress').style.width=Math.max(0,Math.min(92,92*self.d/lengths[k]/3))+'%'
}
requestAnimationFrame(frame)
