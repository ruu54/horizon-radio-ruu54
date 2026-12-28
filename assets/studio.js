import {selectTopic} from './schedule.js'
export {recordBreak} from './schedule.js'
export const lengths = [
  ['Short', '6–10', '15–24', 'One quick handoff.'],
  ['Medium', '15–25', '38–60', 'Develop one thought before the handoff.'],
  ['Long', '35–50', '85–120', 'Build a small story with a payoff.'],
  ['Deep conversation', '60–90', '150–210', 'Explore two perspectives, ask a question and respond thoughtfully.']
]
export const topics = {
  JOKE: 'Jokes', MEANING: 'Song meanings', TRIVIA: 'Artist fun facts',
  PRODUCTION: 'Production details', MOOD: 'Mood & atmosphere',
  QUEUE_PREVIEW: 'Queue previews', HISTORY: 'Music history', QUESTION: 'Listener questions',
  WEATHER: 'Weather', NEWS: 'News'
}
export const defaults = ['MEANING','TRIVIA','MOOD','PRODUCTION']
export const songTopics = ['MEANING','TRIVIA','PRODUCTION','MOOD','HISTORY']
export const topicNames=s=>({...topics,...Object.fromEntries((s.customTopics || []).map(t=>[t.id,t.name]))})
// Prefer the old weather location on upgrade. An explicit clear stays empty.
export const region=s=>s.location ?? (s.city || s.newsCity || s.newsCountry || '')
export const newsArea=s=>['Local','National'].includes(s.newsScope)?region(s).trim():''
export function newsBrief(s) {
  const area=newsArea(s)
  return [
    'Report a recent, verified story. Coverage: '+(s.newsScope || 'Any region')+(area?(s.newsScope==='National'?' in the country containing ':' in ')+area:'')+'.',
    area && 'Numeric pairs are latitude, longitude. Resolve the place before searching. Never read coordinates aloud.',
    s.newsBeats?.length?'Choose only from these subjects: '+s.newsBeats.join(', '):'General news unless specified below.',
    s.newsBrief,
    'If no matching story is verified, skip news. Never substitute an unrelated headline.'
  ].filter(Boolean).join('\n')
}
export const styles = {
  STANDARD:'A confident radio presenter with bright, concise links and a welcoming tone.',
  CHILL:'An unhurried late-night companion. Use intimate observations and gentle transitions.',
  TECHNICAL:'A curious record collector. Explain musical details in plain language.',
  MINIMAL:'Keep the focus on titles and artists. Use spare, direct phrasing.',
  ASMR:'Whisper softly with short phrases, gentle imagery and space to breathe.',
  CUSTOM:'Build a unique host from your instructions below.',
  DRUNK:'A playful, chaotic host with comic tangents and spontaneous self-corrections.'
}
export const voices = Object.fromEntries(
  'Achernar:Soft Achird:Friendly Algenib:Gravelly Algieba:Smooth Alnilam:Firm Aoede:Breezy Autonoe:Bright Callirrhoe:Easy-going Charon:Informative Despina:Smooth Enceladus:Breathy Erinome:Clear Fenrir:Excitable Gacrux:Mature Iapetus:Clear Kore:Firm Laomedeia:Upbeat Leda:Youthful Orus:Firm Puck:Upbeat Pulcherrima:Forward Rasalgethi:Informative Sadachbia:Lively Sadaltager:Knowledgeable Schedar:Even Sulafat:Warm Umbriel:Easy-going Vindemiatrix:Gentle Zephyr:Bright Zubenelgenubi:Casual'
    .split(' ').map(pair => {
      const [name,tone] = pair.split(':')
      return [name.toLowerCase(), {name,tone}]
    }))
export const scripts = ['gemini-3.8-flash','gemini-3.5-flash-lite','gemini-3.1-flash-lite','gemini-3.6-flash','gemini-2.5-flash','gemini-2.5-pro']
export const chatgptScripts = ['gpt-5-mini','gpt-5-nano','gpt-5','gpt-6.2-sol']
export const speech = ['gemini-3.8-flash-tts','gemini-3.8-flash-lite-tts','gemini-3.1-flash-tts-preview','gemini-2.5-flash-preview-tts','gemini-2.5-pro-preview-tts']
export const elevenModels = ['eleven_multilingual_v2','eleven_flash_v2_5','eleven_turbo_v2_5','eleven_v3']
export const localModels = ['kokoro','edge-tts']
export function config(s) {
  const eleven = s.provider === 'ElevenLabs'
  const local = s.provider === 'Local'
  const chatgpt = s.scriptProvider === 'ChatGPT'
  const localPreset = s.localPreset === 'edge' ? 'edge' : 'kokoro'
  const defaultLocalModel = localPreset === 'edge' ? 'edge-tts' : 'kokoro'
  const defaultLocalHost = localPreset === 'edge' ? 'en-US-GuyNeural' : 'af_heart'
  const defaultLocalGuest = localPreset === 'edge' ? 'en-US-AriaNeural' : 'am_michael'
  const exact = (id,list) => id === 'PRO' ? list.at(-1) : !id || id === 'FLASH' ? list[0] : id
  return {
    eleven,
    local,
    chatgpt,
    scriptProvider: chatgpt ? 'ChatGPT' : 'Gemini',
    text: chatgpt ? (s.chatgptModel || s.chatgptCatalog?.[0] || chatgptScripts[0]) : exact(s.textModel,scripts),
    model: eleven ? s.elevenModel || elevenModels[0] : local ? s.localModel || defaultLocalModel : exact(s.ttsModel,speech),
    host: eleven ? s.elevenHost : local ? s.localHost || defaultLocalHost : s.djVoice || 'kore',
    guest: eleven ? s.elevenGuest : local ? s.localGuest || defaultLocalGuest : s.secondaryDjVoice || 'sulafat',
    dual:!!s.dualDjMode && (!eleven || s.elevenModel === 'eleven_v3')
  }
}

