import assert from 'node:assert/strict'
import {captionTimes,parseStructure,chooseGap,fitsGap} from '../assets/structure.js'
const first={kind:'chorus',start:32,end:62}
const repeat={kind:'repeat',start:100,end:130,repeatOf:32}
const instrumental={kind:'instrumental',start:155,end:190}
const data=sections=>JSON.stringify({duration:240,sections})
const parse=sections=>parseStructure(data(sections),240,true)
const opts={earliest:25,duration:240,speed:1,remaining:300,position:5,plan:{lengthIndex:0}}
const sections=parse([first,repeat,instrumental])
assert.equal(chooseGap(sections,opts).at,157)
assert.equal(chooseGap(sections,{...opts,plan:{lengthIndex:1}}).kind,'instrumental')
const captions=captionTimes({textTracks:[{kind:'subtitles',cues:[{startTime:160,endTime:165,get text(){throw Error()}}]}]})
const backup=chooseGap(sections,{...opts,captions})
assert.equal(backup.kind,'repeat')
assert.equal(backup.at,105)
assert.equal(fitsGap(backup,105,1,8,[[105,115]]),true)
assert.equal(fitsGap(backup,120,1,8),false)
assert.equal(fitsGap(backup,105,2,10),false)
assert.equal(fitsGap(chooseGap(sections,opts),157,1,9,captions),false)
assert.equal(chooseGap(sections,{...opts,earliest:200}),null)
assert.equal(chooseGap(sections,{...opts,remaining:20}),null)
assert.equal(chooseGap([repeat],{...opts,plan:{lengthIndex:2}}),null)
assert.equal(chooseGap([repeat],{...opts,plan:{lengthIndex:2},flexible:true}).lengthIndex,0)
assert.deepEqual(parse([first]),[])
assert.deepEqual(parse([repeat]),[])
assert.deepEqual(parse([first,{...repeat,start:200,end:230}]),[])
assert.deepEqual(parse([first,{...repeat,end:140}]),[])
assert.deepEqual(parse([first,repeat,{kind:'highlight',start:110,end:115}]),[])
assert.deepEqual(parse([instrumental,{kind:'solo',start:150,end:165}]),[])
assert.deepEqual(parseStructure(data([instrumental]),240,false),[])
assert.deepEqual(parseStructure(data([instrumental]),245,true),[])
assert.deepEqual(parseStructure('bad',240,true),[])
globalThis.chrome={runtime:{id:1},storage:{local:{get:async()=>({horisFmSettings:{apiKey:'mock'}})}}}
const {dispatch}=await import('../assets/providers.js')
globalThis.fetch=async(url,opts)=>{
  const payload=JSON.parse(opts.body)
  assert.ok(payload.tools[0].googleSearch)
  assert.match(payload.contents[0].parts[0].text,/repeatOf/)
  return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:data([first,repeat])}]},groundingMetadata:{groundingChunks:[{web:{uri:'https://example.org'}}]}}]})}
}
const result=await dispatch({type:'TRACK_STRUCTURE',data:{title:'Test',artist:'Test',duration:240}})
assert.deepEqual(result.sections,[repeat])
console.log('Song structure checks passed')
import {cueWindows,loadCueTimes,lullDetector} from '../assets/structure.js'
const track={kind:'subtitles',mode:'disabled',cues:[[1,5],[4,10],[11,15],[16,25],[40,45],[50,54]].map(([startTime,endTime])=>({startTime,endTime,get text(){throw Error()}}))}
const saved=await loadCueTimes({textTracks:[track]})
assert.equal(track.mode,'disabled')
const cueGaps=cueWindows(saved,240)
assert.equal(cueGaps.length,1)
assert.deepEqual(cueWindows(saved,240,[[27,31]]),[])
assert.deepEqual(cueWindows(saved.slice(0,3),240),[])
const welcomeGap=chooseGap(cueGaps,{...opts,plan:{welcome:true,lengthIndex:1},flexible:true,captions:saved})
assert.equal(welcomeGap.maxSeconds,5)
assert.equal(welcomeGap.kind,'captions')
assert.ok(fitsGap(welcomeGap,welcomeGap.at,1,6.4,saved))
const low=lullDetector()
for(let i=0;i<10;i++)assert.equal(low(i,-24,-28),false)
assert.equal(low(10,-29,-29),false)
assert.equal(low(11,-30,-35),false)
assert.equal(low(12,-30,-35),false)
assert.equal(low(13,-30,-35),true)
assert.equal(low(14,-Infinity,-Infinity),false)
assert.equal(low(73,-35,-40),false)
console.log('Caption timing and quiet passage checks passed')
import {queueDuration,upcomingDue,structureCache} from '../assets/structure.js'
assert.equal(queueDuration({querySelectorAll:()=>[{textContent:'4:12',closest:()=>null}]}),252)
assert.equal(upcomingDue({midSongCount:1,midSongNext:3},{}),false)
assert.equal(upcomingDue({midSongCount:2,midSongNext:3},{}),true)
assert.equal(upcomingDue({midSongCount:2,midSongNext:3},{protectVocals:false}),false)
assert.equal(upcomingDue({midSongCount:0},{midSongRandom:false,midSongEvery:0}),false)
let calls=0
const search=structureCache(async()=>++calls)
const song={title:'Test',artist:'Performer • Album',duration:245}
const pre=search.get(song)
assert.equal(search.get({...song,artist:'Performer',duration:244}),pre)
assert.equal(await pre,1)
assert.equal(await search.get({...song,duration:258}),2)
assert.equal(await search.get({...song,title:'Test live'}),3)
assert.equal(await search.get({...song,artist:'Another'}),4)
console.log('Queue prefetch checks passed')
import {annotatedTiming,withAnnotations} from '../assets/annotations.js'
const fixture={title:'Ave verum corpus',artist:'Sofia Chamber Choir',duration:188}
assert.equal(annotatedTiming(fixture).source,'SALAMI')
assert.equal(annotatedTiming({...fixture,title:fixture.title+' (Live)'}),null)
assert.equal(annotatedTiming({...fixture,duration:194}),null)
const row=[fixture.artist,fixture.title,fixture.duration,[],[]]
assert.equal(annotatedTiming(fixture,[row,row]),null)
const indexed=await withAnnotations(fixture,async()=>{throw Error('offline')})
assert.ok(indexed.sections.length)
const veto=await withAnnotations({title:'How Beautiful You Are',artist:'The Cure',duration:314},async()=>({sections:[{start:70,end:105,kind:'instrumental'}]}))
assert.deepEqual(veto.sections,[])
console.log('External annotation checks passed')
