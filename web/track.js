function curve(d,k){
 let t=d/lengths[k]*PI*2
 return .7*sin(t*(3+k)+k)+.45*sin(t*(7+k)+.3)
}
function high(d,k){
 let t=d/lengths[k]*PI*2
 return (k===2?18:11)*sin(t*(k+2))+4*sin(t*6)
}
// Build the entire three-lap road once. Projection only reads these samples.
const roadStart=-384,roadStep=4,roadData=lengths.map((length,k)=>{
 const samples=[];let x=0,dx=0
 for(let d=roadStart;d<=length*3+640;d+=roadStep){
  const bend=curve(d,k)
  samples.push({x,dx,h:high(d,k),bend,scenery:rand(d),left:rand(d-1),right:rand(d+1)})
  dx+=bend*.079;x+=dx
 }
 return samples
})
function roadSample(k,d){return roadData[k][Math.max(0,Math.min(roadData[k].length-1,Math.round((d-roadStart)/roadStep)))]}
// Integrate the same bend harmonics used by the road into a closed map.
const mapSamples=lengths.map((_,k)=>{
 const n=240,points=[[0,0]];let x=0,y=0
 for(let i=0;i<n;i++){
  const a=(i+.5)/n*PI*2
  const heading=a-.7/(3+k)*cos(a*(3+k)+k)-.45/(7+k)*cos(a*(7+k)+.3)
  x+=cos(heading);y+=sin(heading);points.push([x,y])
 }
 const closed=points.slice(0,n).map(([u,v],i)=>[u-x*i/n,v-y*i/n])
 const xs=closed.map(p=>p[0]),ys=closed.map(p=>p[1])
 const l=Math.min(...xs),r=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys)
 return closed.map(([u,v])=>[20+180*(u-l)/(r-l),17+122*(v-top)/(bottom-top)])
})
const mapPaths=mapSamples.map(points=>points.map(([x,y],i)=>(i?'L':'M')+x.toFixed(1)+' '+y.toFixed(1)).join(' ')+' Z')
let mapTrack=-1
function updateMap(k,players){
 if(mapTrack!==k){
  document.getElementById('mapRoad').setAttribute('d',mapPaths[k])
  document.getElementById('mapLine').setAttribute('d',mapPaths[k]);mapTrack=k
 }
 const points=mapSamples[k]
 document.getElementById('mapRacers').innerHTML=players.map(p=>{
  const u=((p.d/lengths[k])%1+1)%1*points.length,i=Math.floor(u),f=u-i
  const a=points[i],b=points[(i+1)%points.length],x=a[0]+(b[0]-a[0])*f,y=a[1]+(b[1]-a[1])*f
  const color=/^#[0-9a-f]{6}$/i.test(p.color)?p.color:'#ffffff'
  return '<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="4.5" fill="'+color+'" stroke="#fff" stroke-width="1.5"/>'
 }).join('')
}
function render(k,me,players,t,world){
 const D=me.d-9,base=Math.floor(D/4)*4,accent=themes[k]
 sky(k,me.d/lengths[k]*PI*2+curve(D,k)*.38,t)
 const count=112,origin=roadSample(k,base),pts=[],slope=(high(D+7,k)-high(D,k))/7,height=high(D,k)
 for(let i=0;i<=count;i++){
  let d=base+i*4,z=Math.max(1,d-D),s=F/z,q=roadSample(k,d)
  const x=q.x-origin.x-i*origin.dx
  pts.push({x:W/2+(x-me.x*.87)*s,y:H*.375+(3.85+height-q.h+slope*z)*s,s,d})
 }
 // Bucket cars by road segment so each segment only visits its own cars.
 const cars=[]
 for(const p of players){
  const i=Math.floor((p.d-base)/4)
  if(i>=0&&i<count)(cars[i]??=[]).push(p)
 }
 for(const group of cars)if(group?.length>1)group.sort((a,b)=>b.d-a.d)
 const objects=[]
 if(world?.boxReady)for(let id=0;id<36;id++){
  if(world.boxReady[id]>world.clock)continue
  const p=racePhysics.boxPosition(k,id),i=Math.floor((p.d-base)/4)
  if(i>=0&&i<count)(objects[i]??=[]).push({...p,kind:'box'})
 }
 for(const p of world?.hazards||[]){
  const i=Math.floor((p.d-base)/4)
  if(i>=0&&i<count)(objects[i]??=[]).push(p)
 }
 for(let i=count-1;i>=0;i--){
  g.globalAlpha=i>84?(count-i)/(count-84):1
  let a=pts[i],b=pts[i+1],d=a.d,n=Math.floor(d/192),j=d-n*192
  let A=(u,h=0)=>[a.x+u*a.s,a.y-h*a.s],B=(u,h=0)=>[b.x+u*b.s,b.y-h*b.s]
  function stripe(c,u,v,h=0){poly(c,A(u,h),A(v,h),B(v,h),B(u,h))}
  if(i>2&&d%(i>42?96:48)===0)for(let sign of [-1,1]){
   const scenery=roadSample(k,d)
   let u=sign*(19+scenery.scenery*8),p=A(u),s=a.s
   if(k===1){
    let h=15+(sign<0?scenery.left:scenery.right)*76
    rect('#15132c',p[0]-4*s,p[1]-h*s,8*s,H*2)
    rect(accent,p[0]-4*s,p[1]-h*s,.24*s,h*s*2)
    for(let l=1;l<30;l++)rect(l%3?'#49448c':'#76f6fc',p[0]-3*s,p[1]+(2*l-h)*s,6*s,.22*s)
   }else if(k===2){
    let [x,y]=A(u,16)
    poly('#e5f3ff',[x,y],[x-s,p[1]+H],[x+s,p[1]+H])
    for(let l=0;l<3;l++){let f=l*PI*2/3+t+d;poly('#fffaf0',[x+s*.5,y],[x-s*.5,y],[x+s*9*cos(f),y+s*9*sin(f)])}
   }else{halo('#6987ff',...A(u,6),s*6);oval('#272e57',...A(u,6),s*2,s*2)}
  }
  stripe(k===2?(d%16?'#627997':'#7188a4'):(d%16?'#202645':'#292f53'),-13,13)
  stripe('#09142c55',-6.5,6.5)
  if(i<25){
   // Expansion joints and reflective shoulder studs.
   if(d%16===0)stripe('#a6b9cf35',-12,12,.015)
   for(const sign of [-1,1]){
    if(d%8===0)stripe('#e8f7ff',sign*11.5,sign*11.72,.05)
    if(d%12===0)stripe('#ffffff80',sign*6.5,sign*6.8,.025)
   }
  }
  for(let sign of [-1,1]){
   if(i>42){
    stripe(accent,sign*12.4,sign*12.7)
    continue
   }
   stripe('#ffffff53',sign*10.5,sign*10.59)
   if(d%24<12)stripe('#ffffff66',sign*3.25,sign*3.36)
   let u=sign*12.7
   poly(d%24?'#131a36':accent,A(u),B(u),B(u,1),A(u,1))
   stripe(accent,u-sign*.27,u,1)
   stripe(accent,u-sign*.45,u-sign*.29)
   if(d%32===0&&i>1){
    poly('#16263c',A(u),A(u+.34*sign),A(u+.34*sign,4),A(u,4))
    poly(accent,A(u,2),A(u+.2*sign,2),A(u+.2*sign,4),A(u,4))
    halo(accent+'76',...A(u,4),a.s*1.3)
   }
  }
  if(i>3&&i<40&&d%64===0){
   // Direction boards are anchored to fixed road samples.
   const side=(Math.floor(d/64)%2?1:-1),u=side*14.5,s=a.s
   const [x,y]=A(u,4.6),turn=roadSample(k,d+64).bend>=0?1:-1
   rect('#172338',x-s*.12,y,s*.24,s*4.6)
   rect('#101a30',x-s*1.65,y-s*.75,s*3.3,s*1.5)
   rect(accent,x-s*1.54,y-s*.64,s*3.08,s*.12)
   for(let q=-1;q<=1;q++){
    const cx=x+q*s*.80
    poly('#f3ffff',[cx-turn*s*.32,y-s*.35],[cx+turn*s*.12,y-s*.35],
     [cx+turn*s*.43,y],[cx+turn*s*.12,y+s*.35],[cx-turn*s*.32,y+s*.35],[cx,y])
   }
  }
  if(j>=164&&j<180&&d>0){
   let m=((n*7+2*k)%3-1)*7
   stripe('#0be3f5',m-2,m+2)
   poly('#eaffff',A(m-2),B(m),A(m+2),A(m))
  }
  if(d%lengths[k]===0&&i>1){
   for(let j=0;j<26;j++)stripe(j%2?'#fff':'#111',j-13,j-12)
   for(let u of [-13,12])poly('#121830',A(u),A(u+1),A(u+1,8),A(u,8))
   poly(accent,A(-13,8),A(13,8),A(13,6),A(-13,6))
   g.fillStyle='#101326';g.textAlign='center';g.font='italic 1000 '+1.65*a.s+'px Arial';g.fillText('J A C E',...A(0,6.38))
  }
  for(const p of objects[i]||[]){
   const u=(p.d-d)/4,s=F/(p.d-D)
   if(s<=0)continue
   const X=W/2+((a.x-W/2)/a.s*(1-u)+(b.x-W/2)/b.s*u+p.x)*s
   const Y=H*.375+((a.y-H*.375)/a.s*(1-u)+(b.y-H*.375)/b.s*u)*s
   if(p.kind==='box'){
    halo('#49eaff80',X,Y-s,s*1.6)
    const y=Y-s*.9,z=s*.62,spin=sin(t*2+p.d)*z*.22
    poly('#58eaff',[X,y-z],[X+z,y],[X,y+z],[X-z,y])
    poly('#1378c4',[X,y-z],[X+z,y],[X+spin,y+z],[X+spin,y])
    g.fillStyle='#fff';g.font='bold '+Math.max(8,s*1.05)+'px Arial';g.textAlign='center';g.fillText('?',X,y+z*.40)
   }else{
    halo(p.kind==='mine'?'#ff614b70':'#ffcf5970',X,Y,s*1.1)
    oval(p.kind==='mine'?'#f35b49':'#ffce52',X,Y-s*.34,s*.54,s*.33)
    oval('#fff0aa',X,Y-s*.45,s*.17,s*.12)
   }
  }
  for(let p of cars[i]||[]){
   let u=(p.d-d)/4,s=F/(p.d-D)
   // Interpolate road in camera space to keep the chassis steady across segment boundaries.
   let X=W/2+((a.x-W/2)/a.s*(1-u)+(b.x-W/2)/b.s*u+p.x)*s
   let Y=H*.375+((a.y-H*.375)/a.s*(1-u)+(b.y-H*.375)/b.s*u)*s
   oval('#03051699',X,Y,1.6*s,.4*s)
   halo('#25d9ff7c',X,Y,s*1.32)
   car(p.model,p.color,X,Y-s*(.49+.052*sin(t*6)),s,p.dx*.015,p.dx*.012,t,p.turbo>0)
   const age=me.clock-p.hit
   if(Number.isFinite(age)&&age>=0&&age<.42){
    const alpha=1-age/.42
    g.save();g.globalAlpha=alpha;g.lineWidth=Math.max(1,2*s/25)
    for(let l=0;l<14;l++){
     const angle=l*2.39,dist=s*(.8+age*8)*(1+rand(l)*.8)
     g.strokeStyle=l%3?'#ffb24d':'#fffde0';g.beginPath()
     g.moveTo(X+cos(angle)*dist*.72,Y-s*.9+sin(angle)*dist*.72)
     g.lineTo(X+cos(angle)*dist,Y-s*.9+sin(angle)*dist);g.stroke()
    }
    g.restore()
   }
   if(p.id!==me.id&&p.d-me.d>7&&p.d-me.d<110){
    g.font='bold '+Math.max(12,H*.018)+'px Arial';g.fillStyle='white';g.textAlign='center';g.fillText(p.name,X,Y-s*2.6)
   }
  }
 }
 g.globalAlpha=1
 if(me.turbo>0)for(let i=0;i<55;i++){
  let f=i*4.23,r=(t*2+rand(i))%1
  poly('#b3ffff88',[W/2+W*.4*r*cos(f),H*.42+H*.5*r*sin(f)],[W/2+W*.75*r*cos(f),H*.42+H*.9*r*sin(f)],[W/2+W*.75*r*cos(f)+2,H*.42+H*.9*r*sin(f)+2])
 }
}
function garage(k,m,c,t,view=0){
 sky(k,.32,0)
 rect(grad(H*.28,H*.72,'#090e2600','#090d20e6','#080b15'),0,H*.28,W,H*.72)
 const s=Math.min(W*.092,H*.144),X=W/2,Y=H*.52
 for(let i=0;i<9;i++)oval(i===1||i===7?themes[k]:'#172139',X,Y,s*(3.33-i*.08),s*(1.06-i*.029))
 oval('#030514',X,Y,s*2.35,s*.65)
 halo(c+'45',X,Y,s*2.7)
 car(m,c,X,Y-s*.33,s,view===0?2.24:.88,0,0,false,view)
}
