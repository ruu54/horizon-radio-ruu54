import {config} from './studio.js'

export const cues=['chuckle','laugh','giggle','sigh','gasp','sob','whisper','breath']
export const levels=['Off','Subtle','Natural','Animated']
export function expression(s,length=1){
  const {model,eleven,local}=config(s)
  const native=model.startsWith('gemini-3.8-')
  const supported=!eleven && !local && (native || model==='gemini-3.1-flash-tts-preview')
  const level=supported?(s.expressionLevel ?? 2):0
  const allowed=cues.filter(c=>(s.voiceCues ?? cues).includes(c))
  const limit=level?Math.min([1,2,3,5][length] ?? 2,[0,1,3,5][level]):0
  return {native,supported,level,allowed,limit}
}
export function direction(exchange){
  const {level,allowed,limit}=exchange
  if(!level)return ''
  return [
    'Delivery: '+levels[level]+'. Vary pace, emphasis and pitch to match the emotional meaning of each line.',
    allowed.length && 'The sole exception to plain speech is optional inline vocal cues. Use these exact English tokens even in translation: '+allowed.map(c=>'<'+c+'>').join(' ')+'.',
    'At most '+(allowed.length?limit:0)+' cues across the entire script. Place inside dialogue after any speaker label. Never write acting notes, cue-only lines or consecutive cues.',
    'Use laughter for a shared joke, a sigh for reflection, a gasp for surprise. Reserve sobbing for genuinely emotional storytelling. Keep serious news respectful. Skip cues when they would sound forced.'
  ].filter(Boolean).join(' ')
}
export function cleanScript(script,{allowed,limit,native}){
  let count=0
  return script.split('\n').map(line=>{
    let previous=-100
    return line.replace(/<([^<>\n]{1,60})>|\[([^\[\]\n]{1,60})\]|\*([^*\n]{1,60})\*/g,(raw,a,b,c,index)=>{
      const cue=(a||b||c).trim().toLowerCase().replace(/s$/,'')
      if(!allowed.includes(cue)||count>=limit||index-previous<12)return ''
      previous=index
      count++
      return native?'<'+(cue==='whisper'?'whispers':cue)+'>':'['+cue+']'
    }).replace(/[ \t]+/g,' ').trim()
  }).join('\n').trim()
}
