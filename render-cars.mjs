import {deflateSync} from 'node:zlib'
import {writeFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
const root=dirname(fileURLToPath(import.meta.url)),out=join(root,'web')
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t
const sub=(a,b)=>a.map((v,i)=>v-b[i]),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const unit=a=>{let l=Math.hypot(...a)||1;return a.map(v=>v/l)}
const P='paint',dark='black',metal='metal',glass='glass',rubber='rubber',chrome='chrome',black='black',carbon='carbon',white='white',cyan='cyan',red='red',amber='amber',lamp='lamp',rear='rear',plate='plate'
const materials={
 paint:{rgb:[170,176,184],rough:.34},black:{rgb:[22,29,35],rough:.72},rubber:{rgb:[33,39,45],rough:.84},
 glass:{rgb:[26,46,65],rough:.16},metal:{rgb:[113,130,145],rough:.34},carbon:{rgb:[42,49,58],rough:.64},
 chrome:{rgb:[190,206,217],rough:.15},white:{rgb:[218,242,255],glow:.9},cyan:{rgb:[74,224,255],glow:1.1},
 red:{rgb:[222,23,42],glow:.75},amber:{rgb:[246,151,43],glow:.5},lamp:{rgb:[57,67,79],rough:.28},
 rear:{rgb:[74,21,29],rough:.32},plate:{rgb:[205,214,218],rough:.65},
}
const specs=[
 // length,width,belt,hood,deck,roof height, cabin stations, silhouette, lamp style, jet size
 {n:'KARD',L:2.16,w:1.00,belt:.94,hood:.82,deck:.92,H:1.60,c:[-.52,-.30,.50,.74,.92],r:.77,taper:.84,style:'split',nose:.82,tail:.93,jet:[.39,.69],trim:'cross'},
 {n:'TIGR',L:2.43,w:1.08,belt:1.00,hood:.94,deck:.99,H:1.80,c:[-.50,-.30,.53,.74,.91],r:.84,taper:.91,style:'diamond',nose:.92,tail:.95,jet:[.44,.80],trim:'luxsuv'},
 {n:'DUST',L:2.28,w:1.11,belt:1.02,hood:.94,deck:1.01,H:1.88,c:[-.53,-.34,.61,.83,.95],r:.91,taper:.97,style:'square',nose:.95,tail:.98,jet:[.48,.75],trim:'offroad'},
 {n:'CITR',L:2.50,w:.98,belt:.83,hood:.62,deck:.83,H:1.37,c:[-.55,-.25,.16,.62,.76],r:.78,taper:.68,style:'blade',nose:.84,tail:.88,jet:[.32,.65],trim:'sedan'},
 {n:'PULSE',L:1.94,w:.93,belt:.81,hood:.54,deck:.80,H:1.50,c:[-.60,-.22,.47,.70,.87],r:.75,taper:.85,style:'tear',nose:.69,tail:.91,jet:[.30,.58],trim:'hatch'},
 {n:'VORTEX',L:2.31,w:1.14,belt:.68,hood:.38,deck:.64,H:1.06,c:[-.42,-.16,.18,.55,.87],r:.68,taper:.59,style:'oval',nose:.67,tail:.96,jet:[.33,.87],trim:'sport'},
 {n:'GLIDE',L:2.03,w:.93,belt:.81,hood:.70,deck:.80,H:1.41,c:[-.57,-.34,.53,.79,.93],r:.86,taper:.91,style:'rect',nose:.95,tail:.95,jet:[.34,.62],trim:'square'},
 {n:'FLEX',L:2.13,w:.95,belt:.80,hood:.52,deck:.78,H:1.43,c:[-.63,-.22,.41,.65,.84],r:.72,taper:.83,style:'swept',nose:.73,tail:.87,jet:[.31,.72],trim:'hatchsport'},
 {n:'H-RX',L:2.24,w:1.04,belt:.93,hood:.76,deck:.91,H:1.57,c:[-.58,-.28,.22,.55,.84],r:.78,taper:.72,style:'bar',nose:.83,tail:.94,jet:[.38,.75],trim:'coupe'},
 {n:'H20',L:2.03,w:.93,belt:.81,hood:.60,deck:.80,H:1.44,c:[-.56,-.27,.46,.72,.9],r:.80,taper:.88,style:'hook',nose:.78,tail:.88,jet:[.32,.64],trim:'urban'},
 {n:'SCORT',L:2.22,w:.97,belt:.78,hood:.65,deck:.76,H:1.37,c:[-.55,-.31,.30,.62,.90],r:.83,taper:.82,style:'retro',nose:.94,tail:.93,jet:[.35,.64],trim:'classic'},
 {n:'SENTR',L:2.55,w:1.03,belt:.87,hood:.65,deck:.86,H:1.36,c:[-.51,-.22,.24,.58,.73],r:.78,taper:.70,style:'v',nose:.83,tail:.90,jet:[.36,.75],trim:'luxsedan'},
 {n:'KADET',L:2.17,w:.99,belt:.75,hood:.48,deck:.73,H:1.30,c:[-.53,-.25,.27,.60,.94],r:.78,taper:.78,style:'wedge',nose:.76,tail:.95,jet:[.33,.67],trim:'wedge'},
]
const frontColors=['#ef653d','#566bde','#81994f','#e8edf4','#428fd1','#eebb30','#d4d8db','#fe7b35','#8935d0','#39bece','#c06654','#a0b8ce','#bfaa76']
function rgb(s){return s.match(/../g).slice(0,3).map(t=>parseInt(t,16))}
function makeCar(s,idx){
 const mesh=[]
 function tri(a,b,c,m,expected=null){
  let n=unit(cross(sub(b,a),sub(c,a)))
  if(expected&&dot(n,expected)<0)n=n.map(v=>-v)
  if(Math.hypot(...cross(sub(b,a),sub(c,a)))>1e-7)mesh.push({v:[a,b,c],n,m})
 }
 function face(points,m,n=null){
  for(let k=1;k<points.length-1;k++)tri(points[0],points[k],points[k+1],m,n)
 }
 function quad(a,b,c,d,m,n=null){tri(a,b,c,m,n);tri(a,c,d,m,n)}
 function line3(a,b,r,m,segments=6){
  const u=unit(sub(b,a)),ref=Math.abs(u[1])>.85?[1,0,0]:[0,1,0],v=unit(cross(u,ref)),w=unit(cross(u,v))
  let ring=(p,i)=>p.map((z,j)=>z+r*(v[j]*Math.cos(i*2*Math.PI/segments)+w[j]*Math.sin(i*2*Math.PI/segments)))
  for(let i=0;i<segments;i++){let n=v.map((z,j)=>z*Math.cos((i+.5)*2*Math.PI/segments)+w[j]*Math.sin((i+.5)*2*Math.PI/segments));quad(ring(a,i),ring(b,i),ring(b,i+1),ring(a,i+1),m,n)}
 }
 function path(p,r,m){for(let i=1;i<p.length;i++)line3(p[i-1],p[i],r,m)}
 function cube(x,y,z,dx,dy,dz,m){
  const a=(i,j,k)=>[x+i*dx,y+j*dy,z+k*dz]
  for(let q of [-1,1]){
   quad(a(q,-1,-1),a(q,1,-1),a(q,1,1),a(q,-1,1),m,[q,0,0]);quad(a(-1,q,-1),a(1,q,-1),a(1,q,1),a(-1,q,1),m,[0,q,0]);quad(a(-1,-1,q),a(1,-1,q),a(1,1,q),a(-1,1,q),m,[0,0,q])
  }
 }
 const {L,w,belt,hood,deck,H}=s
 // Body loft. Longitudinal stations form a curved nose, pronounced wheel
 // shoulders, concave door panels, a separate boot and a lower diffuser.
 const steps=[
 [-1,s.nose*.92,.37,hood-.065],[-.985,s.nose,.24,hood],[-.91,lerp(s.nose,1,.55),.24,lerp(hood,belt,.32)],[-.76,.99,.24,lerp(hood,belt,.68)],
 [-.61,1,.24,belt-.018],[-.45,.985,.25,belt],[-.20,.96,.26,belt+.005],[.12,.965,.26,belt],[.38,.99,.24,belt],[.64,1,.24,belt-.005],
 [.80,lerp(s.tail,1,.60),.25,lerp(belt,deck,.46)],[.94,s.tail,.27,deck],[.99,s.tail*.97,.29,deck-.045],[1,s.tail*.92,.37,deck-.075]]
 if(s.trim==='sport'){steps[4][3]-=.08;steps[5][3]-=.04;steps[10][3]=deck+.02}
 function shellRing(st){
  const [z,width,y0,top]=st,W=w*width,Y=top-y0
  return [[0,y0,z*L],[-W*.67,y0,z*L],[-W*.88,y0+Y*.12,z*L],[-W*.96,y0+Y*.40,z*L],[-W,y0+Y*.69,z*L],[-W*.97,y0+Y*.86,z*L],[-W*.86,top-.015,z*L],[-W*.52,top+.018,z*L],[0,top+.029,z*L],[W*.52,top+.018,z*L],[W*.86,top-.015,z*L],[W*.97,y0+Y*.86,z*L],[W,y0+Y*.69,z*L],[W*.96,y0+Y*.40,z*L],[W*.88,y0+Y*.12,z*L],[W*.67,y0,z*L]]
 }
 const rings=steps.map(shellRing)
 for(let i=1;i<rings.length;i++)for(let j=0;j<16;j++){
  let k=(j+1)%16,n=unit([rings[i][j][0]+rings[i][k][0],(rings[i][j][1]+rings[i][k][1])*.5-(steps[i][2]+steps[i][3])*.5,0])
  quad(rings[i-1][j],rings[i][j],rings[i][k],rings[i-1][k],j===0||j===15?dark:P,n)
 }
 face(rings[0],P,[0,0,-1]);face(rings.at(-1),P,[0,0,1])
 // Cabin loft: windshield, roof crown, pillars and separate rear glass.
 const [fa,roofF,roofR,rearR,ra]=s.c
 const cbase=belt+.025, roof=(s.trim==='sport'?cbase+.36:H)
 const cs=[
 [fa,w*.86,cbase,cbase+.02], [lerp(fa,roofF,.35),w*.84,cbase,lerp(cbase,roof,.38)], [lerp(fa,roofF,.74),w*s.r,cbase,lerp(cbase,roof,.83)], [roofF,w*s.r,cbase,roof],
 [lerp(roofF,roofR,.25),w*s.r,cbase,roof+.035],[lerp(roofF,roofR,.68),w*s.r*.99,cbase,roof+.025],[roofR,w*s.r*.96,cbase,roof-.018],
 [lerp(roofR,rearR,.48),w*lerp(s.r,s.taper,.45),cbase,lerp(roof,cbase,.38)],[rearR,w*s.taper,cbase,lerp(roof,cbase,.73)],[ra,w*s.taper*.99,cbase,cbase+.018]
 ]
 if(['offroad','square','luxsuv'].includes(s.trim)){cs[7][3]=roof-.035;cs[8][3]=roof-.09}
 // Each section has side glass, body-colored shoulder, crowned roof.
 function cabRing([z,width,base,y]){
  let u=w*.856
  return [[-u,base,z*L],[-u*.985,base+.025,z*L],[-width*.99,y-.045,z*L],[-width*.89,y,z*L],[-width*.50,y+.018,z*L],[0,y+.026,z*L],[width*.50,y+.018,z*L],[width*.89,y,z*L],[width*.99,y-.045,z*L],[u*.985,base+.025,z*L],[u,base,z*L]]
 }
 const cr=cs.map(cabRing)
 for(let i=1;i<cr.length;i++)for(let j=0;j<cr[i].length-1;j++){
  const side=j<=2||j>=7
  const windowRoof=(i<=3||i>=8)
  const m=side?(j===0||j===9?P:glass):windowRoof?glass:P
  const n=unit([cr[i][j][0]+cr[i][j+1][0],(cr[i][j][1]+cr[i][j+1][1])*.5-cbase,(i<=3?-1:i>=8?1:0)*.55])
  quad(cr[i-1][j],cr[i][j],cr[i][j+1],cr[i-1][j+1],m,n)
 }
 // Window frames and pillars conform to the original roof sections.
 for(let d of [-1,1]){
  const side=d<0?0:10,upper=d<0?3:7
  const topLine=cr.map(r=>r[upper].map((v,j)=>v+(j===0?d*.009:j===1?.007:0)))
  path(topLine,.023,P)
  path(cr.map(r=>[d*w*.858,cbase+.025,r[0][2]]),.016,chrome)
  for(let ii of [3,5,7]){
   if(ii===7&&['sport','wedge'].includes(s.trim))continue
   const z=cr[ii][0][2],bot=[d*w*.858,cbase+.03,z],top=[topLine[ii][0],topLine[ii][1]-.02,z]
   // Slanted pillars and opaque black window dividers.
   line3(bot,top,.033,black)
  }
  // Doors with realistic shut lines and flush handles on body side.
  let seams=['sport','classic','wedge','square'].includes(s.trim)?[-.36,.36]:[-.45,.06,.52]
  for(const f of seams){
   let z=f*L,py=belt-.11
   path([[d*w*.965,py,z],[d*w*.995,belt-.28,z+.018],[d*w*.952,.38,z+.055]],.008,black)
  }
  for(const f of seams.slice(0,-1)){
   let z=(f+.16)*L
   line3([d*w*.991,belt-.13,z-.11],[d*w*.991,belt-.13,z+.10],.022,chrome)
  }
  // Shoulder crease, black sill and side scoop behind the front jet.
  path([[-.80,.973],[-.4,.985],[.38,.994],[.82,.97]].map(([q,x])=>[d*w*x,belt-.17,q*L]),.014,P)
  path([[-.78,.94],[-.45,.97],[.42,.97],[.79,.94]].map(([q,x])=>[d*w*x,.35,q*L]),.044,['offroad','cross','luxsuv'].includes(s.trim)?rubber:carbon)
  if(['sport','hatchsport','wedge'].includes(s.trim)){
   const z=-.18*L;face([[d*w*.975,.40,z-.27],[d*w*.998,.65,z+.01],[d*w*.995,.62,z+.33],[d*w*.97,.40,z+.30]],black,[d,0,0])
   line3([d*w*.999,.54,z+.06],[d*w*.999,.54,z+.29],.012,metal)
  }
  // Mirrors on short arms with reflective faces.
  let mz=fa*L+.20, mx=d*w*1.02
  line3([d*w*.87,cbase+.12,mz],[d*w*1.12,cbase+.15,mz],.035,black)
  cube(d*w*1.12,cbase+.16,mz,.13,.058,.105,P)
  cube(d*w*1.12,cbase+.16,mz+.108,.105,.043,.008,glass)
 }
 // Fascias have a custom original pattern for every model, with contrasting
 // intake geometry, varied segmented lights and three-dimensional bumpers.
 function panel(side,coords,mat,offset=.016){
  face(coords.map(([x,y])=>[x*w,y,side*(L+offset)]),mat,[0,0,side])
 }
 function bar(side,a,b,y,r,mat,offset=.04){line3([a*w,y,side*(L+offset)],[b*w,y,side*(L+offset)],r,mat)}
 function capsule(side,x,y,rx,ry,mat,offset=.04){
  panel(side,Array.from({length:16},(_,i)=>[x+rx*Math.cos(i*Math.PI/8),y+ry*Math.sin(i*Math.PI/8)]),mat,offset)
 }
 const side=-1,fy=hood-.15,frontWide=s.nose*.91
 const grille=s.style==='diamond'?.54:s.style==='v'?.56:s.style==='swept'?.67:s.style==='oval'?.47:s.style==='square'?.60:s.style==='split'?.58:.49
 const lo=.405,hi=Math.max(lo+.085,hood-.10)
 panel(-1,[[-frontWide*.79,.39],[-frontWide*.64,.62],[frontWide*.64,.62],[frontWide*.79,.39]],black,.030)
 if(s.style==='oval'){
  capsule(-1,0,.45,.55,.11,black,.041)
  for(let d of [-1,1])capsule(-1,d*.57,.43,.22,.087,carbon,.047)
 }else{
  let top=hi,bot=Math.max(.38,hi-(hood>.78?.32:.18))
  panel(-1,[[-grille*.79,top],[grille*.79,top],[grille,bot],[-grille,bot]],black,.048)
  if(['square','rect','retro','wedge'].includes(s.style)){
   for(let i=0;i<4;i++)bar(-1,-grille*.90,grille*.90,lerp(bot+.02,top-.02,i/3),.008,metal,.055)
  }else if(s.style==='diamond'||s.style==='v'){
   for(let q=-4;q<=4;q++)for(let h=0;h<3;h++){
    const x=q*grille*.18,y=lerp(bot+.028,top-.025,h/2)
    panel(-1,[[x-.019,y],[x,y+.013],[x+.019,y],[x,y-.013]],chrome,.060)
   }
   if(s.style==='v')path([[-grille,top],[0,bot],[grille,top]].map(([x,y])=>[x*w,y,-L-.065]),.018,chrome)
  }else{
   for(let i=0;i<8;i++)bar(-1,-grille*.88,grille*.88,lerp(bot+.018,top-.018,i/7),.006,metal,.056)
  }
 }
 for(let d of [-1,1]){
  const x0=frontWide*.72,xx=(x)=>d*x
  const form={
   split:[[.50,fy+.07],[.91,fy+.09],[.86,fy+.01],[.58,fy-.02]],
   diamond:[[.43,fy+.07],[.90,fy+.10],[.84,fy-.03],[.49,fy-.045]],
   square:[[.48,fy+.065],[.90,fy+.065],[.90,fy-.09],[.48,fy-.09]],
   blade:[[.43,fy+.04],[.91,fy+.085],[.86,fy-.015],[.49,fy-.045]],
   tear:[[.50,fy+.085],[.90,fy+.14],[.85,fy-.05],[.53,fy-.06]],
   rect:[[.44,fy+.06],[.88,fy+.06],[.88,fy-.055],[.44,fy-.055]],
   swept:[[.47,fy+.014],[.92,fy+.13],[.87,fy-.04],[.55,fy-.055]],
   bar:[[.42,fy+.06],[.94,fy+.06],[.90,fy-.005],[.42,fy-.005]],
   hook:[[.44,fy+.075],[.92,fy+.08],[.86,fy-.11],[.74,fy-.05],[.48,fy+.01]],
   retro:[[.45,fy+.06],[.91,fy+.05],[.90,fy-.06],[.45,fy-.06]],
   v:[[.43,fy+.015],[.91,fy+.10],[.88,fy-.035],[.53,fy-.05]],
   wedge:[[.43,fy+.035],[.91,fy+.05],[.87,fy-.04],[.43,fy-.025]]
  }[s.style]
  if(s.style==='oval'){
   capsule(-1,d*.66,fy+.08,.17,.095,lamp,.056)
   capsule(-1,d*.66,fy+.08,.12,.055,white,.066)
   capsule(-1,d*.66,fy+.08,.068,.039,cyan,.074)
  }else if(form){
   const p=form.map(([x,y])=>[xx(x*frontWide),Math.max(.425,y)])
   panel(-1,p,lamp,.065)
   let a=p[0],b=p[1]
   path([[a[0]*w,lerp(a[1],fy,.2),-L-.073],[b[0]*w,lerp(b[1],fy,.25),-L-.073]],.016,white)
   if(['square','rect','retro'].includes(s.style)){
    capsule(-1,d*.61*frontWide,fy-.01,.075,.033,white,.077)
    capsule(-1,d*.78*frontWide,fy-.01,.053,.028,amber,.077)
   }else if(s.style==='split'){
    capsule(-1,d*.81*frontWide,.49,.067,.050,white,.078)
    capsule(-1,d*.80*frontWide,.49,.033,.032,cyan,.085)
   }else{
    bar(-1,d*.59*frontWide,d*.78*frontWide,Math.max(.43,fy-.022),.012,cyan,.078)
   }
  }
  capsule(-1,d*.74*frontWide,.41,.074,.031,amber,.069)
  // Sculpted hood creases follow the tapered front.
  let a=d*w*(s.trim==='sport'?.47:.58)
  const fz=-L*.94
  path([[a,hood+.035,fz],[a*.82,lerp(hood,belt,.55)+.047,-L*.76],[a*.69,belt+.041,-L*.58]],.013,P)
 }
 // Rear individual lamp signatures and license recess; decorative original badge.
 let y=deck-.16,tw=s.tail*.91
 panel(1,[[-tw*.90,.38],[-tw*.74,.54],[tw*.74,.54],[tw*.90,.38]],carbon,.034)
 panel(1,[[-.26,.495],[.26,.495],[.28,.61],[-.28,.61]],black,.047)
 panel(1,[[-.20,.51],[.20,.51],[.20,.58],[-.20,.58]],plate,.054)
 for(let d of [-1,1]){
  const u=d*.64*tw
  if(['hatch','hatchsport','urban'].includes(s.trim)){
   panel(1,[[d*.60*tw,y+.17],[d*.88*tw,y+.20],[d*.91*tw,y-.075],[d*.64*tw,y-.055]],rear,.052)
   path([[d*.66*tw*w,y+.13,L+.065],[d*.83*tw*w,y+.15,L+.065],[d*.84*tw*w,y-.035,L+.065]],.021,red)
  }else if(['classic','square','offroad','wedge'].includes(s.trim)){
   panel(1,[[d*.38*tw,y+.065],[d*.91*tw,y+.065],[d*.91*tw,y-.09],[d*.38*tw,y-.09]],rear,.060)
   for(let i=0;i<3;i++)bar(1,d*(.43+i*.145)*tw,d*(.54+i*.145)*tw,y+.02,.022,i===1?amber:red,.073)
   bar(1,d*.43*tw,d*.81*tw,y-.05,.012,white,.073)
  }else{
   panel(1,[[d*.37*tw,y+.04],[d*.94*tw,y+.09],[d*.87*tw,y-.065],[d*.49*tw,y-.09]],rear,.054)
   bar(1,d*.46*tw,d*.87*tw,y+.018,.021,red,.073)
   if(s.trim==='coupe'||s.trim==='cross')line3([d*.85*tw*w,y+.04,L+.071],[d*.77*tw*w,y-.06,L+.071],.018,red)
  }
  bar(1,d*.48*tw,d*.82*tw,.42,.016,red,.067)
 }
 if(['luxsuv','sport','luxsedan','coupe'].includes(s.trim))bar(1,-tw*.56,tw*.56,y+.028,.014,red,.078)
 if(s.trim==='sport'||s.trim==='wedge'||s.trim==='hatchsport'){
  const wingY=deck+.19
  for(let d of [-1,1])cube(d*w*.48,wingY-.085,L*.82,.028,.09,.06,carbon)
  cube(0,wingY,L*.82,w*.82,.035,.14,carbon)
  cube(0,wingY+.028,L*.82,w*.80,.011,.125,P)
 }
 if(['offroad','luxsuv','cross'].includes(s.trim)){
  for(let d of [-1,1]){
   let z1=roofF*L+.17,z2=roofR*L-.05
   line3([d*w*.63,roof+.095,z1],[d*w*.63,roof+.095,z2],.028,metal)
   for(let z of [z1,z2])cube(d*w*.63,roof+.055,z,.055,.039,.09,black)
  }
 }
 if(s.trim==='offroad'){
  for(let d of [-1,1]){cube(d*w*.65,.47,L+.065,.18,.075,.05,metal);cube(d*w*.63,.50,-L-.06,.14,.045,.04,metal)}
 }
 // Recessed bonnet vents, cooling slats and individually bolted lower sills.
 for(const d of [-1,1]){
  const x=d*w*(s.trim==='sport'?.44:.52)
  const z0=-L*.87,z1=-L*.66,y0=lerp(hood,belt,.13)+.035,y1=lerp(hood,belt,.46)+.035
  face([[x-d*w*.105,y0,z0],[x+d*w*.105,y0,z0],[x+d*w*.075,y1,z1],[x-d*w*.075,y1,z1]],carbon,[0,1,0])
  for(let j=1;j<5;j++){
   const u=j/5,xx=w*lerp(.092,.065,u),y=lerp(y0,y1,u)+.008,z=lerp(z0,z1,u)
   line3([x-xx,y,z],[x+xx,y,z],.009,metal)
  }
  for(let j=0;j<5;j++){
   const z=lerp(-L*.47,L*.48,j/4)
   line3([d*w*.966,.36,z],[d*w*.981,.36,z],.023,chrome,6)
  }
  // Diffuser strakes beneath the rear bumper.
  for(let j=0;j<3;j++){
   const x=d*w*(.16+j*.18)
   face([[x,.27,L*.79],[x,.24,L*1.025],[x,.44,L*1.025],[x,.43,L*.80]],carbon,[d,0,0])
   line3([x,.26,L*.88],[x,.25,L*1.02],.012,metal)
  }
 }
 if(!['sport','wedge'].includes(s.trim)){
  cube(0,roof+.035,roofR*L,.065,.035,.095,black)
  line3([0,roof+.05,roofR*L],[0,roof+.21,roofR*L+.10],.015,carbon)
 }
 // Four hover propulsion nacelles are articulated and visibly different by
 // chassis: varied radii, unit lengths, shielding and intake segments.
 const [r,jetL]=s.jet
 for(let d of [-1,1])for(let pos of [-.64,.68]){
  const x=d*(w*.995+r*.49),z=pos*L,cy=.39+(s.trim==='offroad'?.04:0)
  cube(d*w*.83,cy,z,.24,.13,.27,carbon)
  const Z=[[-jetL,.55],[-jetL*.76,.85],[-jetL*.51,1.02],[jetL*.38,1.02],[jetL*.77,.88],[jetL,.73]]
  const seg=18
  const ring=(zz,rr,i)=>[x+rr*r*Math.cos(i*2*Math.PI/seg),cy+rr*r*Math.sin(i*2*Math.PI/seg),z+zz]
  for(let j=1;j<Z.length;j++)for(let i=0;i<seg;i++){
   const theta=(i+.5)*2*Math.PI/seg,n=[Math.cos(theta),Math.sin(theta),0],k=(i+1)%seg
   const mat=j===2||j===4?'metal':i>1&&i<7&&s.trim!=='offroad'?P:'carbon'
   quad(ring(...Z[j-1],i),ring(...Z[j],i),ring(...Z[j],k),ring(...Z[j-1],k),mat,n)
  }
  function disc(zz,rr,mat,sign){face(Array.from({length:seg},(_,i)=>ring(zz,rr,i)),mat,[0,0,sign])}
  for(let dir of [-1,1]){
   disc(dir*(jetL+.008),.74,metal,dir);disc(dir*(jetL+.015),.60,black,dir);disc(dir*(jetL+.021),.45,dir===-1?glass:cyan,dir)
   if(dir===-1){disc(dir*(jetL+.028),.15,chrome,dir);for(let i=0;i<9;i++){
    let theta=i*2*Math.PI/9
    line3([x+.14*r*Math.cos(theta),cy+.14*r*Math.sin(theta),z-jetL-.032],[x+.57*r*Math.cos(theta+.38),cy+.57*r*Math.sin(theta+.38),z-jetL-.032],.013,metal)
   }}else disc(dir*(jetL+.03),.25,white,dir)
  }
  // Lit aerodynamic fin, vibration brackets and striped exhaust shroud.
  line3([x+d*r*.89,cy+.03,z-jetL*.44],[x+d*r*.89,cy+.03,z+jetL*.48],.027,cyan)
  for(let zz of [-jetL*.31,jetL*.31])line3([x-d*r*.40,cy+r*.78,z+zz],[x+d*r*.40,cy+r*.78,z+zz],.025,chrome)
  if(s.trim==='offroad')cube(x,cy+r*.86,z,.23,.06,jetL*.65,carbon)
 }
 return mesh
}
// Offline physically inspired rendering with depth testing and soft studio light.
// Original meshes are fully rasterized before the game is distributed.
const WIDTH=720,HEIGHT=450,SCALE=103,OX=360,OY=310
const crcTable=Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=i&1?0xedb88320^(i>>>1):i>>>1;return i>>>0})
function png(w,h,pixels){
 const chunk=(name,data)=>{let key=Buffer.from(name),test=Buffer.concat([key,data]),crc=0xffffffff;for(let b of test)crc=crcTable[(crc^b)&255]^(crc>>>8);let head=Buffer.alloc(8),tail=Buffer.alloc(4);head.writeUInt32BE(data.length);key.copy(head,4);tail.writeUInt32BE((crc^0xffffffff)>>>0);return Buffer.concat([head,data,tail])}
 const header=Buffer.alloc(13);header.writeUInt32BE(w,0);header.writeUInt32BE(h,4);header[8]=8;header[9]=6
 const rows=Buffer.alloc(h*(w*4+1))
 for(let y=0;y<h;y++){let off=y*(w*4+1);rows[off]=1;for(let x=0;x<w*4;x++){let idx=y*w*4+x;rows[off+1+x]=(pixels[idx]-(x<4?0:pixels[idx-4]))&255}}
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(rows,{level:9})),chunk('IEND',Buffer.alloc(0))])
}
function render(mesh,yaw,elev,baseRGB){
 const SS=2,w=WIDTH*SS,h=HEIGHT*SS,sz=w*h
 const depth=new Float32Array(sz).fill(-1e7),col=new Uint8Array(sz*4),paint=new Uint8Array(sz*4)
 const ca=Math.cos(yaw),sa=Math.sin(yaw),ce=Math.cos(elev),se=Math.sin(elev)
 const camera=unit([sa*ce,se,ca*ce]),key=unit([-3,6,-4]),rim=unit([3,4,6])
 function proj([x,y,z]){
  const xx=x*ca-z*sa,zz=z*ca+x*sa,dy=y*ce-zz*se,dz=zz*ce+y*se
  let k=12/(12-dz)
  return [(OX+xx*k*SCALE)*SS,(OY-dy*k*SCALE)*SS,dz]
 }
 function shade(t){
  const mat=materials[t.m],n=t.n,view=Math.max(0,dot(n,camera))
  const diffuse=.40+.50*Math.max(0,dot(n,key))+.17*Math.max(0,dot(n,rim))+.07*Math.max(0,n[1])
  const fresnel=(1-view)**2
  let spec=Math.pow(Math.max(0,dot(n,unit(sub(camera.map((v,i)=>v+key[i]),[0,0,0])))),mat.rough<.2?40:18)*.55
  // Studio strip reflection creates bodywork highlights and strong window contrast.
  if(t.m==='paint')spec+=.22*Math.max(0,n[1])+.20*fresnel+.06*Math.max(0,Math.sin(7*n[0]+3*n[1]))
  if(t.m==='glass')spec+=.27*Math.max(0,n[1])+.18*fresnel
  const d=t.m==='paint'?clamp(diffuse,.3,1):diffuse
  const sp=clamp(spec,0,.70)
  const base=t.m==='paint'?baseRGB:mat.rgb
  const out=base.map((v,i)=>Math.round(clamp(mat.glow?v*(1+mat.glow*.12)+mat.glow*18:v*d+(255-v*d)*sp*(t.m==='glass'?(.8+i*.10):.85),0,255)))
  return {out,d,sp:sp*.85,paint:t.m==='paint'}
 }
 for(let t of mesh){
  let p=t.v.map(proj),a=p[0],b=p[1],c=p[2]
  let area=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
  if(Math.abs(area)<.000001)continue
  let xmin=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),xmax=Math.min(w-1,Math.ceil(Math.max(a[0],b[0],c[0]))),ymin=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),ymax=Math.min(h-1,Math.ceil(Math.max(a[1],b[1],c[1])))
  const sh=shade(t)
  for(let y=ymin;y<=ymax;y++)for(let x=xmin;x<=xmax;x++){
   const u=((b[0]-x-.5)*(c[1]-y-.5)-(b[1]-y-.5)*(c[0]-x-.5))/area
   const v=((c[0]-x-.5)*(a[1]-y-.5)-(c[1]-y-.5)*(a[0]-x-.5))/area
   const q=1-u-v
   if(u<-.00001||v<-.00001||q<-.00001)continue
   let k=y*w+x,z=u*a[2]+v*b[2]+q*c[2]
   if(z<=depth[k])continue
   depth[k]=z;k*=4
   col[k]=sh.out[0];col[k+1]=sh.out[1];col[k+2]=sh.out[2];col[k+3]=255
   paint[k]=sh.paint?Math.round(sh.d*255):0;paint[k+1]=sh.paint?Math.round(sh.sp*255):0;paint[k+3]=sh.paint?255:0
  }
 }
 const result=new Uint8Array(WIDTH*HEIGHT*4),mask=new Uint8Array(WIDTH*HEIGHT*4)
 for(let y=0;y<HEIGHT;y++)for(let x=0;x<WIDTH;x++){
  let sum=[0,0,0,0],pSum=[0,0,0,0],k=(y*WIDTH+x)*4
  for(let dy=0;dy<SS;dy++)for(let dx=0;dx<SS;dx++){let j=((y*SS+dy)*w+x*SS+dx)*4;for(let z=0;z<4;z++){sum[z]+=col[j+z];pSum[z]+=paint[j+z]}}
  if(sum[3]){for(let z=0;z<3;z++)result[k+z]=Math.round(sum[z]*255/sum[3]);result[k+3]=Math.round(sum[3]/4)}
  if(pSum[3]){mask[k]=Math.round(pSum[0]*255/pSum[3]);mask[k+1]=Math.round(pSum[1]*255/pSum[3]);mask[k+3]=Math.round(pSum[3]*255/sum[3])}
 }
 // One PNG with rendered pixels on top and paint material mask below.
 const bytes=new Uint8Array(result.length*2);bytes.set(result);bytes.set(mask,result.length)
 return {result,bytes:png(WIDTH,HEIGHT*2,bytes)}
}
const imgs=[],thumbs=[]
const views=[[2.24,.30],[.88,.29],[.0,.33]]
for(let m=0;m<specs.length;m++){
 const mesh=makeCar(specs[m],m),base=rgb(frontColors[m].slice(1)),entries=[]
 for(let k=0;k<views.length;k++){
  let r=render(mesh,...views[k],base)
  entries.push(r.bytes.toString('base64'));if(k===0)thumbs.push(r.result)
 }
 imgs.push(entries)
 console.log(specs[m].n,mesh.length+' triangles')
}
writeFileSync(join(out,'cars-data.js'),'// Generated original car sprites with precomputed depth and paint masks.\nconst carSpriteData='+JSON.stringify({w:WIDTH,h:HEIGHT,scale:SCALE,ox:OX,oy:OY,colors:frontColors,images:imgs})+';\n')
const tw=360,th=233,cols=4,rows=Math.ceil(thumbs.length/cols),sheet=new Uint8Array(tw*th*cols*rows*4)
for(let i=0;i<sheet.length;i+=4){sheet[i]=18;sheet[i+1]=25;sheet[i+2]=39;sheet[i+3]=255}
for(let k=0;k<thumbs.length;k++)for(let y=0;y<HEIGHT/2;y++)for(let x=0;x<WIDTH/2;x++){
 const src=(y*2*WIDTH+x*2)*4,dst=((Math.floor(k/cols)*th+y)*(tw*cols)+(k%cols)*tw+x)*4,a=thumbs[k][src+3]/255
 for(let c=0;c<3;c++)sheet[dst+c]=Math.round(lerp(sheet[dst+c],thumbs[k][src+c],a))
}
writeFileSync(join(root,'car-preview.png'),png(tw*cols,th*rows,sheet))
console.log('Assets generated',imgs.length*3)

