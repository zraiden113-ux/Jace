const cv=document.querySelector('canvas'),{cos,sin,PI,abs}=Math
let g=cv.getContext('2d')
const lengths=[3264,3648,4032],themes=['#56faff','#ff439c','#ffb850']
const models=['KARD','TIGR','DUST','CITR','PULSE','VORTEX','GLIDE','FLEX','H-RX','H20','SCORT','SENTR','KADET']
// Original hover chassis. Profile: length, height, windshield foot and top,
// cabin end, rear deck, width, nose height, belt height, roof width, rear shape.
const profiles=[
 [2.16,1.57,-.40,1.27,1.87,1, .73,.91,.81,'cross'],
 [2.42,1.75,-.56,1.49,2.16,1.08,.81,1.01,.83,'suv'],
 [2.26,1.80,-.66,1.54,2.08,1.10,.86,1.02,.88,'rugged'],
 [2.39,1.38,-.51,.83,1.49,.96,.53,.78,.75,'sedan'],
 [1.94,1.49,-.58,.99,1.65,.94,.47,.76,.72,'hatch'],
 [2.32,1.12,-.34,.47,1.87,1.11,.46,.66,.76,'sport'],
 [1.98,1.42,-.62,1.05,1.77,.94,.68,.82,.82,'square'],
 [2.12,1.42,-.48,1.03,1.79,.95,.51,.79,.74,'sweep'],
 [2.24,1.59,-.57,.97,1.92,1.05,.65,.91,.78,'coupe'],
 [2.08,1.48,-.53,1.04,1.78,.94,.57,.82,.77,'urban'],
 [2.15,1.38,-.50,1.12,1.87,.96,.62,.79,.81,'retro'],
 [2.53,1.36,-.60,.86,1.54,1.03,.58,.80,.75,'lux'],
 [2.15,1.34,-.53,.90,1.90,.99,.53,.72,.78,'wedge']
]
const circuits=['Órbita Zero','Neon 88','Baía Solar']
let W,H,F,resizeRevision=0,renderQuality=1
function resize(){
 resizeRevision++
 if(!innerWidth||!innerHeight){W=H=0;return}
 W=cv.width=Math.max(1,Math.round(Math.min(1600,innerWidth*Math.min(devicePixelRatio,1.35))*renderQuality))
 H=cv.height=Math.max(1,Math.round(W*innerHeight/innerWidth));F=Math.min(W*.81,H*1.42)
}
resize();addEventListener('resize',resize)
function poly(c,...pts){
 g.fillStyle=c;g.beginPath()
 pts.forEach(([x,y])=>g.lineTo(x,y));g.closePath();g.fill()
}
function rect(c,x,y,w,h){g.fillStyle=c;g.fillRect(x,y,w,h)}
function oval(c,x,y,w,h){
 g.beginPath();g.ellipse(x,y,w,h,0,0,2*PI);g.fillStyle=c;g.fill()
}
function grad(y,h,...colors){
 let a=g.createLinearGradient(0,y,0,y+h)
 colors.forEach((c,i)=>a.addColorStop(i/(colors.length-1),c));return a
}
function halo(c,x,y,r){
 let a=g.createRadialGradient(x,y,0,x,y,r)
 a.addColorStop(0,c);a.addColorStop(1,c.slice(0,7)+'00');oval(a,x,y,r,r)
}
function tint(c,v){return 'rgb('+[1,3,5].map(i=>Math.min(255,Math.round(parseInt(c.slice(i,i+2),16)*v))).join(',')+')'}
// Mesh with metallic body panels, tapered wheel-replacement pods and
// original lamp shapes. Every chassis has a separate silhouette.
function legacyCar(m,c,X,Y,S,yaw,roll,t,boost=false){
 const [L,h,a,b,e,w,nose,belt,roof,type]=profiles[m]||profiles[0]
 g.save();g.translate(X,Y);g.scale(S,S);g.rotate(roll)
 const ca=cos(yaw),sa=sin(yaw),faces=[]
 const body=tint(c,1),dark=tint(c,.50),lit=tint(c,1.28)
 function project([x,y,z]){
  const d=z*ca+x*sa,s=12/(12-d)
  return [(x*ca-z*sa)*s,(-y+d*.39)*s,d+y*.38]
 }
 function face(color,...v){
  const p=v.map(project)
  faces.push([p.reduce((s,q)=>s+q[2],0)/p.length,color,p])
 }
 function box(x,y,z,u,v,l,col,top=col){
  const p=(i,j,k)=>[x+i*u,y+j*v,z+k*l]
  for(const i of [-1,1]){
   face(col,p(i,-1,-1),p(i,1,-1),p(i,1,1),p(i,-1,1))
   face(col,p(-1,-1,i),p(1,-1,i),p(1,1,i),p(-1,1,i))
  }
  face(top,p(-1,1,-1),p(1,1,-1),p(1,1,1),p(-1,1,1))
 }
 function ring(z,rw,y0,y1){
  return [[-rw*.89,y0,z],[-rw,y0+.16,z],[-rw,y1-.13,z],[-rw*.86,y1,z],[rw*.86,y1,z],[rw,y1-.13,z],[rw,y0+.16,z],[rw*.89,y0,z]]
 }
 function hull(rings,cols){
  for(let i=1;i<rings.length;i++)for(let j=0;j<8;j++){
   let k=(j+1)%8;face(cols[j],rings[i-1][j],rings[i][j],rings[i][k],rings[i-1][k])
  }
  face(cols[2],...rings[0]);face(cols[4],...rings.at(-1))
 }
 const base=[ring(-L,w*.81,.30,nose),ring(-L+.28,w,.24,belt-.015),ring(L-.28,w,.24,belt),ring(L,w*.91,.31,belt-.06)]
 hull(base,[dark,tint(c,.70),lit,lit,lit,tint(c,.82),dark,'#112031'])
 // Cabin with sloped front, roof and independently shaped tail.
 const f=a-.63,rr=type==='sport'?b+.53:e
 const lower=z=>[z, w*.86,belt+.018]
 const C=[lower(f),[a,w*roof,h],[b,w*roof*.97,h-.015],lower(rr)]
 function cp(i,d){const [z,u,y]=C[i];return [d*u,y,z]}
 face('#172f49',cp(0,-1),cp(0,1),cp(1,1),cp(1,-1))
 face(lit,cp(1,-1),cp(1,1),cp(2,1),cp(2,-1))
 face('#203b57',cp(2,-1),cp(2,1),cp(3,1),cp(3,-1))
 for(const d of [-1,1]){
  const bt=z=>[d*w*.865,belt+.026,z]
  face('#101d30',cp(0,d),cp(1,d),cp(2,d),cp(3,d),bt(b))
  // Window reflection, pillars, roof rail and trim.
  const mid=(a+b)*.49
  face('#426783',cp(1,d),cp(2,d),[d*w*.865,belt+.12,b],[d*w*.865,belt+.12,a])
  face('#7da0af66',[d*w*.841,belt+.19,a-.15],cp(1,d),[d*w*roof,h-.06,a+.14],[d*w*.85,belt+.15,a+.32])
  box(d*w*.864,(belt+h)*.5,mid,.028,(h-belt)*.51,.055,'#101a29')
  box(d*w*.869,belt+.032,(f+rr)/2,.025,.018,(rr-f)/2,'#a2b5c1')
  box(d*w*.98,belt*.61,mid,.024,.042,(L-.5),'#151c29')
  for(const zz of [a+.28,b-.18])box(d*w*1.001,belt-.23,zz,.021,.028,.14,'#d2e0e1')
  box(d*w*1.035,belt+.13,f+.16,.13,.065,.12,dark,lit)
  if(['cross','suv','rugged'].includes(type)){
   box(d*w*.66,h+.035,(a+b)/2,.042,.036,(b-a)*.42,'#222d37','#a1b9c4')
   box(d*w*1.001,.42,0,.02,.10,L*.75,'#252d37')
  }
 }
 // Distinct fascia treatments, no manufacturers' badges.
 const retro=['retro','square','wedge','rugged'].includes(type)
 const sport=type==='sport',tall=['cross','suv','rugged','coupe'].includes(type)
 const rearH=belt-.10,frontH=nose-.13
 box(0,.40,-L-.025,w*.75,.125,.025,'#0b141e')
 box(0,frontH-.125,-L-.04,w*(tall?.60:.47),tall?.15:.08,.028,'#172333')
 for(let j=0;j<(retro?4:7);j++){
  box((j-((retro?4:7)-1)/2)*w*.13,frontH-.12,-L-.072,.012,tall?.105:.058,.008,'#546877')
 }
 box(0,rearH-.12,L+.024,w*.68,.12,.035,'#14202d')
 box(0,.38,L+.058,w*.72,.07,.03,'#111923')
 box(0,.51,L+.066,.30,.09,.015,'#162538')
 box(0,.55,L+.086,.25,.025,.01,'#d4e2ed')
 for(const d of [-1,1]){
  let x=d*w*.63
  box(x,frontH,-L-.052,w*.24,retro?.084:.053,.028,'#172e43')
  box(x,frontH+.018,-L-.087,w*.22,retro?.052:.025,.01,'#e8ffff')
  if(!retro)box(d*w*.79,frontH-.09,-L-.075,.037,.075,.012,'#85dfff')
  box(x,rearH,L+.052,w*.23,retro?.09:.063,.024,'#4b101e')
  box(x,rearH+.018,L+.083,w*.21,.028,.009,'#ff4359')
  if(['cross','coupe','lux','sport'].includes(type))box(d*w*.77,rearH-.055,L+.065,.046,.079,.012,'#ff3346')
  if(type==='hatch'||type==='sweep')box(d*w*.74,rearH+.075,L-.015,.05,.16,.045,'#ff4050')
  if(type==='rugged')box(x,.36,L+.09,.15,.046,.02,'#c8d7dd')
 }
 if(['sport','suv','lux'].includes(type))box(0,rearH+.02,L+.088,w*.53,.018,.009,'#ff394d')
 if(sport||type==='wedge')box(0,belt+.17,L-.25,w*.97,.035,.16,'#273848')
 // Four faceted turbine housings: full pods, articulated brackets, no tires.
 for(const d of [-1,1])for(const z of [-L*.64,L*.68]){
  const x=d*w*1.12,r=.30
  box(d*w*.80,.35,z,.38,.12,.38,'#242d3b','#586b80')
  function jetRing(dz,radius){return Array.from({length:10},(_,i)=>[x+radius*cos(i*PI/5),.35+radius*sin(i*PI/5),z+dz])}
  const rings=[jetRing(-.57,r*.62),jetRing(-.37,r),jetRing(.40,r),jetRing(.57,r*.83)]
  for(let j=1;j<rings.length;j++)for(let i=0;i<10;i++){
   const k=(i+1)%10
   face(['#34475d','#57768c','#9db0bd','#456277','#293649','#222837','#19202e','#263349','#456074','#415873'][i],rings[j-1][i],rings[j][i],rings[j][k],rings[j-1][k])
  }
  face('#121e30',...rings[0]);face('#5d7486',...rings[3])
  face('#111e32',...jetRing(.585,r*.67));face(boost?'#ffca70':'#62eaff',...jetRing(.59,r*.40))
  box(x,.67,z,.19,.045,.30,body,lit)
  box(x+d*.27,.33,z,.022,.035,.28,'#6cf1ff')
 }
 faces.sort((a,b)=>a[0]-b[0]).forEach(([,color,v])=>poly(color,...v))
 if(ca>-.15)for(const d of [-1,1])for(const z of [L*.68]){
  const [x,y]=project([d*w*1.12,.35,z+.60]),r=(boost?1.75:.76)+.13*sin(t*43+d)
  halo(boost?'#ff802c':'#28ddff',x,y,.54)
  poly(boost?'#ffab54a6':'#4afaffab',[x-.18,y],[x+.18,y],[x-sa*r,y+r*.54])
  poly('#e7ffffa0',[x-.095,y],[x+.095,y],[x-sa*r*.65,y+r*.35])
 }
 g.restore()
}
function rand(i){let v=sin(i*176.16)*724.52;return v-Math.floor(v)}
function paintSky(k,rot,t){
 rect(grad(0,H*.65,...[['#03061b','#232674','#7c62cb'],['#10092e','#59205f','#ff5a98'],['#1689d4','#8fe8f7','#ffe4af']][k]),0,0,W,H)
 let x=W*(.72+.18*sin(rot)),y=.226*H
 if(k!==2)for(let i=0;i<310;i++)rect('#ffffff9a',((rand(i)+rot*.023+5)%1)*W,H*.5*rand(i+54),i%5?1:2,2)
 halo(k===0?'#589fff':'#ffca78',x,y,H*.36)
 oval(k===0?grad(y-H*.14,H*.28,'#aaffff','#4588dc','#292760','#181637'):'#fff3bc',x,y,H*.135,H*.135)
 if(k===0){
  g.save();g.translate(x,y);g.rotate(-.39)
  for(let i=0;i<6;i++){g.strokeStyle=i===0?'#85ffff':'#71eaff6f';g.lineWidth=i===1?H*.012:2;g.beginPath();g.ellipse(0,H*.46,W*.76,H*(.52+i*.008),0,0,PI*2);g.stroke()}
  g.restore()
 }
 if(k===2){
  rect(grad(H*.39,H*.61,'#20b9dd','#0078a4'),0,H*.39,W,H*.61)
  for(let i=0;i<150;i++)rect('#e7ffff70',W*rand(i+12),H*(.4+rand(i)*.6),rand(i+1)*W*.09,2)
  for(let i=0;i<14;i++){let u=W*((i/14+rot*.03+5)%1);poly('#488899',[u-W*.12,H*.42],[u,H*(.25+.14*rand(i))],[u+W*.11,H*.42])}
 }
 if(k===1)for(let i=0;i<52;i++){
  let u=((rand(i)+rot*.04+5)%1)*W,v=H*(.05+rand(i+8)*.39),w=W*(.016+.052*rand(i+5))
  rect(i<25?'#402154':'#1a1438',u,v,w,H)
  rect(i%2?'#ff398f':'#23f3ff',u,v,3,H*.45)
  for(let j=1;j<22;j++)if(rand(j*i)>.28)rect(i%2?'#9963fb':'#ff819b',u+6,v+j*H*.018,w*.62,2)
 }
}
// The skyline changes slowly. Cache it separately from the moving road.
let skyCanvas,skyContext,skyKey=''
function sky(k,rot,t){
 const key=[k,W,H,Math.floor(t*8),Math.floor(rot*12)].join('/')
 if(!skyCanvas&&document.createElement){
  const c=document.createElement('canvas')
  if(c.getContext){skyCanvas=c;skyContext=c.getContext('2d')}
 }
 if(!skyContext){paintSky(k,rot,t);return}
 if(key!==skyKey){
  if(skyCanvas.width!==cv.width||skyCanvas.height!==cv.height){skyCanvas.width=cv.width;skyCanvas.height=cv.height}
  const main=g;g=skyContext
  try{paintSky(k,rot,t)}finally{g=main}
  skyKey=key
 }
 g.drawImage(skyCanvas,0,0,W,H)
}

function car(...args){if(typeof renderCarSprite!=='undefined'&&renderCarSprite(...args))return;legacyCar(...args)}
