import assert from 'node:assert/strict'
import {plan,recordBreak,planMidSong} from '../assets/studio.js'
import {shares,adjustShares} from '../assets/schedule.js'
const keys=['MEANING','TRIVIA','NEWS','custom-1']
const s={elements:keys,customTopics:[{id:'custom-1',name:'Stories'}],topicMinutes:{NEWS:1,TRIVIA:250},musicFirst:true}
const state={}
const draw=n=>plan(state,s,()=>null,60000,false,()=>n)
assert.deepEqual(Object.values(shares(s,keys)),[25,25,25,25])
for(const key of keys){
  const n=(keys.indexOf(key)+.5)/4
  const p=draw(n)
  assert.equal(p.topic,key)
  recordBreak(state,p)
  assert.equal(draw(n).topic,key)
}
s.topicWeights=adjustShares(s,keys,'NEWS',70)
s.newsBeats=['Sports','Politics']
Object.assign(s.topicWeights,adjustShares(s,s.newsBeats.map(b=>'news:'+b),'news:Sports',20))
const counts={}
for(let i=0;i<100;i++){
  const key=draw((i+.5)/100).topic
  counts[key]=(counts[key]||0)+1
}
assert.deepEqual(counts,{MEANING:10,TRIVIA:10,NEWS:70,'custom-1':10})
assert.equal(draw(.4).subject,'Politics')
s.topicWeights=adjustShares(s,keys,'NEWS',100)
assert.equal(draw(0).subject,'Sports')
assert.equal(planMidSong({}, {...s,midSongEvery:1,midSongRandom:false}).segment,'SILENCE')
s.topicWeights=adjustShares(s,keys,'NEWS',0)
assert.equal(draw(.99).topic,'custom-1')
assert.equal(draw(0).topic,'MEANING')
assert.equal(plan({}, {elements:['WEATHER','NEWS']},()=>null).topic,'NEWS')
assert.equal(plan({}, {...s,every:2},()=>null).segment,'SILENCE')
console.log('Probability checks passed',counts)
