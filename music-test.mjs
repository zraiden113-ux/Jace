import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {server} from './local.mjs'
const files=[]
for(let i=0;i<3;i++){
 const buf=readFileSync(new URL('./web/music'+i+'.wav',import.meta.url))
 assert.equal(buf.toString('ascii',0,4),'RIFF')
 assert.equal(buf.toString('ascii',8,12),'WAVE')
 assert.equal(buf.readUInt16LE(20),1)
 assert.equal(buf.readUInt16LE(22),2)
 assert.equal(buf.readUInt16LE(34),16)
 assert.equal((buf.length-44)/4/buf.readUInt32LE(24),60)
 let peak=0,sum=0
 for(let j=44;j<buf.length;j+=2){
  const sample=buf.readInt16LE(j);peak=Math.max(peak,Math.abs(sample));sum+=sample*sample
 }
 assert.ok(peak>16384&&peak<32767)
 assert.ok(20*Math.log10(Math.sqrt(sum/((buf.length-44)/2))/32768)>-22)
 files.push(buf)
}
for(let i=0;i<3;i++)for(let j=i+1;j<3;j++)assert.ok(!files[i].equals(files[j]))
await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).once('error',reject))
try{
 const url='http://127.0.0.1:'+server.address().port
 const sprite=await fetch(url+'/sprites/car-0-0.png')
 assert.equal(sprite.status,200)
 assert.equal(sprite.headers.get('content-type'),'image/png')
 assert.ok(Buffer.from(await sprite.arrayBuffer()).equals(readFileSync(new URL('./web/sprites/car-0-0.png',import.meta.url))))
 for(let i=0;i<3;i++){
  const res=await fetch(url+'/music'+i+'.wav')
  assert.equal(res.status,200)
  assert.equal(res.headers.get('content-type'),'audio/wav')
  assert.ok(Buffer.from(await res.arrayBuffer()).equals(files[i]))
 }
 let user
 const api=async body=>(await fetch(url+'/api',{method:'POST',body:JSON.stringify({body,uid:user?.uid,room:user?.room,name:'Audicao'})})).json()
 user=await api({type:'connect'})
 for(let i=0;i<3;i++){
  const game=await api({type:'track',track:i})
  assert.equal(game.track,i)
 }
 const result=await api({type:'start'})
 assert.equal(result.phase,'playing');assert.equal(result.track,2)
 console.log('OK: 3 original tracks, 60s each, valid PCM stereo, distinct, exact local HTTP delivery.')
}catch(error){console.error(error);process.exitCode=1}finally{server.close();process.exit(process.exitCode||0)}
