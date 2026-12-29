export const subjectKey=name=>'news:'+name

// Keep full precision between slider steps so repeated edits don't bias rounding.
export function shares(s,keys){
  const weights=keys.map(key=>Math.max(0,s.topicWeights?.[key]??1))
  const total=weights.reduce((a,b)=>a+b,0)
  return Object.fromEntries(keys.map((key,i)=>[key,total?100*weights[i]/total:0]))
}
export function adjustShares(s,keys,key,value){
  const rest=keys.filter(id=>id!==key)
  const weights={...s.topicWeights}
  const ratios=shares(s,rest)
  const empty=rest.every(id=>!ratios[id])
  // Store weights relative to the group mean, so new entries get a fair share.
  for(const id of rest)weights[id]=(100-value)*(empty?1/rest.length:ratios[id]/100)*keys.length/100
  weights[key]=value*keys.length/100
  return weights
}
function pick(s,keys,random){
  const probabilities=shares(s,keys)
  const pool=keys.filter(key=>probabilities[key]>0)
  if(!pool.length)return
  let ticket=random()*100
  return pool.find(key=>(ticket-=probabilities[key])<0)??pool.at(-1)
}
export function selectTopic(state,s,keys,now,random=Math.random){
  const beats=(s.newsBeats||[]).filter(name=>!s.hiddenBeats?.includes(name)).map(subjectKey)
  const eligible=beats.length&&!Object.values(shares(s,beats)).some(Boolean)?keys.filter(k=>k!=='NEWS'):keys
  const topic=pick(s,eligible,random)
  const subject=topic==='NEWS'?pick(s,beats,random)?.slice(5):undefined
  return {topic,subject}
}

// History is for reporting only and never changes the next draw.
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
