import assert from 'node:assert/strict'
import {pairedGaps,findSpeechPause,splitSpeech} from '../assets/continuation.js'
import {parseWav} from '../assets/local-tts.js'
const sections=[{kind:'instrumental',start:30,end:48},{kind:'instrumental',start:95,end:113}]
const options={duration:190,position:3,remaining:400,speed:1,captions:[],earliest:25,plan:{maxSeconds:25,index:0,slots:2,lengthIndex:1}}
const gap=pairedGaps(sections,options)
assert.equal(gap.capacity,10)
assert.equal(gap.second.at,96.5)
assert.equal(gap.maxSeconds,20)
assert.equal(pairedGaps(sections,{...options,remaining:70}),null)
assert.equal(pairedGaps(sections,{...options,captions:[[100,105]]}),null)
assert.equal(pairedGaps(sections,{...options,plan:{...options.plan,index:1}}),null)
assert.equal(pairedGaps([sections[0],{kind:'instrumental',start:52,end:70}],options),null)
const samples=new Float32Array(16000).fill(.18)
const buffer={duration:16,sampleRate:1000,numberOfChannels:1,length:samples.length,getChannelData:()=>samples}
assert.equal(findSpeechPause(buffer,10,10),null)
samples.fill(0,7950,8050)
assert.equal(findSpeechPause(buffer,10,10),null)
samples.fill(0,7800,8200)
assert.equal(findSpeechPause(buffer,10,10),8000)
assert.equal(findSpeechPause(buffer,6,10),null)
globalThis.OfflineAudioContext=class{async decodeAudioData(){return buffer}}
const clips=await splitSpeech('AAAA',gap)
assert.deepEqual(clips.map(c=>c.seconds),[8,8])
for(const c of clips)parseWav(Uint8Array.from(atob(c.audio),k=>k.charCodeAt(0)))
console.log('Continuation checks passed')
