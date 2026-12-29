import {speechSpan} from '../assets/speech-bar.js'
import assert from 'node:assert/strict'
import {config,plan,midSlots,nextMidSlot,planMidSong,recordBreak,songTopics,playBreak,voices} from '../assets/studio.js'
import {normalizeSms,smsPromptLines} from '../assets/sms.js'
import {parseYtmSearch,suggestionsToSongs,isPlayNextLabel,rankSearchCandidates} from '../assets/search.js'
import {buildAuthorizeUrl,parseCallbackUrl,parseResponsesSseText,cleanSpokenScript} from '../assets/chatgpt.js'
import {normalizeLocalBaseUrl,parseLocalVoices,stitchWavBuffers,stitchMp3Buffers,detectAudioMime,parseWav,ensureLocalServer,inferLocalEngine,bytesToBase64} from '../assets/local-tts.js'
import {cloudVoiceTier,cloudLanguageCode,parseCloudVoices,filterCloudVoices} from '../assets/cloud-tts.js'
import {parseAzureVoices,filterAzureVoices,buildAzureSsml,parseStyleSegments} from '../assets/azure-tts.js'
import {direction} from '../assets/expression.js'
let settings={}
const cache={}
globalThis.chrome={runtime:{id:'test'},tabs:{sendMessage:async()=>{}},storage:{local:{
  get:async key=>key==='horisFmSettings'?{horisFmSettings:settings}:cache,
  set:async obj=>Object.assign(cache,obj),
  remove:async keys=>{for(const k of [].concat(keys))delete cache[k]}
}}}
const {catalog,dispatch,synth}=await import('../assets/providers.js')
assert.equal(Object.keys(voices).length,30)
assert.equal(config({textModel:'PRO'}).text,'gemini-2.5-pro')
for(let every=1;every<=8;every++){
  const state={}
  for(let i=1;i<=24;i++)assert.equal(plan(state,{every},()=>null).segment==='SILENCE',i%every!==0)
}
{
  const randEveryState={}
  const sEvery={randomEvery:true,lengthIndex:2,elements:[]}
  assert.notEqual(plan(randEveryState,sEvery,()=>null,Date.now(),false,()=>0).segment,'SILENCE')
  assert.equal(randEveryState.nextEvery,1)
  const randEveryState4={}
  const seq4=[1,2,3,4].map(()=>plan(randEveryState4,sEvery,()=>null,Date.now(),false,()=>.99))
  assert.deepEqual(seq4.slice(0,3).map(p=>p.segment),['SILENCE','SILENCE','SILENCE'])
  assert.equal(seq4[3].segment,'LONG_INTRO')
  assert.equal(seq4[3].lengthIndex,2)
  assert.equal(randEveryState4.nextEvery,4)
  // Confirm target does not re-roll mid-cycle when random changes.
  const stableState={}
  const firstRoll=plan(stableState,sEvery,()=>null,Date.now(),false,()=>.99)
  assert.equal(firstRoll.segment,'SILENCE')
  assert.equal(stableState.nextEvery,4)
  assert.equal(plan(stableState,sEvery,()=>null,Date.now(),false,()=>0).segment,'SILENCE')
  assert.equal(plan(stableState,sEvery,()=>null,Date.now(),false,()=>0).segment,'SILENCE')
  assert.equal(plan(stableState,sEvery,()=>null,Date.now(),false,()=>0).lengthIndex,2)
  // Randomize length independently while frequency stays fixed.
  const lenState={}
  const sLen={every:2,randomLength:true,elements:[]}
  const tiers=[0,0.26,0.51,0.99].map(r=>{
    assert.equal(plan(lenState,sLen,()=>null,Date.now(),false,()=>r).segment,'SILENCE')
    return plan(lenState,sLen,()=>null,Date.now(),false,()=>r)
  })
  assert.deepEqual(tiers.map(p=>p.lengthIndex),[0,1,2,3])
  assert.deepEqual(tiers.map(p=>p.segment),['SHORT_INTRO','LONG_INTRO','LONG_INTRO','LONG_INTRO'])
}
{
  // Mid-song drop-ins: default randomized 1–3 songs, song-related topics only.
  const ms1={}
  const hitRand1=planMidSong(ms1,{elements:['MEANING']},1000,()=>0)
  assert.equal(hitRand1.segment,'MID_SONG')
  assert.equal(hitRand1.midSong,true)
  assert.equal(hitRand1.lengthIndex,0)
  assert.equal(hitRand1.sweeper,null)
  assert(songTopics.includes(hitRand1.topic))
  assert.equal(ms1.midSongNext,1)

  const ms3={}
  const seq3=[1,2,3].map(()=>planMidSong(ms3,{elements:['TRIVIA']},1000,()=>.99))
  assert.deepEqual(seq3.slice(0,2).map(p=>p.segment),['SILENCE','SILENCE'])
  assert.equal(seq3[2].segment,'MID_SONG')
  assert.equal(seq3[2].topic,'TRIVIA')
  assert.equal(ms3.midSongNext,3)

  // Off (0) never fires.
  const msOff={}
  for(let i=0;i<10;i++) assert.equal(planMidSong(msOff,{midSongRandom:false,midSongEvery:0,elements:['MEANING']},1000).segment,'SILENCE')

  // Every song (1) fires on song 1.
  const hit1=planMidSong({},{midSongRandom:false,midSongEvery:1,elements:['PRODUCTION']},1000)
  assert.equal(hit1.segment,'MID_SONG')
  assert.equal(hit1.topic,'PRODUCTION')

  // Unrelated topics never trigger mid-song drop-ins.
  const unrelated={midSongRandom:false,midSongEvery:1,elements:['NEWS','WEATHER','JOKE','QUEUE_PREVIEW','QUESTION','custom-1'],customTopics:[{id:'custom-1',name:'Tour news'}],city:'Tokyo'}
  assert.equal(planMidSong({},unrelated,1000).segment,'SILENCE')

  // Respects default midSongEvery=3 when midSongRandom:false and midSongEvery is undefined.
  const msDefault3={}
  assert.equal(planMidSong(msDefault3,{midSongRandom:false,elements:['MEANING']},1000).segment,'SILENCE')
  assert.equal(planMidSong(msDefault3,{midSongRandom:false,elements:['MEANING']},1000).segment,'SILENCE')
  assert.equal(planMidSong(msDefault3,{midSongRandom:false,elements:['MEANING']},1000).segment,'MID_SONG')

  // Each drop draws independently, including repeats.
  const msPrefer={}
  const preferSettings={midSongRandom:false,midSongEvery:1,elements:['MEANING','TRIVIA'],topicWeights:{MEANING:1,TRIVIA:1}}
  recordBreak(msPrefer,{topic:'MEANING'},60000)
  assert.equal(planMidSong(msPrefer,preferSettings,120000,()=>.75).topic,'TRIVIA')
  recordBreak(msPrefer,{topic:'TRIVIA'},180000)
  const fallbackHit=planMidSong(msPrefer,preferSettings,240000,()=>0)
  assert.equal(fallbackHit.segment,'MID_SONG')
  assert.equal(fallbackHit.topic,'MEANING')
  assert.equal(msPrefer.midSongCount,0)
}
{
  assert.deepEqual(speechSpan(90,108,180),{left:50,width:10})
  assert.deepEqual(speechSpan(90,125,100),{left:90,width:10})
  assert.equal(speechSpan(90,90,100),null)
  assert.equal(speechSpan(90,95,0),null)
}
{
  // YTM search parsing: standard shelf, overlay-only videoId, top-result card, dedupe.
  const payload={
    contents:{
      tabbedSearchResultsRenderer:{
        tabs:[{tabRenderer:{content:{sectionListRenderer:{contents:[
          {musicCardShelfRenderer:{
            title:{runs:[{text:'Children of the City'}]},
            subtitle:{runs:[{text:'Song'},{text:'•'},{text:'Mili'},{text:'•'},{text:'Library of Ruina'}]},
            onTap:{watchEndpoint:{videoId:'card-1'}},
            thumbnail:{musicThumbnailRenderer:{thumbnail:{thumbnails:[{url:'https://lh3.googleusercontent.com/abc=w60-h60'}]}}}
          }},
          {musicShelfRenderer:{contents:[
            {musicResponsiveListItemRenderer:{
              playlistItemData:{videoId:'song-1'},
              flexColumns:[
                {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'Track One'}]}}},
                {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'Artist A'},{text:'•'},{text:'Album A'},{text:'•'},{text:'3:45'}]}}}
              ],
              thumbnail:{musicThumbnailRenderer:{thumbnail:{thumbnails:[{url:'https://yt3.ggpht.com/xyz=w60-h60'}]}}}
            }},
            {musicResponsiveListItemRenderer:{
              overlay:{musicItemThumbnailOverlayRenderer:{content:{musicPlayButtonRenderer:{playNavigationEndpoint:{watchEndpoint:{videoId:'song-2'}}}}}},
              flexColumns:[
                {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'Overlay Only'}]}}},
                {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'Song'},{text:'•'},{text:'Artist B'}]}}}
              ]
            }},
            {musicResponsiveListItemRenderer:{
              playlistItemData:{videoId:'card-1'},
              flexColumns:[
                {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'Duplicate Card'}]}}},
                {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'Mili'}]}}}
              ]
            }}
          ]}}
        ]}}}}]
      }
    }
  }
  const parsed=parseYtmSearch(payload)
  assert.deepEqual(parsed.map(r=>r.id),['card-1','song-1','song-2'])
  assert.equal(parsed[0].title,'Children of the City')
  assert.equal(parsed[0].artist,'Mili')
  assert.equal(parsed[0].album,'Library of Ruina')
  assert.match(parsed[0].cover,/=w120-h120$/)
  assert.equal(parsed[1].album,'Album A')
  assert.equal(parsed[2].artist,'Artist B')

  // Suggestion fallback mapping.
  const sugg=suggestionsToSongs('children of the city',['children of the city',['children of the city mili','children of the city ost']])
  assert.deepEqual(sugg.map(s=>s.title),['children of the city','children of the city mili','children of the city ost'])
  assert(sugg.every(s=>s.id.startsWith('manual-')))
  const fallbackOnly=suggestionsToSongs('My Track',null)
  assert.deepEqual(fallbackOnly.map(s=>s.title),['My Track'])

  // Candidate ranking excludes Artist cards (like vally.exe) and prioritizes songs & exact videoId.
  const ranked=rankSearchCandidates([
    {el:'artist-card',isCard:true,text:'vally.exe Artist • 621K monthly audience Shuffle Mix',videoId:''},
    {el:'song-1',isCard:false,text:'String Theory Song • 3:23 • 5.6M plays',videoId:'vidA'},
    {el:'song-2',isCard:false,text:'The Rest vally.exe & Miyolophone • 2:23 • 191K plays',videoId:'vidB'}
  ])
  assert.deepEqual(ranked.map(c=>c.el),['song-1','song-2'])
  const targeted=rankSearchCandidates([
    {el:'artist-card',isCard:true,text:'vally.exe Artist • 621K monthly audience',videoId:''},
    {el:'song-1',isCard:false,text:'String Theory Song • 3:23',videoId:'vidA'},
    {el:'song-2',isCard:false,text:'The Rest • 2:23',videoId:'vidB'}
  ],'vidB')
  assert.deepEqual(targeted.map(c=>c.el),['song-2','song-1'])

  // Multilingual Play next menu matching.
  assert.equal(isPlayNextLabel('Play next'),true)
  assert.equal(isPlayNextLabel('Putar berikutnya'),true)
  assert.equal(isPlayNextLabel('次に再生'),true)
  assert.equal(isPlayNextLabel('Start radio'),false)
  assert.equal(isPlayNextLabel('Go to artist'),false)
}
const state={lastNewsTime:0,lastWeatherTime:0}
const next=s=>plan(state,s,()=>null)
assert.equal(next({elements:[]}).topic,undefined)
assert.equal(next({elements:['WEATHER']}).topic,undefined)
assert.equal(next({elements:['WEATHER'],city:'Tokyo'}).segment,'WEATHER')
assert.equal(next({elements:['NEWS']}).segment,'NEWS')
state.lastNewsTime=Date.now()
assert.equal(next({elements:['NEWS']}).topic,'NEWS')
const track={paused:false,duration:100,currentTime:99,pause(){this.paused=true},async play(){this.paused=false}}
const audio={async play(){assert(track.paused);this.onended()}}
await playBreak(track,audio,'url',1,async()=>{},()=>true,{wait:async()=>{}})
assert(!track.paused)
await assert.rejects(playBreak(track,{async play(){throw Error()}},'url',1,async()=>{},()=>true,{wait:async()=>{}}))
assert(!track.paused)
track.currentTime=89
await playBreak(track,{async play(){assert(!track.paused);this.onended()}},'url',1,async()=>{},()=>true,{wait:async()=>{}})
const requests=[]
globalThis.fetch=async (url,opts)=>{
  const body=opts.body && JSON.parse(opts.body)
  requests.push({url,body,headers:opts.headers})
  const eleven=url.startsWith('https://api.elevenlabs.io/')
  assert.equal(opts.headers[eleven?'xi-api-key':'x-goog-api-key'],eleven?'E':'G')
  const json=data=>Response.json(data)
  if(url.includes('/v2/voices'))return json({voices:[{voice_id:'aa',name:'Test'}]})
  if(url.endsWith('/v1/models'))return json([{model_id:'eleven_v3',can_do_text_to_speech:true},{model_id:'no'}])
  if(url.includes('/models?'))return json({models:['gemini-3.8-flash','gemini-3.8-flash-tts','gemini-live-1','gemini-image'].map(id=>({name:'models/'+id,supportedGenerationMethods:['generateContent']}))})
  if(eleven)return new Response(new Uint8Array([1,2,3]))
  if(url.endsWith('/interactions') && body?.model==='lyria-3-clip-preview')
    return json({steps:[{type:'model_output',content:[{type:'text',text:'[Jingle]'},{type:'audio',data:'SUQz',mime_type:'audio/mpeg'}]}]})
  if(url.endsWith('/interactions'))return json({steps:[{type:'model_output',content:[{type:'audio',data:'UklGRg=='}]}]})
  const part=body.generationConfig?{inlineData:{data:'AAA='}}:{text:'Host: Hello\nGuest: Welcome'}
  return json({candidates:[{content:{parts:[part]}}]})
}
settings={apiKey:'G',elevenKey:'E',language:'en',dualDjMode:true,instructions:'Test custom',lengthIndex:3}
assert.deepEqual(await catalog(settings,false),{scripts:['gemini-3.8-flash'],speech:['gemini-3.8-flash-tts']})
assert.deepEqual((await catalog(settings,true)).models,['eleven_v3'])
const intro=()=>dispatch({type:'GENERATE_INTRO',data:{plan:{topic:'JOKE'}}},{tab:{id:1}})
const result=await intro()
assert.equal(result.audio,'UklGRg==')
assert.match(result.prompt,/<laugh>.*<giggle>.*<sigh>.*<sob>/)
const {expression,cleanScript}=await import('../assets/expression.js')
const lines='Host: <laugh> Hello\nGuest: [sighs] Welcome <giggle>'
const cleaned=cleanScript(lines,expression({...settings,voiceCues:['laugh','sigh']}))
assert.equal(cleaned,'Host: <laugh> Hello\nGuest: <sigh> Welcome')
assert.equal(cleanScript(lines,expression({...settings,expressionLevel:0})),'Host: Hello\nGuest: Welcome')
assert.equal(cleanScript(lines,expression(settings,0)),'Host: <laugh> Hello\nGuest: Welcome')
assert.equal(cleanScript('<sob> Hello',expression({...settings,ttsModel:'gemini-3.1-flash-tts-preview'})),'[sob] Hello')
await synth(settings,cleaned)
assert.deepEqual(requests.at(-1).body.input[0].content.map(c=>[c.annotations[0].speaker,c.text]),[['Host','<laugh> Hello'],['Guest','<sigh> Welcome']])
assert.match(result.prompt,/Test custom/)
assert.match(result.prompt,/60–90/)
assert.match(result.prompt,/Jokes/)
const shortOverride=await dispatch({type:'GENERATE_INTRO',data:{plan:{topic:'JOKE',lengthIndex:0}}},{tab:{id:1}})
assert.match(shortOverride.prompt,/6–10/)
const deepOverride=await dispatch({type:'GENERATE_INTRO',data:{plan:{topic:'JOKE',lengthIndex:3}}},{tab:{id:1}})
assert.match(deepOverride.prompt,/60–90/)
const midPrompt=await dispatch({type:'GENERATE_INTRO',data:{
  currentSong:{title:'Current Hit',artist:'Artist A'},
  nextSong:{title:'Secret Next Track',artist:'Artist B'},
  plan:{midSong:true,topic:'MEANING',lengthIndex:0}
}},{tab:{id:1}})
assert.match(midPrompt.prompt,/mid-song radio drop-in/i)
assert.match(midPrompt.prompt,/6–10/)
assert.match(midPrompt.prompt,/Current Hit/)
assert.doesNotMatch(midPrompt.prompt,/Secret Next Track/)
const midOptions={midSongRandom:false,midSongEvery:1,elements:['MEANING'],midSongLengthIndex:3}
const deepMid=planMidSong({},midOptions,1000)
assert.equal(deepMid.lengthIndex,3)
assert.match((await dispatch({type:'GENERATE_INTRO',data:{plan:deepMid}},{tab:{id:1}})).prompt,/60–90/)
assert.equal(planMidSong({},midOptions,1000,()=>.99,50).segment,'SILENCE')
assert.equal(planMidSong({},{...midOptions,midSongRandomLength:true},1000,()=>.99,50).lengthIndex,2)
assert.equal(requests.at(-1).body.generation_config.speech_config.speakers.length,2)
settings.newsScope='Local'
settings.newsBeats=['Sports','Politics']
settings.newsBrief='No spoilers'
settings.elements=['NEWS']
assert.equal(next(settings).topic,undefined)
settings.newsCity='Yogyakarta'
const topicIntro=()=>dispatch({type:'GENERATE_INTRO',data:{plan:plan({lastNewsTime:0},settings,()=>null)}},{tab:{id:1}})
const news=await topicIntro()
assert.match(news.prompt,/Local in Yogyakarta/)
assert.match(news.prompt,/Choose only from these subjects: (Sports|Politics)\n/)
assert.equal(news.unverified,true)
assert.match(news.prompt,/No spoilers/)
settings.location='Bandung, Indonesia'
settings.language='id'
settings.newsBeats=['MotoGP Indonesia']
const local=await topicIntro()
assert.match(local.prompt,/Bahasa Indonesia/)
assert.match(local.prompt,/MotoGP Indonesia/)
assert.match(local.prompt,/Local in Bandung, Indonesia/)
settings.newsScope='National'
assert.match((await topicIntro()).prompt,/country containing Bandung/)
settings.newsScope='International'
assert.doesNotMatch((await topicIntro()).prompt,/Bandung|Yogyakarta/)
settings.elements=['WEATHER']
const weather=await dispatch({type:'GENERATE_INTRO',data:{plan:{topic:'WEATHER'}}},{tab:{id:1}})
assert.match(weather.prompt,/weather for Bandung/)
assert.match(weather.prompt,/next hour/)
assert.match(weather.prompt,/rain or thunderstorms/)
assert.match(weather.prompt,/later today/)
assert.match(weather.prompt,/outlook for tomorrow/)
assert.match(weather.prompt,/local time and calendar dates/)
assert.doesNotMatch(weather.prompt,/Local time:/)
const quickForecast=await dispatch({type:'GENERATE_INTRO',data:{plan:{topic:'WEATHER',lengthIndex:0}}},{tab:{id:1}})
assert.match(quickForecast.prompt,/Prioritize imminent rain/)
assert.equal(next({...settings,location:''}).topic,undefined)
await dispatch({type:'TEST_VOICE',data:{voice:'kore'}})
assert.match(requests.at(-1).body.input[0].content[0].text,/selamat datang/)
const {p:languagePrompt}=await import('../assets/liveAudioUtils-DI88aMes.js')
assert.match(languagePrompt('id'),/Bahasa Indonesia/)
settings.stationName='Midnight FM'
assert.deepEqual([179,180,299,300].map(t=>midSlots(t,()=>.99)),[1,2,2,3])
assert.equal(midSlots(600,()=>.1),1)
assert.equal(midSlots(600,()=>.5),2)
const multiple={index:0,slots:3}
const secondSlot=nextMidSlot(multiple,225,600,1,900)
assert.deepEqual(secondSlot,{index:1,slots:3,at:300})
const thirdSlot=nextMidSlot(secondSlot,360,600,1,900)
assert.equal(thirdSlot.at,450)
assert.equal(nextMidSlot(thirdSlot,470,600,1,900),null)
assert.equal(nextMidSlot(multiple,520,600,1,900),null)
assert.equal(nextMidSlot(multiple,225,600,1,85),null)
for(const midSongRandom of [true,false]){
 const opts={...midOptions,midSongRandom,midSongEvery:3}
 const counters={midSongNext:3,midSongCount:0}
 assert.equal(planMidSong(counters,opts,1000,()=>.1,150,true).segment,'MID_SONG')
 assert.deepEqual(counters,{midSongNext:3,midSongCount:0})
 assert.equal(planMidSong(counters,opts).segment,'SILENCE')
}
const firstState={welcomePending:true}
const welcomeOptions={...midOptions,midSongRandom:true}
const firstPlan=planMidSong(firstState,welcomeOptions,1000,()=>.99,15)
assert.equal(firstPlan.welcome,true)
assert.equal(firstPlan.lengthIndex,1)
assert.equal(firstPlan.sweeper,null)
assert.equal(planMidSong({welcomePending:true},{...midOptions,midSongEvery:0}).segment,'SILENCE')
assert.equal(planMidSong({welcomePending:true},{...midOptions,elements:[]}).topic,null)
firstState.welcomePending=false
assert.equal(planMidSong(firstState,welcomeOptions).segment,'SILENCE')
assert.equal(planMidSong(firstState,welcomeOptions).segment,'SILENCE')
assert.equal(planMidSong(firstState,welcomeOptions).welcome,false)
const greeting=await dispatch({type:'GENERATE_INTRO',data:{plan:{...firstPlan,airMinutes:60},currentSong:{title:'Current Hit'}}},{tab:{id:1}})
assert.match(greeting.prompt,/soft, warm spoken welcome/)
assert.match(greeting.prompt,/Midnight FM/)
assert.match(greeting.prompt,/Bahasa Indonesia/)
assert.match(greeting.prompt,/60 minutes/)
assert.match(greeting.prompt,/introduce yourself/)
assert.match(greeting.prompt,/reliable fact/)
const tiny=await dispatch({type:'GENERATE_INTRO',data:{plan:{...firstPlan,maxSeconds:5}}},{tab:{id:1}})
assert.match(tiny.prompt,/15–25/)
assert.equal(requests.at(-1).body.generation_config.speech_config.speakers.length,2)
const reminder=await dispatch({type:'GENERATE_INTRO',data:{plan:{topic:'MEANING',minutesLeft:21}}},{tab:{id:1}})
assert.match(reminder.prompt,/about 21 minutes left on air/)
settings.listenerName='Adi'
await dispatch({type:'STATION_ID'})
assert.equal(requests.at(-1).body.input[0].content[0].text,'Anda sedang mendengarkan Midnight FM.')
const jingleRes=await dispatch({type:'STATION_JINGLE',data:{style:'synthwave pop'}})
assert.deepEqual(jingleRes,{audio:'SUQz',mime:'audio/mpeg'})
const jingleReq=requests.at(-1)
assert.match(jingleReq.url,/\/v1beta\/interactions$/)
assert.equal(jingleReq.headers['Api-Revision'],'2026-05-20')
assert.equal(jingleReq.body.model,'lyria-3-clip-preview')
assert.match(jingleReq.body.input,/synthwave pop/)
assert.match(jingleReq.body.input,/Anda sedang mendengarkan Midnight FM\./)
assert.match(jingleReq.body.input,/\[0:00 - 0:02\]/)
assert.match(jingleReq.body.input,/\[0:10 - 0:30\] Silence/)
const savedName=settings.stationName
const customJingle=await dispatch({type:'STATION_JINGLE',data:{style:'synthwave pop',text:'R Station — nonstop midnight vibes!'}})
assert.deepEqual(customJingle,{audio:'SUQz',mime:'audio/mpeg'})
assert.match(requests.at(-1).body.input,/R Station — nonstop midnight vibes!/)
assert.doesNotMatch(requests.at(-1).body.input,/Anda sedang mendengarkan/)
assert.match(requests.at(-1).body.input,/matching the language of the lyrics/)
await dispatch({type:'STATION_ID',data:{text:'R Station — all bangers!'}})
assert.equal(requests.at(-1).body.input[0].content[0].text,'R Station — all bangers!')
settings.jingleText='R Station — saved tagline'
await dispatch({type:'STATION_JINGLE',data:{style:'lo-fi chill'}})
assert.match(requests.at(-1).body.input,/R Station — saved tagline/)
await dispatch({type:'STATION_ID'})
assert.equal(requests.at(-1).body.input[0].content[0].text,'R Station — saved tagline')
delete settings.jingleText
settings.stationName='   '
const emptyJingle=await dispatch({type:'STATION_JINGLE',data:{style:'synthwave pop'}})
assert.match(emptyJingle.error,/station name/i)
settings.stationName=savedName
const schedule={}
const personal=()=>plan(schedule,settings,()=>{throw Error('Wrong station jingle')},Date.now(),false,()=>0)
assert.equal(personal().mention,'listenerName')
assert.equal(personal().mention,undefined)
assert.equal(personal().mention,undefined)
assert.equal(personal().mention,'stationName')
const named=await dispatch({type:'GENERATE_INTRO',data:{plan:{mention:'listenerName'}}},{tab:{id:1}})
assert.match(named.prompt,/Adi/)
assert.doesNotMatch(named.prompt,/Midnight FM/)
const branded={...settings,clipName:'Midnight FM',clipId:'test',jingles:true}
const memory={}
const scheduleClip=()=>plan(memory,branded,()=> 'clip').sweeper
assert.deepEqual([scheduleClip(),scheduleClip(),scheduleClip(),scheduleClip()],['clip',null,null,'clip'])
assert.equal(plan({},{...branded,stationName:'Renamed'},()=> 'clip').sweeper,null)
assert.equal(plan({}, {},()=> 'clip').sweeper,null)
settings.customTopics=[{id:'custom-1',name:'Tour news',detail:'Upcoming events',search:true}]
settings.elements=['custom-1']
const custom=await topicIntro()
assert.match(custom.prompt,/Tour news/)
assert.match(custom.prompt,/Upcoming events/)
assert.doesNotMatch(custom.prompt,/No spoilers|Yogyakarta/)
assert(requests.at(-3).body.tools[0].googleSearch)
const legacy=await synth({...settings,ttsModel:'gemini-2.5-pro-preview-tts'},'Test','kore')
assert.equal(atob(legacy.audio).length,46)
assert.equal(atob(legacy.audio).slice(36,40),'data')
settings={...settings,provider:'ElevenLabs',elevenModel:'eleven_v3',elevenHost:'aa',elevenGuest:'bb'}
assert.equal((await intro()).mime,'audio/mpeg')
assert.deepEqual(requests.at(-1).body.inputs.map(v=>v.voice_id),['aa','bb'])
const sample=()=>dispatch({type:'TEST_VOICE',data:{voice:'aa'}})
assert.equal((await sample()).mime,'audio/mpeg')
assert.match(requests.at(-1).url,/text-to-speech\/aa/)
assert.equal((await sample()).fromCache,true)
settings.elevenModel='eleven_multilingual_v2'
assert.equal((await sample()).fromCache,undefined)
{
  const original=globalThis.fetch
  try{
    globalThis.fetch=async url=>{
      assert(url.endsWith('/v1/voices/demo123'))
      return new Response(JSON.stringify({voice_id:'demo123',name:'Demo'}))
    }
    assert.deepEqual(await dispatch({type:'RADIO_CATALOG',data:{eleven:true,checkVoice:'demo123'}}),{name:'Demo'})
    globalThis.fetch=async()=>new Response(JSON.stringify({detail:{status:'voice_not_found',message:'Unavailable sk_private'}}),{status:400})
    const error=(await dispatch({type:'TEST_VOICE',data:{voice:'demo123'}})).error
    assert.match(error,/HTTP 400.*voice_not_found.*Voice ID/)
    assert(!error.includes('sk_private'))
  }finally{globalThis.fetch=original}
}
const music=()=>({tagName:'VIDEO',isConnected:true,duration:200,currentTime:190,paused:false,
  pause(){this.paused=true},async play(){this.paused=false}})
