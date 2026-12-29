import {server} from './local.mjs'
import {spawn} from 'node:child_process'
server.on('error',error=>{console.error(error.message);process.exit(1)})
server.listen(0,'127.0.0.1',()=>{
 const url='http://127.0.0.1:'+server.address().port
 console.log('Jace: '+url)
 const open=()=>spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true}).on('error',()=>console.log('Abra o endereco acima no navegador.'))
 open()

})
