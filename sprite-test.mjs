import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
import {inflateSync} from 'node:zlib'
import {createHash} from 'node:crypto'
function png(b){
 assert.equal(b.toString('hex',0,8),'89504e470d0a1a0a');const w=b.readUInt32BE(16),h=b.readUInt32BE(20);const chunks=[];
 for(let i=8;i<b.length;){const n=b.readUInt32BE(i),type=b.toString('ascii',i+4,i+8);if(type==='IDAT')chunks.push(b.subarray(i+8,i+8+n));i+=12+n}
 const rows=inflateSync(Buffer.concat(chunks)),data=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++){const start=y*(w*4+1);assert.equal(rows[start],1);for(let x=0;x<w*4;x++){const p=y*w*4+x;data[p]=rows[start+1+x]+(x>=4?data[p-4]:0)&255}}
 return {w,h,data}
}
class MockImage{set src(s){queueMicrotask(()=>{Object.assign(this,png(Buffer.from(s.split(',').at(-1),'base64')));this.onload()})}}
class Canvas{getContext(){const self=this;return {clearRect(){},drawImage(im,dx,dy,w,h){
 self.pixels=new Uint8ClampedArray(w*h*4)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const a=(Math.floor(y*im.h/h)*im.w+Math.floor(x*im.w/w))*4,b=(y*w+x)*4
  self.pixels.set(im.data.subarray(a,a+4),b)
 }
},getImageData(x,y,w,h){return {data:self.pixels.slice(y*w*4,(y+h)*w*4)}},createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(im){self.pixels=im.data}}}}
const env={Image:MockImage,Blob,atob,Uint8Array,createImageBitmap:async blob=>png(Buffer.from(await blob.arrayBuffer())),document:{createElement:()=>new Canvas()},console};vm.createContext(env)
for(const name of ['cars-data','cars'])vm.runInContext(readFileSync(new URL('./web/'+name+'.js',import.meta.url),'utf8'),env)
assert.equal(vm.runInContext('carSpritesLoading',env),true)
await vm.runInContext('carSpritesReady',env)
assert.equal(vm.runInContext('carSpritesLoading',env),false);assert.equal(vm.runInContext('carSpritesError',env),false)
const views=vm.runInContext('carViews',env),cache=vm.runInContext('carCache',env);assert.equal(views.length,13);assert.equal(cache.size,0)
const hashes=new Set()
for(const set of views){assert.equal(set.length,3);for(const {base,mask} of set){assert.equal(base.length,512*320*4);assert.ok(base.some(x=>x===255));assert.ok(mask.some(x=>x>0));assert.ok(base.some((x,i)=>i%4===3&&x===0));hashes.add(createHash('sha256').update(base).digest('hex'))}}
assert.equal(hashes.size,39)
const red=vm.runInContext("paintedCar(2,'#ff623d',0).pixels",env),blue=vm.runInContext("paintedCar(2,'#40edff',0).pixels",env);assert.notDeepEqual(red,blue)
const pureRed=vm.runInContext("paintedCar(2,'#e51b23',0).pixels",env),black=vm.runInContext("paintedCar(2,'#151820',0).pixels",env)
assert.notDeepEqual(pureRed,black)
for(let i=3;i<red.length;i+=4)assert.equal(red[i],blue[i])
assert.equal(vm.runInContext("paintedCar(2,'#40edff',0)===paintedCar(2,'#40edff',0)",env),true)
console.log('OK: 13 original models / 39 distinct complete rendered PNG views; all ready before menu, paint recolor preserves silhouette and caches result.')