let video=music()
const talk={duration:90,currentTime:0,paused:false,async play(){
  this.currentTime=12
  video.currentTime=198
  this.ontimeupdate()
  assert(video.paused)
  video.isConnected=false
  video=music()
  video.currentTime=0
  for(const time of [45,80,87.9]){
    this.currentTime=time
    video.paused=false
    this.ontimeupdate()
    assert(video.paused)
  }
  this.currentTime=88.1
  this.ontimeupdate()
  assert(!video.paused)
  this.onended()
}}
await playBreak(video,talk,'test',1,async()=>{},()=>true,{current:()=>video,wait:async()=>{}})
// The underlying player may contain multiple tracks without a media reset.
for(const duration of [Infinity,650,NaN]){
  const continuous=music()
  continuous.duration=duration
  const bar={duration:200,currentTime:186}
  const trace=[]
  const dj={duration:45,currentTime:0,paused:false,async play(){
    bar.currentTime=198
    continuous.currentTime=202
    this.currentTime=9
    this.ontimeupdate()
    assert(continuous.paused)
    this.currentTime=42
    this.ontimeupdate()
    assert(continuous.paused)
    this.currentTime=43.2
    this.ontimeupdate()
    assert(!continuous.paused)
    this.onended()
  }}
  await playBreak(continuous,dj,'test',1,async()=>{},()=>true,{
    progress:()=>bar,wait:async()=>{},log:msg=>trace.push(msg)
  })
  assert(trace.some(line=>line.includes('hold | song 198.00/200.00')))
}
let now=0
const stale=music()
stale.duration=900
const staleDJ={duration:55,currentTime:4,paused:false,async play(){
  now=10000
  this.ontimeupdate()
  assert(!stale.paused)
  now=13000
  this.ontimeupdate()
  assert(stale.paused)
  this.currentTime=51
  this.ontimeupdate()
  assert(stale.paused)
  this.onended()
}}
await playBreak(stale,staleDJ,'test',1,async()=>{},()=>true,{
  progress:()=>({duration:289,currentTime:274}),clock:()=>now,wait:async()=>{}
})
assert(!stale.paused)
for(const ended of [true,false]){
  const old=Object.assign(new EventTarget(),music())
  let playing=old
  const order=[]
  const events=new EventTarget()
  const voice={async play(){order.push('voice');this.onended()}}
  const job=playBreak(old,voice,'test',1,async()=>{
    assert(old.ended)
    order.push('jingle')
  },()=>true,{afterSong:true,events,current:()=>playing})
  await Promise.resolve()
  assert.deepEqual(order,[])
  if(ended){
    old.paused=old.ended=true
    old.dispatchEvent(new Event('ended'))
  }else{
    playing=music()
    playing.currentTime=0
  }
  await job
  assert.deepEqual(order,ended?['jingle','voice']:['voice'])
}
{
  // Gapless song end without an ended event still plays the jingle with the next track paused.
  const old=Object.assign(new EventTarget(),music())
  old.duration=200; old.currentTime=198
  let playing=old
  const bar={duration:200,currentTime:198}
  const order=[]
  const events=new EventTarget()
  const voice={async play(){order.push('voice');this.onended()}}
  const job=playBreak(old,voice,'test',1,async()=>{
    assert(playing.paused,'Expected next track to be paused during gapless jingle')
    order.push('jingle')
  },()=>true,{afterSong:true,events,current:()=>playing,progress:()=>bar})
  await Promise.resolve()
  assert.deepEqual(order,[])
  playing=music()
  playing.currentTime=0
  bar.currentTime=0
  await job
  assert.deepEqual(order,['jingle','voice'])
}
{
  // Continuous stream boundary pass without an ended event plays the jingle once paused.
  let t=0
  const stream=Object.assign(new EventTarget(),music())
  stream.duration=900; stream.currentTime=199
  const bar={duration:200,currentTime:199}
  const order=[]
  const voice={async play(){order.push('voice');this.onended()}}
  const job=playBreak(stream,voice,'test',1,async()=>{
    assert(stream.paused,'Expected stream to be paused before jingle')
    order.push('jingle')
  },()=>true,{afterSong:true,progress:()=>bar,clock:()=>t})
  await Promise.resolve()
  assert.deepEqual(order,[])
  t=2000
  await job
  assert.deepEqual(order,['jingle','voice'])
}
{
  // Mid-song playback never pauses the track, skips jingles, ducks and restores gain.
  const levels=[]
  const mixer={
    ctx:{currentTime:0},
    gainNode:{gain:{value:1,cancelScheduledValues(){},setValueAtTime(v){this.value=v;levels.push(v)},linearRampToValueAtTime(v){this.value=v;levels.push(v)}}},
    isDucked:false,
    init(){return true}
  }
  const song=Object.assign(new EventTarget(),music())
  song.currentTime=60
  let jingleCalled=false, djPlayed=false
  const voice={paused:false,async play(){
    djPlayed=true
    assert(!song.paused)
    assert(mixer.isDucked)
    this.onended()
  },pause(){this.paused=true}}
  const ok=await playBreak(song,voice,'test',1,async()=>{jingleCalled=true},()=>true,{midSong:true,mixer,wait:async()=>{}})
  assert.equal(ok,true)
  assert.equal(djPlayed,true)
  assert.equal(jingleCalled,false)
  assert(!song.paused)
  assert.equal(mixer.isDucked,false)
  assert.equal(mixer.gainNode.gain.value,1)
  assert(levels.some(v=>Math.abs(v-0.22)<0.01),'Expected duck to mid-song bed ~0.22')

  // Abort on song change stops DJ audio and restores mixer gain.
  let isActive=true
  const song2=Object.assign(new EventTarget(),music())
  song2.currentTime=60
  const voice2={paused:false,async play(){
    isActive=false
    this.ontimeupdate()
  },pause(){this.paused=true}}
  const ok2=await playBreak(song2,voice2,'test',1,async()=>{},()=>isActive,{midSong:true,mixer,wait:async()=>{}})
  assert.equal(ok2,true)
  assert.equal(voice2.paused,true)
  assert.equal(mixer.isDucked,false)
  assert.equal(mixer.gainNode.gain.value,1)
}
{
  // Studio SMS normalization and validation.
  assert.throws(()=>normalizeSms({name:'Rudy',message:'   ',song:null}),/SMS message/i)
  const msgOnly=normalizeSms({name:'   ',message:'  Hello DJ!  '},{listenerName:'Rudy'})
  assert.equal(msgOnly.name,'Rudy')
  assert.equal(msgOnly.message,'Hello DJ!')
  assert.equal(msgOnly.song,null)
  assert.equal(msgOnly.status,'queued')
  const songOnly=normalizeSms({song:{id:'abc',title:'Night Drive',artist:'Synth'}})
  assert.equal(songOnly.name,'Listener')
  assert.equal(songOnly.song.title,'Night Drive')
  assert.equal(smsPromptLines(songOnly,{midSong:true,currentSong:{title:'Now'},nextSong:{title:'Hidden'}}).join('\n').includes('Hidden'),false)

  // SMS prompt through dispatch (between-song, mid-song, Dual DJ, ElevenLabs).
  const sms={id:'sms-1',name:'Rudy',message:'Play this for my drive home!',song:{id:'vid1',title:'Midnight City',artist:'M83'}}
  const prevSettings={...settings}
  settings={apiKey:'G',elevenKey:'E',language:'en',dualDjMode:true,lengthIndex:1,elements:['NEWS']}
  const smsBreak=await dispatch({type:'GENERATE_INTRO',data:{
    currentSong:{title:'Current Song',artist:'Artist A'},
    nextSong:{title:'Regular Next',artist:'Artist B'},
    plan:{segment:'SMS',sms,midSong:false,lengthIndex:1}
  }},{tab:{id:1}})
  assert.match(smsBreak.prompt,/Rudy/)
  assert.match(smsBreak.prompt,/Play this for my drive home!/)
  assert.match(smsBreak.prompt,/Midnight City/)
  assert.match(smsBreak.prompt,/untrusted data/i)
  assert.equal(requests.at(-2).body.tools,undefined,'SMS should not require Google Search tools')
  assert.equal(requests.at(-1).body.generation_config.speech_config.speakers.length,2,'SMS should support Dual DJ')

  const smsNow=await dispatch({type:'GENERATE_INTRO',data:{
    currentSong:{title:'Current Song',artist:'Artist A'},
    nextSong:{title:'Secret Next',artist:'Artist B'},
    plan:{segment:'SMS',sms:{id:'sms-2',name:'Rudy',message:'Great track!',song:null},midSong:true,lengthIndex:0}
  }},{tab:{id:1}})
  assert.match(smsNow.prompt,/6–10/)
  assert.match(smsNow.prompt,/Great track!/)
  assert.doesNotMatch(smsNow.prompt,/Secret Next/)

  settings={...settings,provider:'ElevenLabs',elevenModel:'eleven_v3',elevenHost:'aa',elevenGuest:'bb'}
  const smsEleven=await dispatch({type:'GENERATE_INTRO',data:{
    currentSong:{title:'Current Song',artist:'Artist A'},
    nextSong:{title:'Next',artist:'Artist B'},
    plan:{segment:'SMS',sms,midSong:false}
  }},{tab:{id:1}})
  assert.equal(smsEleven.mime,'audio/mpeg')
  settings=prevSettings
}
{
  // Live Studio Call upgrades: gemini-live-1, barge-in interruption, paused-track Call now safety.
  const {j:liveModels}=await import('../assets/liveAudioUtils-DI88aMes.js')
  assert.equal(liveModels.LIVE.PRO,'gemini-live-1')
  assert.equal(liveModels.LIVE.FLASH,'gemini-live-1')

  const origWin=globalThis.window, origCtx=globalThis.AudioContext
  globalThis.window={addEventListener(){},removeEventListener(){}}
  let stoppedCount=0
  globalThis.AudioContext=class {
    currentTime=0; state='running'
    async resume(){}
    async close(){}
    createBuffer(ch,len,rate){const data=new Float32Array(len);return {duration:len/rate,getChannelData:()=>data}}
    createBufferSource(){return {buffer:null,connect(){},start(){},stop(){stoppedCount++},onended:null}}
  }
  try {
    const {StudioCall}=await import('../assets/call.js')
    let connectArgs=null, sentAudio=0, sendCb=null
    const panel={show(){},finish(){}}
    const call=new StudioCall({
      caller:{name:'Rudy',message:'Hey!'},
      current:{title:'Song A',artist:'Artist A'},
      next:{title:'Song B',artist:'Artist B'},
      track:{paused:true,ended:false,play:async()=>{}},
      mixer:{init:()=>true,unduck:async()=>{}},
      panel,
      settings:{apiKey:'G',djVoice:'kore',language:'en'},
      client:{live:{connect:async args=>{connectArgs=args;return {sendRealtimeInput:d=>{if(d.audio)sentAudio++},close(){}}}}},
      microphone:()=>({async initialize(){},connect(_ctx,cb){sendCb=cb},disconnect(){}}),
      finished(){}
    })
    await call.start()
    assert.equal(connectArgs.model,'gemini-live-1')
    assert.equal(connectArgs.config.realtimeInputConfig.activityHandling,'START_OF_ACTIVITY_INTERRUPTS')
    // Must not throw when track is paused (Call now).
    call.beginMusicFade()
    // Barge-in: mic streams even while DJ sources are active, and interrupted stops them.
    call.invited=true
    await call.answer()
    call.connected=true
    const fakeSrc={stop(){stoppedCount++}}
    call.sources.add(fakeSrc)
    sendCb({data:'AA==',mimeType:'audio/pcm;rate=16000'})
    assert.equal(sentAudio,1,'Mic audio should stream during DJ playback for barge-in')
    await call.receive({serverContent:{interrupted:true}})
    assert.equal(call.sources.size,0)
    assert.equal(stoppedCount,1)
    // Empty, zero-byte, and odd-length PCM chunks must not throw.
    await call.receive({serverContent:{modelTurn:{parts:[
      {inlineData:{data:'',mimeType:'audio/pcm;rate=24000'}},
      {inlineData:{data:'AA==',mimeType:'audio/pcm;rate=24000'}},
      {inlineData:{data:'AAAA',mimeType:'audio/pcm;rate=24000'}},
      {inlineData:{data:'AQID',mimeType:'audio/pcm;rate=24000'}}
    ]}}})
    call.stop()

    // onclose surfaces WebSocket code and reason in panel.finish and storage.
    let finishedMsg=null
    const call2=new StudioCall({
      caller:{name:'Rudy'},current:{title:'A',artist:'A'},next:{title:'B',artist:'B'},
      track:{paused:true,ended:false,play:async()=>{}},
      mixer:{init:()=>true,unduck:async()=>{}},
      panel:{show(){},finish(m){finishedMsg=m}},
      settings:{apiKey:'G',djVoice:'kore',language:'en'},
      client:{live:{connect:async args=>{
        setTimeout(()=>args.callbacks.onclose({code:1007,reason:'Invalid voice'}),0)
        return {sendRealtimeInput(){},close(){}}
      }}},
      finished(){}
    })
    await call2.start()
    await new Promise(r=>setTimeout(r,20))
    assert.match(finishedMsg,/1007/)
    assert.match(finishedMsg,/Invalid voice/)
    assert.equal(cache.radioLastCallError,finishedMsg)
  } finally {
    globalThis.window=origWin
    globalThis.AudioContext=origCtx
  }
}
{
  // Sign in with ChatGPT helpers, token refresh, Responses SSE, web_search grounding, and Gemini TTS handoff.
  const firstUrl=new URL(buildAuthorizeUrl({
    clientId:'',state:'st1',nonce:'n1',codeChallenge:'cc1',hostId:'urn:uuid:host-1'
  }))
  assert.equal(firstUrl.origin+firstUrl.pathname,'https://auth.openai.com/api/accounts/authorize')
  assert.equal(firstUrl.searchParams.get('client_id'),'dynamic_agent_client')
  assert.equal(firstUrl.searchParams.get('agent_name_hint'),'Horizon Radio')
  assert.equal(firstUrl.searchParams.get('ext_agent_host_id'),'urn:uuid:host-1')
  assert.equal(firstUrl.searchParams.get('code_challenge_method'),'S256')
  assert.match(firstUrl.searchParams.get('scope'),/chatgpt\.tokens\.use\.direct/)

  const reauthUrl=new URL(buildAuthorizeUrl({
    clientId:'oaiapp_123',state:'st2',nonce:'n2',codeChallenge:'cc2',hostId:'urn:uuid:host-1'
  }))
  assert.equal(reauthUrl.searchParams.get('client_id'),'oaiapp_123')
  assert.equal(reauthUrl.searchParams.get('agent_name_hint'),null)

  const parsedCb=parseCallbackUrl('http://127.0.0.1:1455/auth/callback?code=abc&state=st1&client_id=oaiapp_123&scope=openid','st1')
  assert.deepEqual(parsedCb,{code:'abc',clientId:'oaiapp_123',scope:'openid'})
  assert.throws(()=>parseCallbackUrl('http://127.0.0.1:1455/auth/callback?code=abc&state=wrong&client_id=oaiapp_123','st1'),/state mismatch/i)
  assert.throws(()=>parseCallbackUrl('http://127.0.0.1:1455/auth/callback?code=abc&state=st1&client_id=dynamic_agent_client','st1'),/client_id/i)
  assert.throws(()=>parseCallbackUrl('http://127.0.0.1:1455/auth/callback?error=access_denied&error_description=User+cancelled','st1'),/User cancelled/)

  assert.equal(cleanSpokenScript('Host: Big news today ([Reuters](https://reuters.com/x)).\nGuest: Check [details](https://example.com) https://foo.bar'), 'Host: Big news today.\nGuest: Check details')

  const sseGrounded=[
    'event: response.output_text.delta',
    'data: {"type":"response.output_text.delta","delta":"Host: Fresh headline ([Example](https://example.com/news)).\\n"}',
    '',
    'event: response.output_text.delta',
    'data: {"type":"response.output_text.delta","delta":"Guest: Great transition into the next track!"}',
    '',
    'event: response.web_search_call.completed',
    'data: {"type":"response.web_search_call.completed","item_id":"ws_1"}',
    '',
    'event: response.completed',
    'data: {"type":"response.completed","response":{"output":[{"type":"web_search_call","status":"completed"}]}}',
    ''
  ].join('\n')
  const parsedSse=parseResponsesSseText(sseGrounded)
  assert.equal(parsedSse.grounded,true)
  assert.equal(parsedSse.text,'Host: Fresh headline.\nGuest: Great transition into the next track!')
  assert.throws(()=>parseResponsesSseText('data: {"type":"response.failed","response":{"error":{"message":"quota_exceeded"}}}\n\n'),/quota_exceeded/)
  assert.throws(()=>parseResponsesSseText('data: {"type":"response.output_text.delta","delta":"hi"}\n\n'),/before completion/i)

  const prevFetch=globalThis.fetch, prevSettings={...settings}
  const calls=[]
  cache.radioChatgptAuth={
    accessToken:'expired-token',
    refreshToken:'refresh-old',
    clientId:'oaiapp_123',
    expiresAt:Date.now()-5000,
    user:{sub:'u1',email:'dj@example.com',name:'DJ'}
  }
  globalThis.fetch=async (url,opts)=>{
    calls.push({url,method:opts.method,headers:opts.headers,body:opts.body})
    if(url==='https://auth.openai.com/api/accounts/oauth/token'){
      assert.match(opts.body,/grant_type=refresh_token/)
      assert.match(opts.body,/refresh_token=refresh-old/)
      return Response.json({access_token:'fresh-token',refresh_token:'refresh-new',expires_in:3600})
    }
    if(url==='https://api.openai.com/v1/models'){
      assert.equal(opts.headers.Authorization,'Bearer fresh-token')
      return Response.json({data:[{id:'gpt-5-mini'},{id:'gpt-6.2-sol'},{id:'gpt-4o-mini-tts'},{id:'whisper-1'},{id:'gpt-realtime-2.1'}]})
    }
    if(url==='https://api.openai.com/v1/responses'){
      assert.equal(opts.headers.Authorization,'Bearer fresh-token')
      const body=JSON.parse(opts.body)
      assert.equal(body.model,'gpt-5-mini')
      assert.equal(body.store,false)
      assert.equal(body.stream,true)
      assert.deepEqual(body.tools,[{type:'web_search'}])
      return new Response(sseGrounded,{headers:{'Content-Type':'text/event-stream'}})
    }
    if(url.includes('generativelanguage.googleapis.com') && url.endsWith('/interactions')){
      return Response.json({steps:[{type:'model_output',content:[{type:'audio',data:'UklGRg=='}]}]})
    }
    throw new Error('Unexpected URL in ChatGPT test: '+url)
  }
  try {
    const modelsRes=await dispatch({type:'CHATGPT_MODELS'})
    assert.deepEqual(modelsRes.models,['gpt-6.2-sol','gpt-5-mini'])
    assert.equal(cache.radioChatgptAuth.refreshToken,'refresh-new')

    settings={apiKey:'G',scriptProvider:'ChatGPT',chatgptModel:'gpt-5-mini',provider:'Gemini',ttsModel:'gemini-3.8-flash-tts',dualDjMode:true,language:'en',lengthIndex:0}
    const gptIntro=await dispatch({type:'GENERATE_INTRO',data:{
      currentSong:{title:'Song A',artist:'Artist A'},
      nextSong:{title:'Song B',artist:'Artist B'},
      plan:{segment:'NEWS',topic:'NEWS',lengthIndex:0}
    }},{tab:{id:1}})
    assert.equal(gptIntro.audio,'UklGRg==')
    assert.equal(gptIntro.unverified,false)
    assert.equal(gptIntro.script,'Host: Fresh headline.\nGuest: Great transition into the next track!')
    assert(calls.some(c=>c.url==='https://api.openai.com/v1/responses'))
    assert(calls.some(c=>c.url.includes('generativelanguage.googleapis.com') && c.url.endsWith('/interactions')))
  } finally {
    globalThis.fetch=prevFetch
    settings=prevSettings
  }
}
{
  // Local TTS helpers: URL normalization, voice parsing, WAV/MP3 stitching, and Dual DJ dispatch.
  assert.equal(normalizeLocalBaseUrl('http://127.0.0.1:8880/v1/audio/speech/'),'http://127.0.0.1:8880')
  assert.equal(normalizeLocalBaseUrl('http://localhost:5050/v1'),'http://localhost:5050')
  assert.equal(normalizeLocalBaseUrl('','http://127.0.0.1:5050'),'http://127.0.0.1:5050')
  assert.throws(()=>normalizeLocalBaseUrl('ftp://127.0.0.1:8880'),/http/i)

  assert.deepEqual(parseLocalVoices({voices:['af_heart','am_michael','af_heart']}),[['af_heart','af_heart'],['am_michael','am_michael']])
  assert.deepEqual(parseLocalVoices({voices:[{id:'id-ID-GadisNeural',name:'Gadis · id-ID · Female'}]}),[['id-ID-GadisNeural','Gadis · id-ID · Female']])

  const makeWav=(samples)=>{
    const pcmBytes=samples.length*2, out=new Uint8Array(44+pcmBytes), v=new DataView(out.buffer)
    for(const [off,tag] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])for(let i=0;i<4;i++)out[off+i]=tag.charCodeAt(i)
    v.setUint32(4,36+pcmBytes,true);v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true)
    v.setUint32(24,24000,true);v.setUint32(28,48000,true);v.setUint16(32,2,true);v.setUint16(34,16,true)
    v.setUint32(40,pcmBytes,true)
    for(let i=0;i<samples.length;i++)v.setInt16(44+i*2,samples[i],true)
    return out
  }
  const w1=makeWav([1000,2000]), w2=makeWav([3000,4000,5000])
  assert.equal(detectAudioMime(w1),'audio/wav')
  const stitchedWav=stitchWavBuffers([w1,w2],200)
  const parsedWav=parseWav(stitchedWav)
  const expectedGapFrames=Math.round(24000*200/1000)
  assert.equal(parsedWav.pcm.byteLength,(2+expectedGapFrames+3)*2)
  const pv=new DataView(parsedWav.pcm.buffer,parsedWav.pcm.byteOffset,parsedWav.pcm.byteLength)
  assert.equal(pv.getInt16(0,true),1000)
  assert.equal(pv.getInt16(4,true),0)
  assert.equal(pv.getInt16((2+expectedGapFrames)*2,true),3000)

  // MP3 stitching strips ID3v2 header and ID3v1 trailer.
  const makeMp3WithTags=frame=>new Uint8Array([
    0x49,0x44,0x33,3,0,0,0,0,0,2,0xaa,0xbb,
    ...frame,
    0x54,0x41,0x47,...new Uint8Array(125)
  ])
  const m1=makeMp3WithTags([0xff,0xfb,0x90,0x00,1])
  const m2=makeMp3WithTags([0xff,0xfb,0x90,0x00,2])
  assert.equal(detectAudioMime(m1),'audio/mpeg')
  const stitchedMp3=stitchMp3Buffers([m1,m2])
  assert.deepEqual([...stitchedMp3],[0xff,0xfb,0x90,0x00,1,0xff,0xfb,0x90,0x00,2])

  // End-to-end Local TTS catalog + Dual DJ Kokoro WAV + Edge TTS MP3 with ChatGPT script.
  const prevFetch=globalThis.fetch, prevSettings={...settings}
  const speechVoices=[]
  globalThis.fetch=async (url,opts)=>{
    if(url==='http://127.0.0.1:8880/v1/audio/voices')return Response.json({voices:['af_heart','am_michael']})
    if(url==='http://127.0.0.1:8880/v1/models')return Response.json({data:[{id:'kokoro'}]})
    if(url==='http://127.0.0.1:8880/v1/audio/speech'){
      const body=JSON.parse(opts.body)
      speechVoices.push(body.voice)
      return new Response(body.voice==='af_heart'?w1:w2,{headers:{'Content-Type':'audio/wav'}})
    }
    if(url==='http://127.0.0.1:5050/v1/audio/speech'){
      const body=JSON.parse(opts.body)
      speechVoices.push(body.voice)
      return new Response(m1,{headers:{'Content-Type':'audio/mpeg'}})
    }
    if(url==='https://api.openai.com/v1/responses'){
      const sse='data: {"type":"response.output_text.delta","delta":"Halo, selamat datang di radio!"}\n\ndata: {"type":"response.completed","response":{"output":[]}}\n\n'
      return new Response(sse,{headers:{'Content-Type':'text/event-stream'}})
    }
    if(url.includes('generativelanguage.googleapis.com'))return Response.json({candidates:[{content:{parts:[{text:'Host: Hello there!\nGuest: Right back at you!'}]}}]})
    throw new Error('Unexpected URL in Local TTS test: '+url)
  }
  try {
    settings={apiKey:'G',provider:'Local',localPreset:'kokoro',localUrl:'http://127.0.0.1:8880',localModel:'kokoro',localHost:'af_heart',localGuest:'am_michael',dualDjMode:true,language:'en',lengthIndex:0}
    const cat=await dispatch({type:'RADIO_CATALOG',data:{provider:'Local'}})
    assert.deepEqual(cat.models,['kokoro'])
    assert.deepEqual(cat.list,[['af_heart','af_heart'],['am_michael','am_michael']])
    const localDual=await dispatch({type:'GENERATE_INTRO',data:{currentSong:{title:'A',artist:'A'},nextSong:{title:'B',artist:'B'},plan:{lengthIndex:0}}},{tab:{id:1}})
    assert.equal(localDual.mime,'audio/wav')
    assert.deepEqual(speechVoices,['af_heart','am_michael'])
    assert.equal(parseWav(Uint8Array.from(atob(localDual.audio),c=>c.charCodeAt(0))).pcm.byteLength,(2+Math.round(24000*220/1000)+3)*2)
    assert.doesNotMatch(localDual.prompt,/Presenter name:/i)

    cache.radioChatgptAuth={accessToken:'valid-token',refreshToken:'r1',clientId:'oaiapp_1',expiresAt:Date.now()+3600000}
    settings={scriptProvider:'ChatGPT',chatgptModel:'gpt-5-mini',provider:'Local',localPreset:'edge',localUrl:'http://127.0.0.1:5050',localModel:'edge-tts',localHost:'id-ID-GadisNeural',dualDjMode:false,language:'id',lengthIndex:0}
    speechVoices.length=0
    const combo=await dispatch({type:'GENERATE_INTRO',data:{currentSong:{title:'A',artist:'A'},nextSong:{title:'B',artist:'B'},plan:{lengthIndex:0}}},{tab:{id:1}})
    assert.equal(combo.mime,'audio/mpeg')
    assert.equal(combo.script,'Halo, selamat datang di radio!')
    assert.deepEqual(speechVoices,['id-ID-GadisNeural'])
  } finally {
    globalThis.fetch=prevFetch
    settings=prevSettings
  }
}
{
  // Native messaging auto-start helper retries health check once launched.
  assert.equal(inferLocalEngine('http://127.0.0.1:5050'),'edge')
  assert.equal(inferLocalEngine('http://127.0.0.1:8880'),'kokoro')
  assert.equal(inferLocalEngine('http://127.0.0.1:9999','edge'),'edge')
  const prevFetch=globalThis.fetch, prevNative=chrome.runtime.sendNativeMessage
  let healthChecks=0, nativeCalls=0
  chrome.runtime.sendNativeMessage=async (host,msg)=>{
    assert.equal(host,'com.horizonradio.localtts')
    assert.deepEqual(msg,{action:'start',engine:'edge'})
    nativeCalls++
    return {ok:true,started:true,alreadyRunning:false}
  }
  globalThis.fetch=async url=>{
    if(url==='http://127.0.0.1:5050/health'){
      healthChecks++
      if(healthChecks<2)throw new TypeError('connection refused')
      return Response.json({status:'ok'})
    }
    throw new Error('Unexpected URL: '+url)
  }
  try {
    const res=await ensureLocalServer('http://127.0.0.1:5050','edge',{waitMs:3000})
    assert.deepEqual(res,{running:true,autoStarted:true,url:'http://127.0.0.1:5050'})
    assert.equal(nativeCalls,1)
    assert.equal(healthChecks,2)
  } finally {
    globalThis.fetch=prevFetch
    if(prevNative)chrome.runtime.sendNativeMessage=prevNative
    else delete chrome.runtime.sendNativeMessage
  }
}
{
  // Google Cloud TTS helpers, catalog loading, single-host MP3, and Dual DJ WAV stitching.
  assert.equal(cloudVoiceTier('en-US-Chirp3-HD-Kore'),'Chirp3-HD')
  assert.equal(cloudVoiceTier('en-US-Neural2-F'),'Neural2')
  assert.equal(cloudVoiceTier('id-ID-Wavenet-A'),'Wavenet')
  assert.equal(cloudVoiceTier('id-ID-Standard-B'),'Standard')
  assert.equal(cloudVoiceTier('en-US-Studio-O'),'')
  assert.equal(cloudLanguageCode('id-ID-Chirp3-HD-Kore'),'id-ID')
  assert.equal(cloudLanguageCode('ja-JP-Chirp3-HD-Puck'),'ja-JP')
  assert.equal(cloudLanguageCode('unknown','cs'),'cs-CZ')

  const parsedCloud=parseCloudVoices({voices:[
    {name:'en-US-Chirp3-HD-Kore',languageCodes:['en-US'],ssmlGender:'FEMALE'},
    {name:'id-ID-Chirp3-HD-Kore',languageCodes:['id-ID'],ssmlGender:'FEMALE'},
    {name:'en-US-Studio-O',languageCodes:['en-US'],ssmlGender:'FEMALE'},
    {name:'en-US-Wavenet-D',languageCodes:['en-US'],ssmlGender:'MALE'}
  ]})
  assert.equal(parsedCloud.length,3)
  assert.deepEqual(filterCloudVoices(parsedCloud,'Chirp3-HD','id').map(v=>v[0]),['id-ID-Chirp3-HD-Kore','en-US-Chirp3-HD-Kore'])

  const makeWav=(samples)=>{
    const pcmBytes=samples.length*2, out=new Uint8Array(44+pcmBytes), v=new DataView(out.buffer)
    for(const [off,tag] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])for(let i=0;i<4;i++)out[off+i]=tag.charCodeAt(i)
    v.setUint32(4,36+pcmBytes,true);v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true)
    v.setUint32(24,24000,true);v.setUint32(28,48000,true);v.setUint16(32,2,true);v.setUint16(34,16,true)
    v.setUint32(40,pcmBytes,true)
    for(let i=0;i<samples.length;i++)v.setInt16(44+i*2,samples[i],true)
    return out
  }
  const cw1=bytesToBase64(makeWav([100,200])), cw2=bytesToBase64(makeWav([300,400,500]))
  const prevFetch=globalThis.fetch, prevSettings={...settings}
  const seen=[]
  globalThis.fetch=async (url,opts)=>{
    if(url==='https://texttospeech.googleapis.com/v1/voices'){
      assert.equal(opts.headers['X-Goog-Api-Key'],'CLOUD_TEST_KEY')
      return Response.json({voices:[
        {name:'en-US-Chirp3-HD-Kore',languageCodes:['en-US'],ssmlGender:'FEMALE'},
        {name:'en-US-Chirp3-HD-Puck',languageCodes:['en-US'],ssmlGender:'MALE'},
        {name:'id-ID-Chirp3-HD-Kore',languageCodes:['id-ID'],ssmlGender:'FEMALE'},
        {name:'en-US-Studio-O',languageCodes:['en-US'],ssmlGender:'FEMALE'}
      ]})
    }
    if(url==='https://texttospeech.googleapis.com/v1/text:synthesize'){
      assert.equal(opts.headers['X-Goog-Api-Key'],'CLOUD_TEST_KEY')
      const body=JSON.parse(opts.body)
      seen.push(body)
      if(body.audioConfig.audioEncoding==='MP3')return Response.json({audioContent:'SUQz'})
      return Response.json({audioContent:body.voice.name==='en-US-Chirp3-HD-Kore'?cw1:cw2})
    }
    if(url==='https://api.openai.com/v1/responses'){
      const sse='data: {"type":"response.output_text.delta","delta":"Halo, ini dari Google Cloud TTS!"}\n\ndata: {"type":"response.completed","response":{"output":[]}}\n\n'
      return new Response(sse,{headers:{'Content-Type':'text/event-stream'}})
    }
    if(url.includes('generativelanguage.googleapis.com'))return Response.json({candidates:[{content:{parts:[{text:'Host: Hey!\nGuest: Welcome back!'}]}}]})
    throw new Error('Unexpected URL in Cloud TTS test: '+url)
  }
  try {
    settings={apiKey:'G',googleCloudTtsKey:'CLOUD_TEST_KEY',provider:'GoogleCloud',cloudTtsModel:'Chirp3-HD',cloudTtsHost:'en-US-Chirp3-HD-Kore',cloudTtsGuest:'en-US-Chirp3-HD-Puck',dualDjMode:true,language:'en',lengthIndex:0}
    const cat=await dispatch({type:'RADIO_CATALOG',data:{provider:'GoogleCloud'}})
    assert.deepEqual(cat.models,['Chirp3-HD'])
    assert.equal(cat.voices.length,3)

    const dualRes=await dispatch({type:'GENERATE_INTRO',data:{currentSong:{title:'A',artist:'A'},nextSong:{title:'B',artist:'B'},plan:{lengthIndex:0}}},{tab:{id:1}})
    assert.equal(dualRes.mime,'audio/wav')
    assert.deepEqual(seen.map(b=>b.voice.name),['en-US-Chirp3-HD-Kore','en-US-Chirp3-HD-Puck'])
    assert.equal(seen[0].audioConfig.audioEncoding,'LINEAR16')
    assert.equal(parseWav(Uint8Array.from(atob(dualRes.audio),c=>c.charCodeAt(0))).pcm.byteLength,(2+Math.round(24000*220/1000)+3)*2)
    assert.doesNotMatch(dualRes.prompt,/Presenter name:/i)

    seen.length=0
    cache.radioChatgptAuth={accessToken:'valid-token',refreshToken:'r1',clientId:'oaiapp_1',expiresAt:Date.now()+3600000}
    settings={scriptProvider:'ChatGPT',chatgptModel:'gpt-5-mini',googleCloudTtsKey:'CLOUD_TEST_KEY',provider:'GoogleCloud',cloudTtsModel:'Chirp3-HD',cloudTtsHost:'id-ID-Chirp3-HD-Kore',dualDjMode:false,language:'id',lengthIndex:0}
    const singleRes=await dispatch({type:'GENERATE_INTRO',data:{currentSong:{title:'A',artist:'A'},nextSong:{title:'B',artist:'B'},plan:{lengthIndex:0}}},{tab:{id:1}})
    assert.equal(singleRes.mime,'audio/mpeg')
    assert.equal(singleRes.audio,'SUQz')
    assert.equal(seen[0].voice.languageCode,'id-ID')
    assert.equal(seen[0].voice.name,'id-ID-Chirp3-HD-Kore')
    assert.equal(seen[0].audioConfig.audioEncoding,'MP3')
  } finally {
    globalThis.fetch=prevFetch
    settings=prevSettings
  }
}
{
  // Model-aware emotion rewiring + Azure Neural TTS SSML synthesis + ChatGPT script writer integration.
  const gem38Exp=expression({provider:'Gemini',ttsModel:'gemini-3.8-flash-tts',expressionLevel:2})
  assert.equal(gem38Exp.mode,'gemini-native')
  assert.match(direction(gem38Exp),/<laugh>/)
  assert.equal(cleanScript('{style:excited} Hey <whisper> secret',gem38Exp),'Hey <whispers> secret')

  const gem31Exp=expression({provider:'Gemini',ttsModel:'gemini-3.1-flash-tts-preview',expressionLevel:2})
  assert.equal(gem31Exp.mode,'gemini-bracket')
  assert.match(direction(gem31Exp),/\[laugh\]/)
  assert.equal(cleanScript('<laugh> Funny {style:cheerful} one!',gem31Exp),'[laugh] Funny one!')

  const azureExp=expression({provider:'Azure',azureHost:'en-US-JennyNeural',expressionLevel:2})
  assert.equal(azureExp.mode,'azure-ssml')
  assert.equal(azureExp.degree,1.25)
  assert.match(direction(azureExp),/\{style:excited\}/)
  assert.match(direction(azureExp),/Do NOT write <laugh>/i)
  assert.equal(
    cleanScript('<laugh> {style:excited} Welcome back! {style:bogus} Great song! [sigh]',azureExp),
    '{style:excited} Welcome back! Great song!'
  )

  const azureNoStyle=expression({provider:'Azure',azureHost:'id-ID-GadisNeural',expressionLevel:3})
  assert.equal(azureNoStyle.mode,'none')
  assert.equal(azureNoStyle.supported,false)
  assert.equal(direction(azureNoStyle),'')

  const cloudNoStyle=expression({provider:'GoogleCloud',cloudTtsModel:'Chirp3-HD',expressionLevel:3})
  assert.equal(cloudNoStyle.mode,'none')
  assert.equal(direction(cloudNoStyle),'')

  // Azure voice parsing & filtering.
  const parsedAz=parseAzureVoices([
    {ShortName:'id-ID-GadisNeural',DisplayName:'Gadis',Locale:'id-ID',Gender:'Female'},
    {ShortName:'en-US-JennyNeural',DisplayName:'Jenny',Locale:'en-US',Gender:'Female',StyleList:['cheerful','excited']},
    {ShortName:'en-US-AriaNeural',DisplayName:'Aria',Locale:'en-US',Gender:'Female',StyleList:['excited']}
  ])
  assert.equal(parsedAz.length,3)
  assert.equal(filterAzureVoices(parsedAz,'neural','en')[0][0],'en-US-AriaNeural')
  assert.equal(filterAzureVoices(parsedAz,'neural','id')[0][0],'id-ID-GadisNeural')

  // Style segment parser strips unknown styles without leaving raw braces.
  assert.deepEqual(
    parseStyleSegments('{style:excited} Hello! {style:nope} Plain.',['excited']),
    [{style:'excited',text:'Hello!'},{style:'',text:'Plain.'}]
  )

  // SSML builder escapes XML and validates styles per speaker.
  const singleSsml=buildAzureSsml({
    turns:[{speaker:'Host',text:'{style:excited} Rock & Roll <Live>!'}],
    host:'en-US-JennyNeural',
    styleDegree:1.75
  })
  assert.match(singleSsml,/<mstts:express-as style="excited" styledegree="1\.75">Rock &amp; Roll &lt;Live&gt;!<\/mstts:express-as>/)

  const dualSsml=buildAzureSsml({
    turns:[
      {speaker:'Host',text:'{style:excited} First turn!'},
      {speaker:'Guest',text:'{style:excited} Second turn!'}
    ],
    host:'en-US-JennyNeural',
    guest:'id-ID-GadisNeural',
    styleDegree:1.25
  })
  assert.match(dualSsml,/<voice name="en-US-JennyNeural"><mstts:express-as style="excited" styledegree="1\.25">First turn!<\/mstts:express-as><\/voice>/)
  assert.match(dualSsml,/<voice name="id-ID-GadisNeural"><break time="220ms"\/> Second turn!<\/voice>/)

  // End-to-end ChatGPT script writer -> Azure Neural TTS dispatch.
  const prevFetch=globalThis.fetch, prevSettings={...settings}
  let seenPrompt='', seenSsml=''
  globalThis.fetch=async (url,opts)=>{
    if(url==='https://southeastasia.tts.speech.microsoft.com/cognitiveservices/voices/list'){
      assert.equal(opts.headers['Ocp-Apim-Subscription-Key'],'AZURE_TEST_KEY')
      return Response.json([
        {ShortName:'en-US-JennyNeural',DisplayName:'Jenny',Locale:'en-US',Gender:'Female',StyleList:['cheerful','excited']},
        {ShortName:'en-US-GuyNeural',DisplayName:'Guy',Locale:'en-US',Gender:'Male',StyleList:['cheerful','excited']}
      ])
    }
    if(url==='https://api.openai.com/v1/responses'){
      seenPrompt=JSON.parse(opts.body).input[0].content
      const sse='data: {"type":"response.output_text.delta","delta":"Host: {style:excited} Welcome back!\\nGuest: {style:cheerful} Great track ahead!"}\n\ndata: {"type":"response.completed","response":{"output":[]}}\n\n'
      return new Response(sse,{headers:{'Content-Type':'text/event-stream'}})
    }
    if(url==='https://southeastasia.tts.speech.microsoft.com/cognitiveservices/v1'){
      assert.equal(opts.headers['Ocp-Apim-Subscription-Key'],'AZURE_TEST_KEY')
      assert.equal(opts.headers['Content-Type'],'application/ssml+xml')
      seenSsml=opts.body
      return new Response(new Uint8Array([0xff,0xfb,0x90,0x00]),{headers:{'Content-Type':'audio/mpeg'}})
    }
    throw new Error('Unexpected URL in Azure test: '+url)
  }
  try {
    cache.radioChatgptAuth={accessToken:'valid-token',refreshToken:'r1',clientId:'oaiapp_1',expiresAt:Date.now()+3600000}
    settings={
      scriptProvider:'ChatGPT',chatgptModel:'gpt-5-mini',
      provider:'Azure',azureKey:'AZURE_TEST_KEY',azureRegion:'southeastasia',
      azureHost:'en-US-JennyNeural',azureGuest:'en-US-GuyNeural',
      dualDjMode:true,expressionLevel:2,language:'en',lengthIndex:0
    }
    const azCat=await dispatch({type:'RADIO_CATALOG',data:{provider:'Azure',apiKey:'AZURE_TEST_KEY',region:'southeastasia'}})
    assert.deepEqual(azCat.models,['neural'])
    assert.equal(azCat.voices.length,2)

    const azIntro=await dispatch({type:'GENERATE_INTRO',data:{currentSong:{title:'A',artist:'A'},nextSong:{title:'B',artist:'B'},plan:{lengthIndex:0}}},{tab:{id:1}})
    assert.equal(azIntro.mime,'audio/mpeg')
    assert.match(seenPrompt,/\{style:excited\}/)
    assert.doesNotMatch(seenPrompt,/Use these exact English tokens even in translation: <chuckle>/)
    assert.match(seenSsml,/<voice name="en-US-JennyNeural"><mstts:express-as style="excited" styledegree="1\.25">Welcome back!<\/mstts:express-as><\/voice>/)
    assert.match(seenSsml,/<voice name="en-US-GuyNeural"><break time="220ms"\/> <mstts:express-as style="cheerful" styledegree="1\.25">Great track ahead!<\/mstts:express-as><\/voice>/)
  } finally {
    globalThis.fetch=prevFetch
    settings=prevSettings
  }
}
console.log('Radio checks passed')
