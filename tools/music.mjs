// Compõe as músicas do jogo do zero e grava em MP3. Nada é amostra de outra música. Rode com: npm run music
import {writeFileSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {dirname,join} from 'node:path'
import {Mp3Encoder} from '@breezystack/lamejs'
const RATE=32000,N=60*RATE,TAU=Math.PI*2
const out=join(dirname(fileURLToPath(import.meta.url)),'..','public','music')
mkdirSync(out,{recursive:true})
const hz=n=>440*2**((n-69)/12),clip=(x,a,b)=>Math.max(a,Math.min(b,x))
let seed=0x53ac17b
function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
function noise(){return rnd()*2-1}
const wave=(p,h=10)=>{let v=0;for(let k=1;k<=h;k++)v+=Math.sin(p*k)/k;return v*.63}
function env(t,hold,a,r){return Math.min(1,t/a)*Math.min(1,Math.max(0,(hold+r-t)/r))}
function stereo(){return [new Float32Array(N),new Float32Array(N)]}
let bpm,beat,drums,bass,harmony,lead,guitar,fx
function reset(tempo,i){
 seed=0x435fe9+i*82379;bpm=tempo;beat=60/bpm
 ;[drums,bass,harmony,lead,guitar,fx]=Array.from({length:6},stereo)
}
const cache=new Map()
function add(bus,buf,beats,amp=1,pan=0){
 let start=Math.round(beats*beat*RATE)%N
 let left=amp*Math.sqrt((1-pan)/2),right=amp*Math.sqrt((1+pan)/2)
 for(let i=0;i<buf.length;i++){
  let pos=(start+i+N)%N,v=buf[i];bus[0][pos]+=v*left;bus[1][pos]+=v*right
 }
}
function synth(type,n,beats,variant=0){
 const hold=beats*beat,f=hz(n)
 const id=[type,n,hold.toFixed(5),variant].join('/')
 if(cache.has(id))return cache.get(id)
 const release={pad:.34,pluck:.20,keys:.30,lead:.12,bass:.07,sub:.045,muted:.05,open:.14,stab:.11}[type]
 const len=Math.ceil((hold+release)*RATE),out=new Float32Array(len)
 let p=0,lp=0,lp2=0,prev=0
 // Karplus-Strong string, excited by noise and processed through an amp/cab.
 let string,idx=0
 if(type==='muted'||type==='open'){
  string=new Float64Array(Math.max(2,Math.round(RATE/f)))
  for(let i=0;i<string.length;i++)string[i]=noise()*.85
 }
 for(let i=0;i<len;i++){
  const t=i/RATE;p+=TAU*f/RATE
  let x=0,E=1,a=.006
  if(type==='pad'){
   a=.09;let h=Math.min(12,Math.floor(RATE/(2*f*1.015)))
   x=(wave(p*.997,h)+wave(p*1.004+.7,h)+wave(p*1.008+1.3,h)+.45*Math.sin(p*.5))*.24
   const cutoff=.038+.018*Math.sin(t*1.5+variant)
   lp+=cutoff*(x-lp);x=lp
  }else if(type==='pluck'){
   a=.008;x=Math.sin(p+.65*Math.exp(-t*8)*Math.sin(p*2))*.72+Math.sin(p*2)*.12+Math.sin(p*3.01)*.08*Math.exp(-t*5)
   E=Math.exp(-t*3.9)
  }else if(type==='keys'){
   a=.012;x=Math.sin(p+1.9*Math.exp(-t*4)*Math.sin(p*2.003))*.62+Math.sin(p*1.003+.3)*.27+Math.sin(p*5.013)*.07*Math.exp(-t*13)
   E=(.30+.70*Math.exp(-t*2.3))*(1+.075*Math.sin(t*TAU*4.8))
  }else if(type==='lead'){
   a=.014;const pp=p+.23*Math.sin(t*TAU*5.1)*Math.min(1,t*2.8)
   x=.44*wave(pp,Math.min(9,Math.floor(RATE/(2*f))))+.37*wave(pp*.996+.4,8)+.26*Math.sin(pp)
   lp+=.22*(x-lp);x=lp
  }else if(type==='bass'){
   a=.003;x=.42*Math.sin(p)+.48*wave(p,10)+.2*wave(p*2,6)
   lp+=(.055+.16*Math.exp(-t*20))*(x-lp);x=Math.tanh(lp*1.75)*.78;E=.72+.28*Math.exp(-t*9)
  }else if(type==='sub'){
   a=.009;x=.85*Math.sin(p)+.15*Math.sin(p*2);E=.82+.18*Math.exp(-t*6)
  }else if(type==='muted'||type==='open'){
   a=.0025
   const v=string[idx],j=(idx+1)%string.length
   string[idx]=(v+string[j])*.5*(type==='muted'?.982:.9995)
   idx=j
   // Blend the string's upper partials with the sustained plucked fundamental.
   x=.85*v+.35*wave(p,Math.min(16,Math.floor(RATE/(2*f))))*Math.exp(-t*(type==='muted'?11:1.8))+.31*Math.sin(p)*Math.exp(-t*(type==='muted'?9:1.2))
   const hp=x-prev;prev=x;lp2+=.075*(x-lp2)
   const drive=Math.tanh((x-lp2*.35+hp*.19)*7)
   lp+=.30*(drive-lp);x=lp*.80
   E=type==='muted'?Math.exp(-t*5.2):.8+.2*Math.exp(-t*2)
  }else if(type==='stab'){
   a=.005;x=Math.tanh((wave(p,8)+.33*Math.sin(p*2))*1.8)*.7;lp+=.16*(x-lp);x=lp;E=Math.exp(-t*4)
  }
  out[i]=x*env(t,hold,a,release)*E
 }
 cache.set(id,out);return out
}
function note(bus,type,n,at,dur,amp,pan=0,variant=0){add(bus,synth(type,n,dur,variant),at,amp,pan)}
function chord(bus,type,notes,at,dur,amp){
 for(let i=0;i<notes.length;i++)note(bus,type,notes[i],at,dur,amp,[-.55,.22,-.12,.55,.0][i%5])
}
function drum(type,variant=0){
 const id='drum/'+type+'/'+variant
 if(cache.has(id))return cache.get(id)
 let len={kick:.43,snare:.35,clap:.32,hat:.12,openhat:.40,ride:.65,tom:.43,crash:1.8,reverse:1.1}[type]
 let x=new Float32Array(Math.ceil(len*RATE)),p=0,lp=0,lp2=0
 for(let i=0;i<x.length;i++){
  const t=i/RATE,r=noise();lp+=.15*(r-lp);lp2+=.022*(r-lp2)
  const h=r-lp,b=lp-lp2;let v=0
  if(type==='kick'){
   p+=TAU*(46+125*Math.exp(-t*32))/RATE
   v=Math.tanh(Math.sin(p)*2.2)*Math.exp(-t*10)+h*.17*Math.exp(-t*125)
  }else if(type==='snare'){
   p+=TAU*(168+50*Math.exp(-t*39))/RATE
   v=.57*(h*.47+b*1.28)*Math.exp(-t*10)+.38*Math.sin(p)*Math.exp(-t*20)+.12*r*Math.exp(-t*90)
  }else if(type==='clap'){
   let e=0;for(const d of [0,.012,.025])if(t>=d)e+=Math.exp(-(t-d)*60)
   v=(b*1.7+h*.5)*(.4*e+.42*Math.exp(-t*12))
  }else if(type==='hat'||type==='openhat'||type==='ride'||type==='crash'){
   const decay={hat:32,openhat:9,ride:5,crash:2.5}[type]
   let metal=0;for(const f of [3337,4271,5573,6899,8117])metal+=Math.sin(TAU*f*t+variant)*.2
   v=(h*.67+b*.22+metal*.19)*Math.exp(-t*decay)
  }else if(type==='tom'){
   p+=TAU*(78+variant*15+74*Math.exp(-t*18))/RATE
   v=.75*Math.sin(p)*Math.exp(-t*9)+h*.18*Math.exp(-t*60)
  }else if(type==='reverse'){v=(h*.65+b*.6)*Math.pow(t/len,2.0)*Math.min(1,(len-t)/.02)}
  x[i]=v*Math.min(1,t/.0016)*Math.min(1,(len-t)/.015)
 }
 cache.set(id,x);return x
}
function hit(type,at,amp,pan=0,v=0){add(drums,drum(type,v),at,amp,pan)}
function echo(bus,beats,amount,passes=3){
 let l=bus[0].slice(),r=bus[1].slice(),d=Math.round(beats*beat*RATE)
 for(let j=1;j<=passes;j++){
  const a=amount**j,delay=d*j
  for(let i=0;i<N;i++){
   let k=(i-delay+N)%N
   bus[0][i]+=a*(j%2?r[k]:l[k]);bus[1][i]+=a*(j%2?l[k]:r[k])
  }
 }
}
function reverb(bus,mix){
 let l=bus[0].slice(),r=bus[1].slice()
 const taps=[.037,.061,.089,.127,.181,.239]
 for(let j=0;j<taps.length;j++){
  let a=mix*(1-j*.115),d=Math.round(taps[j]*RATE)
  for(let i=0;i<N;i++){const k=(i-d+N)%N;bus[0][i]+=a*(j%2?r[k]:l[k]);bus[1][i]+=a*(j%2?l[k]:r[k])}
 }
}
function trance(){
 reset(144,0)
 const C=[[54,57,61,64],[50,57,62,66],[57,61,64,69],[52,56,59,64],[47,54,57,62],[52,56,59,66],[49,56,61,64],[52,57,59,64]]
 const roots=[42,38,45,40,35,40,37,40]
 const section=(bar)=>bar<4?0:bar<12?1:bar<16?2:bar<24?3:4
 const hook=[[0,1,73,.7],[.75,1,76,.32],[1.5,1,78,.38],[2.25,1,81,.65],[3.25,1,80,.5],[4.5,1,76,.9],[5.75,1,73,.42],[6.5,1,71,.42],[7.25,1,73,.5]]
 for(let b=0;b<36;b++){
  let at=b*4,q=(b>=24?[0,1,2,3,4,5,6,7][b%8]:b%4),ch=C[q],root=roots[q],s=section(b)
  chord(harmony,'pad',ch.map(x=>x+12),at,3.95,s===2?.18:.105)
  if(s>=3)chord(harmony,'pad',ch,at,3.95,.06)
  for(let i=0;i<4;i++){
   if(s!==2||i===0||i===2)hit('kick',at+i,s===2?.72:1.1,0,b%4)
   if(i%2===1){hit('clap',at+i,.73,.06,b%3);hit('snare',at+i,.20,-.08)}
   hit('openhat',at+i+.5,s===2?.15:.43,.28)
   for(let j=0;j<4;j++)if(j!==2)hit('hat',at+i+j*.25,.13+(j===3?.12:0),j%2?-.32:.34,j)
  }
  for(let i=0;i<16;i++){
   if(s!==2||i%4===2){
    let bn=root+(i%8===6?12:0)
    if(i%4!==0)note(bass,'bass',bn,at+i*.25,.215,.39+(i%4===2?.08:0))
   }
   const seq=[0,2,1,3,2,0,3,1,0,2,3,1,2,3,1,2]
   if(s!==0||i%2===0){
    let n=ch[seq[i]]+12+(i===7||i===15?12:0)
    note(lead,'pluck',n,at+i*.25,.125,s===2?.17:.26,(i%4-1.5)*.33)
   }
  }
  if((b===4||b===16||b===24||b===32))hit('crash',at,.68,.2)
  if(b%4===3){for(let i=0;i<4;i++)hit('snare',at+3+i*.25,.28+i*.055,.07,i);add(fx,drum('reverse'),at+1.35,.58,-.2)}
 }
 for(const b of [4,6,8,10,16,18,20,22,24,26,28,30,32,34]){
  const shift=b===10||b===22||b===30?-5:0
  for(let [t,_,n,d] of hook){
   if((b===8||b===20||b===28)&&t>5)n+=4
   note(lead,'lead',n+shift,b*4+t,d,.20,-.04)
   if(b>=24)note(lead,'pluck',n+12+shift,b*4+t+.125,d*.65,.095,.55)
  }
 }
 echo(lead,.75,.28);reverb(harmony,.095);reverb(lead,.08)
}
function metal(){
 reset(160,1)
 const roots=[35,35,38,33,35,40,38,33]
 const riff=[[0,.48,0],[.75,.20,0],[1.25,.22,7],[1.75,.22,0],[2,.4,0],[2.75,.2,3],[3.25,.20,5],[3.5,.39,0]]
 const alt=[[0,.2,0],[.25,.2,0],[.75,.35,12],[1.25,.22,0],[1.5,.23,0],[2,.45,3],[2.75,.2,5],[3,.75,7]]
 function power(n,at,dur,amp,type){
  for(const pan of [-.81,.81]){
   note(guitar,type,n,at+(pan>0?.011:0),dur,amp,pan,pan>0?1:0)
   note(guitar,type,n+7,at+(pan>0?.011:0),dur,amp*.62,pan,pan>0?2:3)
   if(type==='open')note(guitar,type,n+12,at,dur,amp*.35,pan)
  }
 }
 for(let b=0;b<40;b++){
  let at=b*4,r=roots[b%8],chorus=(b>=8&&b<16)||(b>=24&&b<32)||b>=36,breakdown=b>=16&&b<20
  let fig=breakdown?[[0,.85,0],[1.5,.27,0],[2,.9,6],[3.5,.25,0]]:chorus?[[0,.91,0],[1.25,.45,0],[2,1.15,7],[3.5,.39,3]]:b%4===3?alt:riff
  for(let [p,d,j] of fig){
   const z=r+j,type=(chorus&&d>.35)||breakdown&&d>.5?'open':'muted'
   power(z,at+p,d,type==='open'?.25:.31,type)
   note(bass,'sub',z-12,at+p,d,.62)
   note(bass,'bass',z,at+p,d,.29)
   hit('kick',at+p,.94)
   if(!breakdown&&b%4!==0&&d>.4)hit('kick',at+p+.25,.78)
  }
  for(let i=0;i<16;i++)hit(i%4===2?'openhat':'hat',at+i*.25,i%2===0?.30:.15,i%2===0?.26:-.26,i%3)
  hit('snare',at+(breakdown?2:1),.96,-.06);if(!breakdown)hit('snare',at+3,.99,-.06)
  if(chorus){
   chord(harmony,'pad',[r+24,r+27,r+31,r+34],at,3.9,.10)
   let melodic=[r+24,r+27,r+31,r+29,r+27,r+34,r+31,r+27]
   for(let i=0;i<8;i++)note(lead,'stab',melodic[i],at+i*.5,.36,.17,i%2?.22:-.22)
  }else if(!breakdown){
   for(let i=0;i<4;i++)note(lead,'stab',r+24+(i%2?7:0),at+i+.5,.16,.19,i%2?.40:-.4)
  }
  if(b%8===0||b===20||b===36)hit('crash',at,.82,.28)
  if(b%4===3){hit('tom',at+3,.53,-.5,2);hit('tom',at+3.25,.60,0,1);hit('tom',at+3.5,.66,.4,0);hit('kick',at+3.75,.85)}
 }
 reverb(guitar,.035);echo(lead,.5,.18,2);reverb(lead,.08)
}
function chill(){
 reset(128,2)
 const C=[[53,57,60,64,67],[50,53,57,60,64],[48,55,59,62,64],[50,55,59,62,67],[52,55,59,64,67],[53,57,60,64,69],[50,57,60,64,67],[48,55,60,62,64]]
 const roots=[41,38,36,43,40,41,38,36]
 const mel=[[.5,72,.36],[1.25,74,.60],[2.25,76,.44],[3.5,79,.35],[4.5,77,.52],[5.5,76,.45],[6.25,72,.55],[7.25,69,.5]]
 for(let b=0;b<32;b++){
  let at=b*4,q=b%8,ch=C[q],r=roots[q],soft=b>=16&&b<20
  chord(harmony,'pad',ch.map(x=>x+12),at,3.95,.072)
  chord(harmony,'keys',ch,at+.06,1.05,.15)
  chord(harmony,'keys',ch.map((x,i)=>i===0?x+12:x),at+1.53,.70,.115)
  chord(harmony,'keys',ch,at+2.79,.90,.125)
  for(let i of [0,1.75,2.5,3.5]){hit('kick',at+i,soft?.60:.91,0,b%3)}
  hit('snare',at+1,.72,-.08);hit('clap',at+1,.22,.10)
  hit('snare',at+3,.76,-.08);hit('snare',at+2.75,.23,.12)
  for(let i=0;i<16;i++){
   const delay=i%2?.024:0
   hit('hat',at+i*.25+delay,i%4===0?.21:i%2?.095:.16,i%2?-.44:.38,i%3)
  }
  hit('openhat',at+.5,.28,.44);hit('ride',at+2.5,.19,-.30)
  for(const [a,d,j] of [[0,.66,0],[1.25,.42,0],[2,.42,7],[2.75,.48,12],[3.5,.35,0]])note(bass,'sub',r+j,at+a,d,soft?.46:.62)
  for(let i=0;i<4;i++)if(!soft||i%2===0)note(lead,'pluck',ch[(i*2+b)%5]+12,at+i+(.25+i%2*.25),.22,.15,i%2?.50:-.5)
  if(b%8===0)hit('crash',at,.32,.5)
  if(b%4===3)hit('snare',at+3.75,.25,.12)
 }
 for(let b of [4,6,8,10,12,14,20,22,24,26,28,30]){
  for(let [t,n,d] of mel)note(lead,'keys',n+(b%8===6?2:0),b*4+t,d,.19,.13)
 }
 echo(lead,.75,.28);reverb(harmony,.115);reverb(lead,.09)
}
function menu(){
 reset(128,3)
 const roots=[40,40,43,45,40,38,36,38]
 const figures=[
  [[0,.42,0],[.75,.20,0],[1,.20,0],[1.5,.38,7],[2,.42,0],[2.75,.22,3],[3.25,.52,5]],
  [[0,.42,0],[.75,.22,0],[1.25,.22,7],[1.75,.20,0],[2,.65,3],[3,.20,0],[3.5,.32,7]],
  [[0,.72,0],[1,.35,7],[1.75,.22,0],[2,.42,3],[2.75,.22,5],[3.25,.54,0]]
 ]
 const melody=[[.25,0,.55],[1,3,.38],[1.5,7,.64],[2.5,10,.34],[3,7,.64],[4.25,12,.58],[5,10,.38],[5.5,7,.60],[6.5,5,.36],[7,3,.70]]
 for(let b=0;b<32;b++){
  const at=b*4,r=roots[b%8],chorus=(b>=8&&b<16)||(b>=24),breakdown=b>=16&&b<20
  const fig=breakdown?[[0,.75,0],[1.5,.25,0],[2,.75,7],[3.5,.25,3]]:chorus?figures[2]:figures[b%2]
  for(const [t,d,j] of fig){
   const n=r+j,type=chorus||breakdown?'open':'muted'
   for(const pan of [-.78,.78]){
    const start=at+t+(pan>0?.009:0)
    note(guitar,type,n,start,d,.27,pan)
    note(guitar,type,n+7,start,d,.16,pan,1)
   }
   note(bass,'bass',n-12,at+t,d,.46)
   hit('kick',at+t,.86)
  }
  hit('snare',at+1,.91,-.07);hit('snare',at+3,.95,-.07)
  for(let i=0;i<8;i++)hit(i===7&&b%4===3?'openhat':'hat',at+i*.5,i%2?.17:.25,i%2?-.34:.32,i%3)
  if(b%8===0||b===20)hit('crash',at,.59,.26)
  if(b%4===3){hit('tom',at+3.25,.45,-.3,1);hit('tom',at+3.5,.51,.3,0)}
  if(chorus)chord(harmony,'pad',[r+12,r+19],at,3.9,.045)
 }
 for(const b of [4,8,12,20,24,28]){
  const shift=b===12||b===28?3:0
  for(const [t,n,d] of melody)note(lead,'lead',64+n+shift,b*4+t,d,.19,-.03)
 }
 echo(lead,.75,.23);reverb(lead,.075);reverb(guitar,.035)
}
// ---- Músicas novas
/** Neon: synthwave noturno. */
function synthwave(){
 reset(112,4)
 const C=[[57,60,64,69],[53,57,60,65],[48,55,60,64],[55,59,62,67]],roots=[33,29,36,31]
 const mel=[[0,76,1.4],[1.5,79,.45],[2,81,1.4],[3.5,79,.45],[4,76,.9],[5,74,.9],[6,72,.9],[7,74,.9]]
 for(let b=0;b<28;b++){
  const at=b*4,q=b%4,ch=C[q],r=roots[q],low=b<4||b>=16&&b<18
  chord(harmony,'pad',ch.map(x=>x+12),at,3.95,.11);chord(harmony,'pad',ch,at,3.95,.07)
  for(let i=0;i<8;i++){note(bass,'bass',r+12*(i%2),at+i*.5,.42,low?.34:.5);if(i%2===0&&!low)hit('kick',at+i*.5,1)}
  if(!low)for(const x of [1,3]){hit('snare',at+x,.95,-.05);hit('clap',at+x,.5,.1)}
  for(let i=0;i<16;i++){hit('hat',at+i*.25,i%4===2?.3:.13,i%2?.35:-.35,i%3);if(b>=4)note(lead,'pluck',ch[[0,1,2,3,2,1,3,2][i%8]]+12+(i>7?12:0),at+i*.25,.2,.17,i%2?.45:-.45)}
  if(b%8===4)hit('crash',at,.5,.3)
  if(b%4===3)for(let i=0;i<4;i++)hit('tom',at+3+i*.25,.55,-.5+i*.33,3-i)
 }
 for(const b of [6,10,12,14,18,20,22,24,26])for(const [t,n,d] of mel){note(lead,'lead',n,b*4+t,d,.21,0);if(b>=18)note(lead,'lead',n-5,b*4+t,d,.09,.4)}
 echo(lead,.75,.33);reverb(harmony,.12);reverb(lead,.1);reverb(drums,.02)
}
/** Garganta: baião com guitarra. Zabumba no contratempo e triângulo sem parar. */
function baiao(){
 reset(120,5)
 const roots=[40,40,38,40,45,43,38,40],mode=[0,2,4,6,7,9,10,12]
 const riff=[[0,7],[.5,6],[.75,7],[1.5,10],[2,9],[2.5,7],[3,6],[3.5,4]],riff2=[[0,0],[.5,4],[.75,6],[1.5,7],[2,6],[2.5,4],[3,2],[3.5,0]]
 for(let b=0;b<30;b++){
  const at=b*4,r=roots[b%8],calm=b<2||b>=14&&b<16,full=b>=8&&b<14||b>=18
  for(const h of [0,2]){hit('kick',at+h,1.05);hit('kick',at+h+.75,.8);if(!calm){hit('tom',at+h+1.5,.6,-.2,0);hit('snare',at+h+1,.5,.1);hit('clap',at+h+1.75,.32,.25)}}
  for(let i=0;i<16;i++)hit(i%4===2?'openhat':'hat',at+i*.25,i%4===2?.26:.13,.42,i%3)
  for(const [t,d] of [[0,.6],[.75,.5],[1.5,.4],[2,.6],[2.75,.5],[3.5,.4]])note(bass,'bass',r-(t===1.5||t===3.5?5:0),at+t,d,.55)
  if(full)for(const pan of [-.75,.75]){for(const [t,d] of [[0,.7],[.75,.6],[2,.7],[2.75,.6]]){note(guitar,'open',r,at+t,d,.2,pan,pan>0?1:0);note(guitar,'open',r+7,at+t,d,.13,pan,2)}}
  else for(let i=0;i<8;i++)note(guitar,'muted',r+12+(i%3===0?7:0),at+i*.5,.22,.22,i%2?.4:-.4)
  const m=b%2?riff2:riff
  if(!calm)for(const [t,n] of m){const k=r>43?-5:0;note(lead,full?'lead':'keys',64+n+k+(r===38?-2:0),at+t,.42,full?.19:.25,-.1);if(full)note(lead,'pluck',76+n+k+(r===38?-2:0),at+t,.3,.1,.4)}
  if(b%8===0)hit('crash',at,.5,.3)
  if(b%4===3)for(let i=0;i<4;i++)hit('tom',at+3+i*.25,.6,i%2?.4:-.4,i%3)
 }
 void mode;echo(lead,.75,.22);reverb(lead,.08);reverb(guitar,.04)
}
/** Geleira: drum and bass gelado. */
function gelo(){
 reset(176,6)
 const C=[[57,60,64,67,71],[53,57,60,64,67],[50,57,60,65,69],[52,55,59,64,67]],roots=[33,29,38,28]
 const mel=[[0,83,1.8],[2,79,.9],[3,76,2.6],[6,74,.9],[7,76,.9],[8,79,1.8],[10,76,.9],[11,71,3.5]]
 for(let b=0;b<44;b++){
  const at=b*4,q=(b>>1)%4,ch=C[q],r=roots[q],calm=b<4||b>=20&&b<26
  if(b%2===0){chord(harmony,'pad',ch.map(x=>x+12),at,7.9,.1);chord(harmony,'keys',ch.map(x=>x+12),at,2.6,.1)}
  if(!calm){hit('kick',at,1.05);hit('kick',at+2.5,.95);hit('snare',at+1,1,-.05);hit('snare',at+3,1,-.05);hit('snare',at+1.75,.22,.2,1);hit('snare',at+2.25,.18,-.2,2);if(b%2)hit('kick',at+1.5,.6)}
  else hit('kick',at,.7)
  for(let i=0;i<8;i++)hit(i===5?'openhat':'hat',at+i*.5,i%2?.3:.17,i%2?.3:-.3,i%3)
  if(!calm)for(const [t,d,j] of [[0,.9,0],[1.25,.6,0],[2,.45,12],[2.5,1.2,0]]){note(bass,'sub',r+12+j-(r>33?12:0),at+t,d,.62);note(bass,'bass',r+12+j-(r>33?12:0),at+t,d,.2)}
  for(let i=0;i<8;i++)note(lead,'pluck',ch[(i*3+b)%5]+24,at+i*.5,.3,.13,i%2?.6:-.6)
  if(b%8===4)hit('crash',at,.5,-.3)
  if(b%8===3)add(fx,drum('reverse'),at+.5,.6,0)
 }
 for(const b of [4,8,12,16,22,26,30,34,38])for(const [t,n,d] of mel)note(lead,b>=26?'lead':'keys',n,b*4+t,d,b>=26?.16:.22,.05)
 echo(lead,1.5,.4,4);reverb(harmony,.14);reverb(lead,.13)
}
/** Mata: batucada pesada com baixo de festa. */
function batucada(){
 reset(104,7)
 const roots=[36,36,39,34],call=[[0,67,.3],[.5,67,.3],[.75,70,.5],[1.5,72,.6],[2.5,70,.3],[2.75,67,.3],[3,65,.3],[3.5,67,.45]],ans=[[0,72,.3],[.5,75,.3],[.75,74,.5],[1.5,72,.6],[2.5,70,.9]]
 const tam=[1,0,1,0,0,1,0,1,0,1,0,1,0,0,1,0]
 for(let b=0;b<26;b++){
  const at=b*4,r=roots[b%4],calm=b<2||b>=12&&b<14,big=b>=6&&b<12||b>=16
  for(const h of [0,2]){hit('tom',at+h,.75,-.1,0);hit('kick',at+h+1,1.15);hit('tom',at+h+1.75,.55,.2,0);if(big)hit('kick',at+h+.5,.5)}
  for(let i=0;i<16;i++){
   hit('hat',at+i*.25,i%4===0||i%4===3?.3:.13,.36,i%3)
   if(!calm)hit('snare',at+i*.25,i%4===3?.42:i%4===0?.2:.09,-.3,i%3)
   if(tam[i]&&b>=4)hit('clap',at+i*.25,.3,.5)
   if(big&&(i===6||i===14))hit('tom',at+i*.25,.6,-.5,3)
  }
  for(const [t,d,j] of [[0,.5,0],[.75,.5,0],[1.5,.35,7],[2,.5,0],[2.75,.5,3],[3.5,.35,5]])note(bass,'bass',r+j-(calm?0:0),at+t,d,.62)
  note(bass,'sub',r,at,1.6,.4);note(bass,'sub',r,at+2,1.6,.4)
  if(!calm)for(const t of [.5,1.25,2.5,3.25])chord(harmony,'stab',[r+24,r+27,r+31,r+34],at+t,.2,.1)
  chord(harmony,'pad',[r+24,r+31,r+34],at,3.9,.07)
  if(b>=2)for(const [t,n,d] of (b%2?ans:call)){const k=r===39?3:r===34?-2:0;note(lead,big?'lead':'pluck',n+k,at+t,d,big?.22:.36,0);if(big)note(lead,'pluck',n+k+12,at+t,d,.13,.5)}
  if(b%8===0)hit('crash',at,.4,.3)
  if(b%4===3)for(let i=0;i<8;i++)hit('tom',at+3+i*.125,.35+i*.05,i%2?.5:-.5,i%4)
 }
 echo(lead,.75,.24);reverb(lead,.08);reverb(harmony,.08)
}
function finish(k){
 const l=new Float32Array(N),r=new Float32Array(N)
 let peak=0,sum=0,prevL=0,prevR=0,highL=0,highR=0
 for(let i=0;i<N;i++){
  const pos=(i/RATE/beat)%1
  let sc=k==='orbita'||k==='neon'?.58+.42*Math.min(1,pos/.42):k==='baia'||k==='geleira'?.86+.14*Math.min(1,pos/.30):1
  for(let c=0;c<2;c++){
   const v=drums[c][i]*.73+bass[c][i]*sc*.87+harmony[c][i]*sc+lead[c][i]*sc+guitar[c][i]*.85+fx[c][i]
   const a=Math.tanh(v*.80)
   if(c===0){highL=.9985*(highL+a-prevL);prevL=a;l[i]=highL}else{highR=.9985*(highR+a-prevR);prevR=a;r[i]=highR}
  }
  peak=Math.max(peak,Math.abs(l[i]),Math.abs(r[i]));sum+=(l[i]*l[i]+r[i]*r[i])/2
 }
 const scale=.86/peak,enc=new Mp3Encoder(2,RATE,112),parts=[],B=1152
 // Meio segundo a mais, repetindo o começo: o jogo emenda a volta dentro dessa sobra, sem buraco.
 const M=Math.ceil((N+RATE/2)/B)*B,pcm=(x)=>{const q=new Int16Array(M);for(let i=0;i<M;i++)q[i]=Math.round(clip(x[i%N]*scale*32767,-32767,32767));return q}
 const L=pcm(l),R=pcm(r)
 for(let i=0;i<M;i+=B){const b=enc.encodeBuffer(L.subarray(i,i+B),R.subarray(i,i+B));if(b.length)parts.push(Buffer.from(b))}
 parts.push(Buffer.from(enc.flush()))
 const data=Buffer.concat(parts)
 writeFileSync(join(out,k+'.mp3'),data)
 console.log(k,bpm+' BPM',Math.round(data.length/1024)+' KB','RMS '+(20*Math.log10(Math.sqrt(sum/N)*scale)).toFixed(1)+' dB')
 cache.clear();drums=bass=harmony=lead=guitar=fx=null
}
const SONGS={orbita:trance,neon:synthwave,baia:chill,canion:baiao,geleira:gelo,mata:batucada,forja:metal,menu}
for(const k of process.argv.length>2?process.argv.slice(2):Object.keys(SONGS)){SONGS[k]();finish(k)}
