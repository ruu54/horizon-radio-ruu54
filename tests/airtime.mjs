import assert from 'node:assert/strict'
import {airClock,airMinutes,readSession} from '../assets/airtime.js'
const store=new Map()
globalThis.sessionStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}
const log=[]
const actions={
  start:w=>log.push(['start',w]),stop:expired=>log.push(['stop',expired]),
  fade:()=>log.push('fade'),restore:()=>log.push('restore'),
  prepare:async line=>{log.push(line);return {audio:'bye'}},
  close:res=>log.push(res.audio)
}
const zero=Date.now()
assert.equal(airMinutes({}),60)
let clock=airClock(actions)
clock.configure({enabled:true})
assert.equal(clock.tick(false,zero),false)
assert.equal(readSession(),null)
clock.tick(true,zero)
assert.equal(clock.remaining(zero),3600)
assert.equal(clock.reminder(100,zero),null)
assert.equal(clock.reminder(120,zero+1200000),40)
clock.welcomed()
clock=airClock(actions)
clock.configure({enabled:true,stationName:'Moon FM'})
assert.deepEqual(log,[['start',true],['start',true]])
assert.equal(readSession().end,zero+3600000)
assert.equal(clock.openingMinutes(120,zero+1800000),30)
assert.equal(clock.openingMinutes(0,zero+18*60000),40)
assert.equal(clock.openingMinutes(0,zero+53*60000),7)
clock.welcomed()
clock.configure({enabled:true,stationName:'Moon FM'})
assert.equal(log.length,2)
assert.equal(clock.remaining(zero+1800000),1800)
clock.tick(true,zero+3555000)
clock.tick(true,zero+3556000)
await Promise.resolve()
clock.tick(true,zero+3598000)
clock.tick(true,zero+3600000)
assert.equal(clock.tick(false,zero+3605000),false)
assert.match(log[2],/Moon FM/)
assert.deepEqual(log.slice(3),['fade',['stop',true],'restore','bye'])
assert.equal(readSession(),null)
assert.equal(clock.tick(true,zero+3610000),true)
assert.equal(readSession().end,zero+7210000)
assert.equal(readSession().welcomed,false)
assert.deepEqual(log.at(-1),['start',true])
clock.tick(false,zero+3615000)
clock.tick(true,zero+3620000)
assert.equal(readSession().end,zero+7210000)
clock.configure({enabled:true,airMinutes:0})
clock.tick(true,zero)
assert.equal(clock.reminder(0,zero+86400000),null)
assert.equal(clock.tick(true,zero+86400000),true)
clock.configure({enabled:true,airMinutes:30})
assert.ok(Math.abs(clock.remaining()-1800)<1)
clock.configure({enabled:false})
assert.equal(clock.tick(true),false)
for(const paused of [true,false]){
  log.length=0
  clock=airClock({...actions,prepare:async()=>{throw Error('offline')}})
  clock.configure({enabled:true,airMinutes:1})
  clock.tick(true,zero)
  clock.tick(true,zero+20000)
  await Promise.resolve()
  assert.equal(clock.tick(!paused,zero+60000),false)
  assert.deepEqual(log,[['start',true],['stop',true]])
}
clock=airClock(actions)
clock.configure({enabled:true,airMinutes:30})
clock.tick(true,Date.now()-600000)
assert.ok(Math.abs(clock.remaining()-1200)<1)
clock.configure({enabled:true,airMinutes:30,airTimerRevision:1})
assert.ok(Math.abs(clock.remaining()-1800)<1)
console.log('Airtime checks passed')
for(const ending of ['ended','gapless','repeat']){
  log.length=0
  store.clear()
  let position=90,id='song'
  const show=airClock({...actions,trackInfo:()=>({id,position,duration:100,speed:1})})
  show.configure({enabled:true,finishSong:true,airMinutes:1})
  show.tick(true,zero)
  show.tick(true,zero+20000)
  await Promise.resolve()
  assert.equal(show.tick(true,zero+60000),false)
  assert.equal(readSession().lastSong,'song')
  assert.ok(!log.includes('bye')&&!log.includes('fade'))
  show.tick(false,zero+62000)
  assert.equal(readSession().lastSong,'song')
  position=98
  show.tick(true,zero+68000)
  assert.equal(log.at(-1),'fade')
  if(ending==='gapless')id='new song'
  position=0
  show.tick(ending!=='ended',zero+70000,ending==='ended')
  assert.equal(readSession(),null)
  assert.equal(log.at(-1),'bye')
}
console.log('Last song, gapless switch and repeat passed')
