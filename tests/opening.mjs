import assert from 'node:assert/strict'
import {openingAt,openingHold} from '../assets/opening.js'
import {playBreak} from '../assets/transition.js'
assert.equal(openingAt(200,0,1,3600),108)
assert.equal(openingAt(200,0,1,3600,[{kind:'repeat',start:123,end:153}]),125)
assert.equal(openingAt(75,0,1,3600),0)
assert.equal(openingAt(400,0,1,100),0)
const starts=[]
const track={paused:false,currentTime:0,pause(){this.paused=true},async play(){this.paused=false;starts.push(audio.currentTime)}}
const owner=openingHold(()=>track)
owner.hold(track)
assert.ok(owner.owns(track))
owner.take()
const ramps=[]
const mixer={init:()=>true,ctx:{currentTime:0},gainNode:{gain:{value:1,cancelScheduledValues(){},setValueAtTime(){},linearRampToValueAtTime(v,t){ramps.push([v,t])}}}}
const audio={currentTime:0,duration:22,paused:false,async play(){
  this.currentTime=10
  this.ontimeupdate()
  assert.equal(track.paused,true)
  this.currentTime=19.9
  this.ontimeupdate()
  assert.equal(track.paused,true)
  this.currentTime=20.1
  this.ontimeupdate()
  assert.equal(track.paused,false)
  this.currentTime=22
  this.onended()
}}
assert.ok(await playBreak(track,audio,'test',1,async()=>{},()=>true,{midSong:true,welcome:true,beforeMusic:true,mixer}))
assert.deepEqual(starts,[20.1])
assert.deepEqual(ramps.at(-1),[1,4])
console.log('Opening and final two-second fade-in checks passed')
