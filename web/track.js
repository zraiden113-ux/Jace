function curve(d,k){
 let t=d/lengths[k]*PI*2
 return .7*sin(t*(3+k)+k)+.45*sin(t*(7+k)+.3)
}
function high(d,k){
 let t=d/lengths[k]*PI*2
 return (k===2?18:11)*sin(t*(k+2))+4*sin(t*6)
}
function render(k,me,players,t){
 const D=me.d-9,base=Math.floor(D/4)*4,accent=themes[k]
 sky(k,me.d/lengths[k]*PI*2+curve(D,k)*.38,t)
 let x=0,dx=0,pts=[],slope=(high(D+7,k)-high(D,k))/7
 for(let i=0;i<=84;i++){
  let d=base+i*4,z=Math.max(1,d-D),s=F/z
  pts.push({x:W/2+(x-me.x*.87)*s,y:H*.375+(3.85+high(D,k)-high(d,k)+slope*z)*s,s,d})
  dx+=curve(d,k)*.079;x+=dx
 }
 // Bucket cars by road segment so each segment only visits its own cars.
 const cars=[]
 for(const p of players){
  const i=Math.floor((p.d-base)/4)
  if(i>=0&&i<84)(cars[i]??=[]).push(p)
 }
 for(const group of cars)if(group?.length>1)group.sort((a,b)=>b.d-a.d)
 for(let i=83;i>=0;i--){
  let a=pts[i],b=pts[i+1],d=a.d,n=Math.floor(d/192),j=d-n*192
  let A=(u,h=0)=>[a.x+u*a.s,a.y-h*a.s],B=(u,h=0)=>[b.x+u*b.s,b.y-h*b.s]
  function stripe(c,u,v,h=0){poly(c,A(u,h),A(v,h),B(v,h),B(u,h))}
  if(i>2&&d%(i>42?96:48)===0)for(let sign of [-1,1]){
   let u=sign*(19+rand(d)*8),p=A(u),s=a.s
   if(k===1){
    let h=15+rand(d+sign)*76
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
