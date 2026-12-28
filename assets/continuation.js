// Plan two separate passages only when one cannot hold the requested speech.
export function pairedGaps(sections,{plan,position,remaining,speed,duration,captions,earliest}){
  if(plan.slots-plan.index<2 || duration/speed<180)return null
  const latest=Math.min(duration-35*speed,position+(remaining-6)*speed)
  const gaps=[]
  for(const section of sections){
    const repeat=section.kind==='repeat'
    if(!repeat && section.kind!=='instrumental')continue
    const at=Math.max(earliest,section.start+(repeat?5:1.5)*speed)
    const until=Math.min(latest,section.end-(repeat?4:1.5)*speed)
    const capacity=Math.min(repeat?10:90,Math.floor((until-at)/speed-5))
    if(capacity<5||(!repeat&&captions.some(([a,b])=>a<until&&b>at)))continue
    gaps.push({kind:repeat?'repeat':section.source||'instrumental',at,until,capacity})
  }
  gaps.sort((a,b)=>a.at-b.at)
  let best=null
  for(const a of gaps)for(const b of gaps){
    if(b.at-a.until<25*speed || b.at-a.at>130*speed)continue
    const maxSeconds=Math.min(plan.maxSeconds,a.capacity+b.capacity)
    if(maxSeconds<=a.capacity || maxSeconds<=b.capacity)continue
    if(!best||maxSeconds>best.maxSeconds)best={...a,maxSeconds,second:b,lengthIndex:plan.lengthIndex}
  }
  return best
}

// Require a sustained silence across all channels. Never split on a clock alone.
export function findSpeechPause(buffer,first,second){
  const rate=buffer.sampleRate
  const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i))
  const min=Math.max(2,buffer.duration-second),max=Math.min(first,buffer.duration-2)
  if(min>max)return null
  let start=0,best=null,score=-Infinity
  for(let i=0;i<buffer.length;i++){
    if(channels.every(c=>Math.abs(c[i])<.009))continue
    const seconds=(i-start)/rate,cut=(i+start)/(2*rate)
    if(seconds>=.26 && cut>=min && cut<=max){
      const rank=Math.min(seconds,1)-Math.abs(cut-buffer.duration/2)/buffer.duration
      if(rank>score){best=Math.round(cut*rate);score=rank}
    }
    start=i+1
  }
  return best
}

function clip(buffer,from,to){
  const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i))
  const frame=channels.length*2,rate=buffer.sampleRate
  const bytes=new Uint8Array(44+(to-from)*frame),view=new DataView(bytes.buffer)
  const tag=(at,text)=>bytes.set(new TextEncoder().encode(text),at)
  const u32=(at,n)=>view.setUint32(at,n,true),u16=(at,n)=>view.setUint16(at,n,true)
  tag(0,'RIFF');u32(4,bytes.length-8);tag(8,'WAVEfmt ');u32(16,16);u16(20,1)
  u16(22,channels.length);u32(24,rate);u32(28,rate*frame);u16(32,frame);u16(34,16)
  tag(36,'data');u32(40,bytes.length-44)
  let at=44
  for(let i=from;i<to;i++)for(const channel of channels){
    view.setInt16(at,Math.max(-1,Math.min(1,channel[i]))*32767,true)
    at+=2
  }
  let raw=''
  for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384))
  return {audio:btoa(raw),mime:'audio/wav',seconds:(to-from)/rate}
}

export async function splitSpeech(audio,gap){
  const bytes=Uint8Array.from(atob(audio),c=>c.charCodeAt(0))
  const buffer=await new OfflineAudioContext(1,1,24000).decodeAudioData(bytes.buffer)
  if(buffer.duration<=gap.capacity)return null
  const cut=findSpeechPause(buffer,gap.capacity,gap.second.capacity)
  if(cut===null)return null
  return [clip(buffer,0,cut),clip(buffer,cut,buffer.length)]
}
