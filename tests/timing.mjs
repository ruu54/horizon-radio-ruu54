import assert from 'node:assert/strict'
import {plan,recordBreak} from '../assets/studio.js'
import {minutes} from '../assets/schedule.js'

const minute=60000
const make=(state,s,t,random=Math.random)=>plan(state,s,()=>null,t*minute,false,random)
const equal={topicMinutes:{MEANING:10,TRIVIA:10,NEWS:10,"custom-1":10},elements:['TRIVIA','MEANING','NEWS','custom-1'],customTopics:[{id:'custom-1',name:'Studio stories'}]}
for(const key of ['MEANING','TRIVIA','WEATHER','NEWS','MOOD','PRODUCTION','JOKE','HISTORY','QUESTION','QUEUE_PREVIEW','custom-1','news:Sports']){
  assert.equal(minutes({},key),20,`Default interval for ${key} should be 20 min`)
}
const defaultEqual={elements:['TRIVIA','MEANING','NEWS','WEATHER'],city:'Tokyo'}
assert.equal(make({},defaultEqual,1,()=>0).topic,'TRIVIA')
assert.equal(make({},defaultEqual,1,()=>.99).topic,'WEATHER')
for(let trial=0;trial<50;trial++){
  const state={}
  for(let round=0;round<5;round++){
    const heard=new Set()
    for(let i=1;i<=4;i++){
      const t=25*(4*round+i)
      const p=make(state,defaultEqual,t)
      assert.notEqual(p.topic,state.previous)
      heard.add(p.topic)
      recordBreak(state,p,t*minute)
    }
    assert.equal(heard.size,4)
  }
}
// Legacy musicFirst:true settings no longer bias topic selection.
assert.equal(make({},{musicFirst:true,topicMinutes:{MEANING:4,TRIVIA:8,NEWS:20},elements:['NEWS','MEANING','TRIVIA']},10,()=>0).topic,'NEWS')
assert.equal(make({},equal,1,()=>0).topic,'TRIVIA')
assert.equal(make({},equal,1,()=>.99).topic,'custom-1')
assert.equal(minutes({scheduler:{newsCooldownMin:60}},'NEWS'),60)
assert.equal(minutes({topicMinutes:{NEWS:3},scheduler:{newsCooldownMin:60}},'NEWS'),3)
for(let trial=0;trial<100;trial++){
  const state={}
  for(let round=0;round<5;round++){
    const heard=new Set()
    for(let i=1;i<=4;i++){
      const t=12*(4*round+i)
      const p=make(state,equal,t)
      assert.notEqual(p.topic,state.previous)
      heard.add(p.topic)
      recordBreak(state,p,t*minute)
    }
    assert.equal(heard.size,4)
  }
}
const s={elements:['NEWS'],newsBeats:['Sports','Politics'],topicMinutes:{NEWS:5,'news:Sports':20,'news:Politics':10}}
const state={}
const first=make(state,s,10,()=>0)
assert.equal(first.subject,'Sports')
recordBreak(state,first,10*minute)
assert.equal(make(state,s,14).topic,undefined)
const other=make(state,s,15)
assert.equal(other.subject,'Politics')
recordBreak(state,other,15*minute)
assert.equal(make(state,s,20).topic,undefined)
const third=make(state,s,25)
assert.equal(third.subject,'Politics')
recordBreak(state,third,25*minute)
assert.equal(make(state,s,30).subject,'Sports')
const retry={}
recordBreak(retry,{topic:'NEWS',unverified:true},10*minute)
assert.equal(make(retry,s,11).topic,'NEWS')
const mix={elements:['NEWS','TRIVIA','MEANING'],every:2,topicMinutes:{NEWS:1,TRIVIA:20,MEANING:60}}
const played={},history={}
for(let song=1;song<=120;song++){
  const p=make(history,mix,song*4)
  if(song%2){assert.equal(p.segment,'SILENCE');continue}
  const last=played[p.topic]?.at(-1)
  if(last)assert(song*4-last>=mix.topicMinutes[p.topic])
  ;(played[p.topic]??=[]).push(song*4)
  recordBreak(history,p,song*4*minute)
}
assert(played.NEWS.length>played.TRIVIA.length && played.TRIVIA.length>played.MEANING.length && played.MEANING.length>3)
console.log('Timing checks passed. Simulated break counts',Object.fromEntries(Object.entries(played).map(([k,v])=>[k,v.length])))

