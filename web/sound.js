/* Responsive turbine and impact sound design. Local Web Audio synthesis. */
const raceSound=(()=>{
 let ctx,master,motor,wind,voices=[],noise,enabled=true,volume=.72
 function unlock(){
  try{
   if(!ctx){
    const AC=window.AudioContext||window.webkitAudioContext
    if(!AC)return
    ctx=new AC();master=ctx.createGain();master.gain.value=enabled?volume*.68:0;master.connect(ctx.destination)
    const n=ctx.sampleRate*2
    noise=ctx.createBuffer(1,n,ctx.sampleRate)
    const data=noise.getChannelData(0);let last=0
    for(let i=0;i<n;i++){last=.42*last+(Math.random()*2-1)*.58;data[i]=last}
    function tone(type,hz){
     const osc=ctx.createOscillator(),level=ctx.createGain()
     osc.type=type;osc.frequency.value=hz;level.gain.value=0
     osc.connect(level);level.connect(master);osc.start()
     return {osc,level}
    }
    function airflow(){
     const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),level=ctx.createGain()
     source.buffer=noise;source.loop=true;filter.type='lowpass';filter.frequency.value=200;level.gain.value=0
     source.connect(filter);filter.connect(level);level.connect(master);source.start()
     return {filter,level}
    }
    motor=[tone('sawtooth',42),tone('triangle',84),tone('sine',187)]
    wind=airflow()
    voices=Array.from({length:5},()=>tone('triangle',96))
   }
   if(ctx.state!=='running')ctx.resume().catch(()=>{})
  }catch(e){console.warn('Audio init',e)}
 }
 function set(p,v,t=.08){if(!ctx)return;p.setTargetAtTime(v,ctx.currentTime,t)}
 function settings(on,v=1){
  v=Math.min(1,Math.max(0,Number.isFinite(v)?v:1))
  if(enabled===on&&volume===v)return
  enabled=on;volume=v;if(ctx)set(master.gain,enabled?volume*.68:0)
 }
 function update(me,cars,key){
  if(!ctx||!motor)return
  let active=!!me&&!me.time,throttle=key&1?1:0,v=active?Math.max(0,me.v):0,boost=active&&me.turbo>0
  const load=active?Math.min(1,v/125):0
  const hz=46+v*.90+throttle*9+(boost?32:0)+(me?.model||0)*1.7
  for(let i=0;i<3;i++){
   set(motor[i].osc.frequency,hz*[1,2.02,4.5][i],.045)
   set(motor[i].level.gain,active?([.075,.12,.04][i])*(.55+load*.54+throttle*.25+(boost?.2:0)):0)
  }
  set(wind.filter.frequency,180+load*1550+(boost?600:0));set(wind.level.gain,active?.05+load*.12:0)
  const others=active?cars.filter(p=>p.id!==me.id).sort((a,b)=>Math.abs(a.d-me.d)-Math.abs(b.d-me.d)).slice(0,5):[]
  voices.forEach((o,i)=>{
   const p=others[i],dist=p?Math.hypot(p.d-me.d,(p.x-me.x)*1.8):999
   set(o.osc.frequency,p?68+p.v*.72+Math.max(-16,Math.min(16,(p.v-v)*.3)):70)
   set(o.level.gain,p&&dist<48?.062*(1-dist/48)**2:0)
  })
 }
 function impact(strength,pan=0){
  if(!ctx||!enabled||!noise||ctx.state!=='running')return
  const t=ctx.currentTime,power=Math.max(.12,Math.min(1,strength||.3))
  const src=ctx.createBufferSource(),f=ctx.createBiquadFilter(),amp=ctx.createGain(),panner=ctx.createStereoPanner?.()
  src.buffer=noise;f.type='bandpass';f.frequency.setValueAtTime(1700+power*2300,t);f.frequency.exponentialRampToValueAtTime(220,t+.28);f.Q.value=.7
  amp.gain.setValueAtTime(.40*power,t);amp.gain.exponentialRampToValueAtTime(.001,t+.33)
  src.connect(f);f.connect(amp)
  if(panner){panner.pan.value=Math.max(-1,Math.min(1,pan));amp.connect(panner);panner.connect(master)}else amp.connect(master)
  src.start(t,Math.random());src.stop(t+.34)
  const osc=ctx.createOscillator(),g=ctx.createGain()
  osc.type='triangle';osc.frequency.setValueAtTime(135+power*70,t);osc.frequency.exponentialRampToValueAtTime(44,t+.17)
  g.gain.setValueAtTime(.36*power,t);g.gain.exponentialRampToValueAtTime(.001,t+.21)
  osc.connect(g);g.connect(master);osc.start(t);osc.stop(t+.22)
 }
 return {unlock,settings,update,impact}
})()
addEventListener('pointerdown',()=>raceSound.unlock(),{passive:true})
addEventListener('keydown',()=>raceSound.unlock(),{passive:true})
