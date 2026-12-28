const minute=60000
export const subjectKey=name=>'news:'+name
export function minutes(s,key) {
  const stored=s.topicMinutes?.[key]
  const old=key==='NEWS'?s.scheduler?.newsCooldownMin:key==='WEATHER'?s.scheduler?.weatherCooldownMin:null
  const base=20
  return Math.min(300,Math.max(1,Math.round(stored ?? old ?? base)))
}
function lastTime(state,key) {
  return state.aired?.[key] ?? (key==='NEWS'?state.lastNewsTime:key==='WEATHER'?state.lastWeatherTime:0)
}
function due(state,s,key,now) {
  const last=lastTime(state,key)
  return !last || now-last>=minutes(s,key)*minute
}

// Give new topics a first turn in weighted random order. Thereafter, compare
// elapsed time to each topic's own interval. Never break ties by checklist order.
function pick(state,s,keys,now,random) {
  if(!keys.length)return
  const pool=keys.length>1?keys.filter(key=>key!==state.failed):keys
  const fresh=pool.filter(key=>!lastTime(state,key))
  if(fresh.length) {
    let ticket=random()*fresh.reduce((total,key)=>total+1/minutes(s,key),0)
    return fresh.find(key=>(ticket-=1/minutes(s,key))<0) ?? fresh.at(-1)
  }
  // A one-minute setting cannot create more than one slot per DJ break.
  // Limit its priority so an hourly topic doesn't wait hours on long tracks.
  const slot=now-(state.lastSlot || now)
  const score=key=>(now-lastTime(state,key))/Math.max(slot,minute*minutes(s,key))
  const highest=Math.max(...pool.map(score))
  const tied=pool.filter(key=>score(key)===highest)
  const winner=tied[Math.floor(random()*tied.length)]
  const peers=pool.filter(key=>minutes(s,key)===minutes(s,winner))
  const count=key=>state.turns?.[key] || 0
  const fewest=Math.min(...peers.map(count))
  const round=peers.filter(key=>count(key)===fewest)
  const other=round.filter(key=>key!==state.previous && key!==state.previousSubject)
  const draw=other.length?other:round
  return draw[Math.floor(random()*draw.length)]
}

export function selectTopic(state,s,keys,now,random) {
  const beats=(s.newsBeats || []).filter(name=>!s.hiddenBeats?.includes(name)).map(subjectKey)
  const available=beats.filter(key=>due(state,s,key,now))
  const eligible=keys.filter(key=>due(state,s,key,now) && (key!=='NEWS' || !beats.length || available.length))
  const topic=pick(state,s,eligible,now,random)
  const subject=topic==='NEWS'?pick(state,s,available,now,random)?.slice(5):undefined
  return {topic,subject}
}

// Record only the topic that actually went on air. Skips, failed synthesis
// and ungrounded search fallbacks don't consume a topic's minute interval.
export function recordBreak(state,plan,now=Date.now()) {
  state.lastSlot=now
  if(!plan.topic)return
  if(plan.unverified){
    state.failed=plan.topic
    return
  }
  state.failed=null
  state.previous=plan.topic
  const keys=[plan.topic]
  if(plan.subject){
    state.previousSubject=subjectKey(plan.subject)
    keys.push(state.previousSubject)
  }
  state.aired ??= {}
  state.turns ??= {}
  for(const key of keys){
    state.aired[key]=now
    state.turns[key]=(state.turns[key] || 0)+1
  }
}
