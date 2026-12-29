// Use the Web Audio clock for fades. Short linear segments allow a new fade
// to take over at the current gain, including on a late or failed DJ start.
export function fade(param, now, target, seconds) {
  const start=param.value
  param.cancelScheduledValues(now)
  param.setValueAtTime(start,now)
  for(let i=1;i<=32;i++) {
    const t=i/32
    param.linearRampToValueAtTime(start+(target-start)*t*t*(3-2*t),now+seconds*t)
  }
}

export const activeSpeechNodes=new Set()
const voiceGains=new WeakMap()
function voiceEnvelope(audio,ctx) {
  if(!ctx || ctx.state!=='running')return ()=>{}
  let node=voiceGains.get(audio)
  if(!node) {
    node=ctx.createGain()
    node.connect(ctx.destination)
    ctx.createMediaElementSource(audio).connect(node)
    voiceGains.set(audio,node)
  }
  activeSpeechNodes.add(node)
  const gain=node.gain
  const start=()=>{
    const now=ctx.currentTime
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(0,now)
    gain.linearRampToValueAtTime(1,now+.16)
  }
  const end=()=>{
    const left=remaining(audio)
    if(left>0 && left<.45) {
      gain.setValueAtTime(1,ctx.currentTime+Math.max(0,left-.15))
      gain.linearRampToValueAtTime(0,ctx.currentTime+left)
      audio.removeEventListener('timeupdate',end)
    }
  }
  audio.addEventListener('playing',start,{once:true})
  audio.addEventListener('timeupdate',end)
  return ()=>{
    activeSpeechNodes.delete(node)
    audio.removeEventListener('playing',start)
    audio.removeEventListener('timeupdate',end)
  }
}

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const remaining=media=>(media.duration-media.currentTime)/(media.playbackRate || 1)
const bed=.17
const midBed=.22
export async function playBreak(track,audio,src,volume,before,active,{
  mixer, current=()=>track, events=globalThis.document, wait=sleep,
  progress=()=>null, log=()=>{}, clock=()=>performance.now(), afterSong=false, midSong=false, welcome=false, beforeMusic=false, withinGap=()=>true, onSpeech=()=>{}
}={}) {
  let held=null, quiet=false, finishing=false, speaking=false, aborted=false, stopMid=null, cleanupVoice=()=>{}
  const initialTime=track.currentTime
  const initialSrc=track.currentSrc
  const startProgress=progress()
  // A song can end without an "ended" event on a continuous media stream.
  // Keep a separate upper bound even when the UI freezes or changes early.
  const boundary=startProgress && startProgress.duration>0
    ? clock()+1000*(startProgress.duration-startProgress.currentTime)/(track.playbackRate || 1)
    : Infinity
  function trace(event,video) {
    const bar=progress()
    const fmt=value=>Number.isFinite(value)?value.toFixed(2):'?'
    log('Transition '+event+' | song '+fmt(bar?.currentTime)+'/'+fmt(bar?.duration)+
      ' | media '+fmt(video?.currentTime)+'/'+fmt(video?.duration)+
      ' | DJ '+(speaking?fmt(audio.currentTime)+'/'+fmt(audio.duration):'pending'))
  }
  let advanced=false,openingReleased=false
  let waiting=!midSong && afterSong, settle, confirmed=false, nearEnd=false
  const songEnd=new Promise(resolve=>{settle=resolve})
  function completeSong(ended) {
    if(!waiting)return
    waiting=false
    confirmed=ended
    advanced=true
    settle()
  }
  const onEnd=()=>{if(track.ended)completeSong(true)}
  // Never treat a timer, a pause, or a progress-bar reset as permission
  // to play a musical jingle. Gapless changes get speech alone.
  let expired=false
  const fallback=waiting?setTimeout(()=>{
    if(waiting){expired=true;waiting=false;settle()}
  },30000):null
  function level(video,target,seconds) {
    if(!mixer)return
    const ready=mixer.init(video)
    mixer.isDucked=target<1
    mixer.targetGainWhileDucked=target
    if(ready)fade(mixer.gainNode.gain,mixer.ctx.currentTime,target,seconds)
  }
  function release() {
    const video=held
    held=null
    if(video?.paused && !video.ended && video.isConnected!==false && active()){
      trace('resume',video)
      video.play().catch(()=>trace('resume failed',video))
    }
  }
  function guard(event) {
    if(finishing)return
    // Capture player restarts even in background tabs with throttled timers.
    if(event && event.target?.tagName!=='VIDEO')return
    const video=event?.target || (held?.isConnected!==false && held?.paused ? held : current())
    if(midSong) {
      const changed=!video || video!==track || video.currentTime<initialTime-3 ||
        (initialSrc && video.currentSrc && video.currentSrc!==initialSrc)
      if(!active() || !withinGap(speaking?remaining(audio):null) || changed || (!beforeMusic && track.paused) || track.ended) {
        aborted=true
        if(speaking) audio.pause()
        stopMid?.()
      }else if(beforeMusic && held && speaking && !audio.paused && audio.currentTime>0 && remaining(audio)<=2){
        openingReleased=true
        release()
        level(track,1,4)
      }
      return
    }
    if(!active())return
    if(!video || video.isConnected===false)return
    if(speaking && !audio.paused && audio.currentTime>0 &&
       remaining(audio)<=Math.min(2,audio.duration*.12)) {
      finishing=true
      if(quiet)level(held || video,bed,1.5)
      release()
      return
    }
    const song=progress()
    const boundaryLeft=(boundary-clock())/1000
    if(waiting && !advanced){
      const songLeft=song ? (song.duration-song.currentTime)/(video.playbackRate || 1) : Infinity
      const mediaLeft=remaining(video)
      const left=Math.min(boundaryLeft,songLeft,Number.isFinite(mediaLeft)?mediaLeft:Infinity)
      if(left<=3.5)nearEnd=true
    }
    if(video!==track || video.currentTime<initialTime-2 || song?.currentTime<startProgress?.currentTime-2 ||
        (initialSrc && video.currentSrc && video.currentSrc!==initialSrc))advanced=true
    if(waiting){
      if(boundaryLeft<=3.5)nearEnd=true
      if(track.ended)completeSong(true)
      else if(advanced)completeSong(false)
      else if(boundary<Infinity && clock()>=boundary+600){nearEnd=true;completeSong(false)}
      else {
        const songLeft=song ? (song.duration-song.currentTime)/(video.playbackRate || 1) : Infinity
        const mediaLeft=remaining(video)
        const left=Math.min(boundaryLeft,songLeft,Number.isFinite(mediaLeft)?mediaLeft:Infinity)
        if(left<=3.5)nearEnd=true
        if(!quiet && !video.paused && left<=3.5){
          quiet=true
          level(video,0,Math.max(.1,left-.2))
        }
        return
      }
    }
    if(video.paused || video.ended)return
    // Gapless players can append the following song to the same media timeline.
    // The player bar still reports the boundary for this individual song.
    const songLeft=song ? (song.duration-song.currentTime)/(video.playbackRate || 1) : Infinity
    const mediaLeft=remaining(video)
    const left=Math.min((boundary-clock())/1000,songLeft,Number.isFinite(mediaLeft)?mediaLeft:Infinity)
    if((!quiet && (advanced || left<=4.5)) || (advanced && held!==video)) {
      quiet=true
      level(video,0,advanced ? .08 : Math.max(.08,Math.min(1.8,left-2.5)))
    }
    if(advanced || held || left<=2.5) {
      if(held!==video)trace(advanced?'hold after player change':'hold',video)
      held=video
      video.pause()
    }
  }
  const watch=['play','playing','timeupdate','seeking']
  const onPlaying=()=>{onSpeech();trace('DJ playing',current())}
  for(const type of watch)events?.addEventListener(type,guard,true)
  const timer=setInterval(guard,150)
  try {
    if(midSong && beforeMusic){
      held=track
      if(!track.paused){
        level(track,.001,1.5)
        await wait(1500)
        if(!active() || aborted || current()!==track || track.ended)return false
        track.pause()
      }
      level(track,.001,.05)
    }else if(midSong){
      trace('mid-song duck in',track)
      level(track,midBed,welcome?2.5:1.4)
      await wait(welcome?2500:1400)
      if(aborted || !active() || !withinGap(null) || track.paused || track.ended || current()!==track)return false
    }else if(afterSong){
      trace('waiting for song end',track)
      track.addEventListener('ended',onEnd)
      guard()
      await songEnd
      if(!active() || expired)return false
      guard()
      if(confirmed || nearEnd){
        if(track.isConnected!==false && !track.paused && !track.ended){
          if(!held)held=track
          track.pause()
        }
        const silent=(track.ended || track.paused || track.isConnected===false) && (!held || held.paused || held.ended) && ![...events?.querySelectorAll?.('video') || []].some(v=>!v.paused && !v.ended)
        if(silent){
          trace(confirmed?'confirmed end, starting jingle':'gapless end, starting jingle',track)
          await before()
        }else trace('player still active, skipping jingle',track)
      }else trace('no confirmed ending, skipping jingle',track)
    }else{
      trace('fade in',track)
      level(track,bed,3.2)
      guard()
      await wait(3200)
      if(!active())return
      await before()
    }
    if(!active())return
    audio.volume=volume
    cleanupVoice=voiceEnvelope(audio,mixer?.ctx)
    await new Promise((resolve,reject)=>{
      stopMid=resolve
      audio.onended=()=>{trace('DJ ended',current());resolve()}
      audio.addEventListener?.('playing',onPlaying,{once:true})
      audio.onerror=()=>reject(new Error('Cannot decode DJ audio'))
      audio.ontimeupdate=()=>{
        if(!active()){audio.pause();resolve();return}
        guard()
      }
      audio.src=src
      speaking=true
      audio.play().catch(reject)
    })
    return !aborted
  } finally {
    stopMid=null
    clearInterval(timer)
    clearTimeout(fallback)
    if(!midSong && afterSong)track.removeEventListener('ended',onEnd)
    for(const type of watch)events?.removeEventListener(type,guard,true)
    cleanupVoice()
    audio.removeEventListener?.('playing',onPlaying)
    audio.onended=audio.onerror=audio.ontimeupdate=null
    if(midSong){
      if(active() && !aborted) {
        if(beforeMusic)release()
        if(!openingReleased)level(current() || track,1,welcome?4:2.2)
      }
      else if(mixer?.isDucked) level(current() || track,1,.4)
    }else if(active()){
      try {level(held || current() || track,1,4)} finally {release()}
    }
  }
}
