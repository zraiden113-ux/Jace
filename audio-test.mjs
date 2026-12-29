import vm from 'node:vm'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const nodes=[]
class Parameter{
 constructor(){this.value=0}
 setTargetAtTime(v){assert.ok(Number.isFinite(v));this.value=v}
 setValueAtTime(v){assert.ok(Number.isFinite(v));this.value=v}
 exponentialRampToValueAtTime(v){assert.ok(v>0);this.value=v}
}
class Node{
 constructor(type){this.type=type;this.frequency=new Parameter();this.gain=new Parameter();this.Q=new Parameter();this.pan=new Parameter();nodes.push(this)}
 connect(){}
 start(){this.started=true}
 stop(){this.stopped=true}
}
class AudioContext{
 constructor(){this.sampleRate=12000;this.currentTime=0;this.state='running';this.destination={}}
 createGain(){return new Node('gain')}
 createOscillator(){return new Node('osc')}
 createBiquadFilter(){return new Node('filter')}
 createBufferSource(){return new Node('buffer')}
 createStereoPanner(){return new Node('pan')}
 createBuffer(n,len){return {getChannelData:()=>new Float32Array(len)}}
 resume(){return Promise.resolve()}
}
const context={window:{AudioContext},addEventListener(){},console}
vm.createContext(context)
vm.runInContext(readFileSync(new URL('./web/sound.js',import.meta.url),'utf8'),context)
const run=cmd=>vm.runInContext(cmd,context)
run('raceSound.unlock();raceSound.settings(true,1)')
run('raceSound.update({id:"me",model:7,v:5,d:10,x:0},[],1)')
const engine=nodes.find(n=>n.type==='sawtooth')
const low=engine.frequency.value
run('raceSound.update({id:"me",model:7,v:112,d:10,x:0,turbo:1},[{id:"rival",v:75,d:12,x:1}],1)')
assert.ok(engine.frequency.value>low)
const before=nodes.length
run('raceSound.impact(.7,.3)')
assert.ok(nodes.length>before&&nodes.some(n=>n.stopped))
run('raceSound.settings(false,1)')
assert.equal(nodes[0].gain.value,0)
run('raceSound.update(null,[],0)')
assert.ok(nodes.filter(n=>['sawtooth','triangle','sine'].includes(n.type)&&!n.stopped).every(n=>n.started))
console.log('OK: turbine frequency, acceleration, nearby racers, collision audio, mute.')
