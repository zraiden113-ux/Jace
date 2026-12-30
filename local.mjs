import http from 'node:http'
import {readFile} from 'node:fs/promises'
import {createGamePlugin} from './server.mjs'
const names=new Map()
const game=createGamePlugin({gameId:'jace',version:'1.0.0',notifyChannel(){},isUserInVoice:(_,u)=>names.has(u),getChannelSpaceId:()=>1,getProfiles:(_,ids)=>Object.fromEntries(ids.map(id=>[id,{displayName:names.get(id)}]))})
setInterval(()=>game.tick(),250)
export const server=http.createServer(async(req,res)=>{
 try{
  if(req.url==='/api'&&req.method==='POST'){
   if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)throw Error('Origem inválida')
   let s='';for await(let chunk of req){s+=chunk;if(s.length>4096)throw Error('Pedido inválido')}
   const {room,uid,body,name}=JSON.parse(s)
   let result
   if(body?.type==='list')result=game.listRooms('lan').filter(x=>x.phase==='lobby')
   else if(body?.type==='connect'){
    let u=crypto.randomUUID()
    names.set(u,String(name).slice(0,16))
    let state=body.id?game.handleCommand(body.id,'lan',u,{type:'join'}):game.createRoom('lan',u).result
    if(state.error)throw Error(state.error)
    result={uid:u,room:state.roomId,state}
   }else result=body?game.handleCommand(room,'lan',uid,body):game.getState(room,'lan',uid)
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify(result));return
  }
  let path=req.url==='/'?'index.html':req.url.slice(1)
  if(!/^(?:[a-z0-9-]+\.(?:js|css|html|wav|png)|sprites\/car-\d+-\d+\.png)$/.test(path))return res.writeHead(404).end()
  let data=await readFile(new URL('./web/'+path,import.meta.url))
  res.setHeader('Content-Type',({js:'text/javascript',css:'text/css',html:'text/html',wav:'audio/wav',png:'image/png'})[path.split('.').at(-1)])
  res.end(data)
 }catch(e){res.writeHead(400).end(JSON.stringify({failure:e.message}))}
})
if(process.argv[1]?.endsWith('local.mjs'))server.listen(8787,process.argv.includes('--lan')?'0.0.0.0':'127.0.0.1',()=>console.log('JACE http://127.0.0.1:8787'))
