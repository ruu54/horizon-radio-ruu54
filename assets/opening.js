// A full opening takes priority over normal section and topic preferences.
export function openingAt(duration,position,speed,remaining,sections=[]){
  const latest=Math.min(duration-55*speed,position+(remaining-32)*speed)
  const start=Math.max(position,duration*.5)
  if(start>latest)return 0
  for(const kind of ['repeat','instrumental']){
    for(const part of sections){
      if(part.kind!==kind)continue
      const at=Math.max(start,part.start+2*speed)
      if(at<=latest && part.end-at>=15*speed)return at
    }
  }
  return Math.min(latest,Math.max(start,duration*.54))
}

// The caller owns only pauses it initiated. A failed or slow request must
// never leave the music waiting indefinitely.
export function openingHold(current){
  let video,timer
  function take(){
    const held=video
    clearTimeout(timer)
    video=null
    return held
  }
  function release(){
    const held=take()
    if(held && held===current() && held.paused && !held.ended)held.play().catch(()=>{})
  }
  function hold(track){
    if(!track || track.paused || track.ended || track!==current())return
    video=track
    track.pause()
    timer=setTimeout(release,12000)
  }
  return {hold,take,release,owns:track=>!!video&&track===video&&track.paused}
}