export function allowJingle(s) {
  if(s.clipId)return s.jingles===true && s.clipName===(s.stationName?.trim() || '')
  return s.jingles===true && !s.stationName?.trim() && s.language!=='id'
}

// Rotate personal touches without sharing names with the page's status events.
function identity(state,s,sweeper,random) {
  const rest=state.identityRest || 0
  state.identityRest=Math.max(0,rest-1)
  if(rest)return {sweeper:null}
  const clip=allowJingle(s)?sweeper():null
  if(clip){
    state.identityRest=2
    return {sweeper:clip}
  }
  const options=['listenerName','stationName'].filter(key=>s[key]?.trim())
  if(!options.length || random()>=.35)return {sweeper:null}
  const mention=options.length===2 && state.lastMention
    ? options.find(key=>key!==state.lastMention)
    : options[Math.floor(random()*options.length)]
  state.lastMention=mention
  state.identityRest=2
  return {sweeper:null,mention}
}

// Count tracks that reach the generation point once, independent of speech latency.
export function plan(state,s,sweeper,now=Date.now(),force=false,random=Math.random) {
  state.count = (state.count || 0) + 1
  const target = s.randomEvery ? (state.nextEvery ??= 1 + Math.floor(random()*4)) : (s.every || 1)
  if (!force && state.count < target) return {segment:'SILENCE',sweeper:null}
  state.count = 0
  if (s.randomEvery) state.nextEvery = 1 + Math.floor(random()*4)
  else delete state.nextEvery
  const names=topicNames(s)
  const choices = (s.elements ?? defaults).filter(id => {
    if(s.hiddenTopics?.includes(id))return false
    if(id==='NEWS' && ['Local','National'].includes(s.newsScope) && !newsArea(s))return false
    if (id === 'WEATHER') return !!region(s).trim()
    return !!names[id]
  })
  const {topic,subject}=selectTopic(state,s,choices,now,random)
  const lengthIndex = s.randomLength ? Math.floor(random()*lengths.length) : (s.lengthIndex ?? 1)
  const segment = ['NEWS','WEATHER'].includes(topic) ? topic : lengthIndex ? 'LONG_INTRO' : 'SHORT_INTRO'
  return {segment,topic,subject,lengthIndex,longTheme:subject || names[topic] || 'Track handoff',...identity(state,s,sweeper,random)}
}

// Only draw a slot count after the track passes the usual frequency check.
export function midSlots(seconds,random=Math.random) {
  const cap=seconds>=300?3:seconds>=180?2:1
  return cap===1?1:1+Math.floor(random()*cap)
}

export function nextMidSlot(plan,position,duration,speed,remaining) {
  const index=plan.index+1
  if(index>=plan.slots || !Number.isFinite(position))return null
  const spacing=duration/speed<360?45:75
  const at=Math.max(position+spacing*speed,plan.gap?0:duration*(index+1)/(plan.slots+1))
  if((duration-at)/speed<45 || remaining-(at-position)/speed<16)return null
  return {index,slots:plan.slots,at}
}

export function planMidSong(state,s,now=Date.now(),random=Math.random,available=Infinity,extra=false) {
  const randomized=s.midSongRandom!==false
  const every=s.midSongEvery ?? 3
  if(!randomized && !(every>0)) {
    state.midSongCount=0
    delete state.midSongNext
    return {segment:'SILENCE',midSong:true,sweeper:null}
  }
  const welcome=!extra && state.welcomePending===true
  if(!extra) {
    state.midSongCount=(state.midSongCount || 0)+1
    const target=randomized?(state.midSongNext ??= 1+Math.floor(random()*3)):every
    if(!welcome && state.midSongCount<target) return {segment:'SILENCE',midSong:true,sweeper:null}
  }
  const choices=(s.elements ?? defaults).filter(id=>songTopics.includes(id) && !s.hiddenTopics?.includes(id))
  if(!welcome && !choices.length) return {segment:'SILENCE',midSong:true,sweeper:null}
  let topic=choices.length?selectTopic(state,s,choices,now,random).topic:null
  if(!topic && choices.length) {
    // All enabled song topics are on cooldown: fall back to the least-recently-aired
    // topic (preferring not to repeat the previous one) so mid-song drop-ins don't starve.
    const pool=choices.length>1?choices.filter(id=>id!==state.previous):choices
    const airedAt=id=>state.aired?.[id] || 0
    const oldest=Math.min(...pool.map(airedAt))
    const tied=pool.filter(id=>airedAt(id)===oldest)
    topic=tied[Math.floor(random()*tied.length)]
  }
  if(!extra) {
    state.midSongCount=0
    if(randomized) state.midSongNext=1+Math.floor(random()*3)
    else delete state.midSongNext
  }
  const maximum=[10,25,50,90]
  const count=maximum.filter(seconds=>seconds<=available).length
  const requested=s.midSongRandomLength?Math.floor(random()*count):(s.midSongLengthIndex ?? 0)
  const lengthIndex=welcome?1:requested
  if(!welcome && lengthIndex>=count)return {segment:'SILENCE',midSong:true,sweeper:null}
  return {segment:'MID_SONG',midSong:true,welcome,topic,lengthIndex,maxSeconds:maximum[lengthIndex],longTheme:topics[topic] || 'Track note',sweeper:null}
}

export {playBreak} from './transition.js'
