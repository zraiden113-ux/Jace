// Every model is rendered offline, with a separate material mask for the paint.
// All 39 finished views are decoded before the room/garage is displayed.
const carViews=[],carCache=new Map(),defaultPaint='#ff623d';
const carPixelScale=512/720;
let carSpritesLoading=typeof carSpriteData!=='undefined'&&typeof Image!=='undefined';
let carSpritesError=false;
function hexRGB(s){return [1,3,5].map(n=>parseInt(s.slice(n,n+2),16)||0)}
function makeCarCanvas(w,h){const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return canvas}
async function decodeCar(src){
 if(typeof createImageBitmap==='function'){
  const bytes=Uint8Array.from(atob(src),c=>c.charCodeAt(0))
  return createImageBitmap(new Blob([bytes],{type:'image/png'}))
 }
 return new Promise((resolve,reject)=>{let img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Imagem do carro indisponível'));img.src='data:image/png;base64,'+src})
}
async function prepareCars(){
 const {images}=carSpriteData,w=Math.round(carSpriteData.w*carPixelScale),h=Math.round(carSpriteData.h*carPixelScale);
 // Limit concurrent decoding to keep startup memory bounded.
 const tmp=makeCarCanvas(w,h*2),ctx=tmp.getContext('2d',{willReadFrequently:true});
 for(let model=0;model<images.length;model++){
  const decoded=await Promise.all(images[model].map(decodeCar));
  carViews[model]=decoded.map(img=>{
   ctx.clearRect(0,0,w,h*2);ctx.drawImage(img,0,0,w,h*2);img.close?.();
   return {base:ctx.getImageData(0,0,w,h).data,mask:ctx.getImageData(0,h,w,h).data};
  });
  // Paint canvases are created on demand for the views actually displayed.
 }
}
const carSpritesReady=carSpritesLoading?prepareCars().catch(e=>{carSpritesError=true;console.error(e)}).finally(()=>{carSpritesLoading=false}):Promise.resolve();
function paintedCar(model,color,view){
 const data=carViews[model]?.[view];if(!data)return null;
 const id=model+'/'+color.toLowerCase()+'/'+view;
 if(carCache.has(id)){const c=carCache.get(id);carCache.delete(id);carCache.set(id,c);return c}
 const {colors}=carSpriteData,w=Math.round(carSpriteData.w*carPixelScale),h=Math.round(carSpriteData.h*carPixelScale),canvas=makeCarCanvas(w,h),ctx=canvas.getContext('2d');
 const pixels=ctx.createImageData(w,h);pixels.data.set(data.base);
 const old=hexRGB(colors[model]),target=hexRGB(color),delta=target.map((v,i)=>v-old[i]);
 for(let i=0;i<pixels.data.length;i+=4){if(!data.mask[i+3])continue;
  const factor=(data.mask[i]/255)*(1-data.mask[i+1]/255)*(data.mask[i+3]/255);
  pixels.data[i]+=delta[0]*factor;pixels.data[i+1]+=delta[1]*factor;pixels.data[i+2]+=delta[2]*factor;
 }
 ctx.putImageData(pixels,0,0);carCache.set(id,canvas);
 // Keep every default view resident; alternate colors use a bounded LRU cache.
 if(carCache.size>66){for(const k of carCache.keys())if(!k.includes('/'+defaultPaint+'/')){carCache.delete(k);break}}
 return canvas;
}
function renderCarSprite(m,c,X,Y,S,yaw,roll,t,boost=false,view=2){
 const sprite=paintedCar(m,c,view);if(!sprite)return false;
 const {scale,ox,oy}=carSpriteData;
 g.save();g.translate(X,Y);g.rotate(roll||0);
 if(boost){for(const side of [-1,1]){halo('#26eaffb0',side*S*1.12,S*.29,S*.92);halo('#cdfdff',side*S*1.12,S*.29,S*.42)}}
 g.imageSmoothingEnabled=true;g.imageSmoothingQuality=view===2?'medium':'high';
 const k=S/scale;g.drawImage(sprite,-ox*k,-oy*k,sprite.width*k/carPixelScale,sprite.height*k/carPixelScale);g.restore();return true;
}
