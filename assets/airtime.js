const key='horisRadioAirSession'
export function airMinutes(s) {
  return s.airMinutes===0?0:Number.isInteger(s.airMinutes)&&s.airMinutes>0?s.airMinutes:60
}
export function farewell(s,random=Math.random) {
  const station=s.stationName?.trim()
  const who=s.listenerName?.trim()
  const personal=who && random()<.35
  const name=personal?', '+who:''
  const brand=station?' '+station:''
  const lines={
    id:[
      'Nah, itu tadi lagu terakhir kita'+name+'. Makasih sudah nemenin aku'+(station?' di'+brand:'')+'. Jaga diri, ya. Sampai ketemu lagi!',
      'Selesai sudah sesi kita'+(station?' di'+brand:'')+'. Semoga ada satu lagu yang masih terngiang sampai nanti. Sampai jumpa'+name+'!',
      'Makasih sudah berbagi waktu'+name+'. Aku pamit dulu'+(station?' dari'+brand:'')+'. Kita ketemu lagi di lagu berikutnya, ya.'
    ],
    ja:[
      (station?station+'、':'')+'今日の最後の一曲でした。聴いてくれてありがとう。また会いましょう。',
      '今日の放送はここまで。'+(station?station+'で':'')+'一緒に音楽を楽しめてよかったです。またね。'
    ],
    cs:[
      'To byla poslední skladba dnešního vysílání'+(station?' na'+brand:'')+'. Díky za společnost a brzy zase na slyšenou!',
      'Pro dnešek se s vámi loučím'+(station?' ze studia'+brand:'')+'. Ať vám hudba zní v hlavě ještě dlouho. Mějte se krásně!'
    ],
    en:[
      'That was our last track'+name+'. Thanks for keeping me company'+(station?' here on'+brand:'')+'. Take care, and I’ll catch you next time.',
      'That’s it for this session'+(station?' on'+brand:'')+'. I hope you found a song worth playing twice. See you next time'+name+'.',
      'I’m signing off'+(station?' from'+brand:'')+'. Thanks for making a little room for music today'+name+'. Until next time, take care.'
    ]
  }
  const choices=lines[s.language]||lines.en
  return choices[Math.floor(random()*choices.length)]
}
export function readSession() {
  try {return JSON.parse(sessionStorage.getItem(key))} catch {return null}
}
export function airClock({start,prepare,fade,restore,stop,close,trackInfo=()=>null}) {
  let session=readSession(), settings, closing, fading=false
  function save(value) {
    session=value
    try {if(value)sessionStorage.setItem(key,JSON.stringify(value))
      else sessionStorage.removeItem(key)}catch{}
  }
  function reset() {
    if(fading)restore()
    fading=false
    closing=null
    save(null)
  }
  function configure(next) {
    const initial=!settings, wasEnabled=settings?.enabled, restart=!initial && next.airTimerRevision!==settings.airTimerRevision
    settings=next
    if(next.enabled===false) {
      reset()
      if(wasEnabled!==false)stop(false)
    } else if(session && (restart || session.minutes!==airMinutes(next))) {
      const welcomed=!initial && session.welcomed
      reset()
      begin(Date.now(),welcomed)
    } else if(session && initial && !session.lastSong) {
      // A reload starts a fresh opening without extending the saved deadline.
      save({...session,welcomed:false})
      start(true)
    }
  }
  function begin(now,welcomed=false) {
    const minutes=airMinutes(settings)
    save({minutes,remindAt:nextReminder(now,minutes),end:minutes?now+minutes*60000:null,welcomed})
    start(!welcomed)
  }
  function remaining(now=Date.now()) {
    return session?.end==null?Infinity:(session.end-now)/1000
  }
  function tick(playing,now=Date.now(),ended=false) {
    if(!settings || settings.enabled===false)return false
    if(!session) {
      if(!playing)return false
      begin(now)
    }
    const left=remaining(now)
    
    if(left<=0 && settings.finishSong && !ended){
      const current=trackInfo()
      if(session.lastSong && !current?.id)return false
      if(current?.id && current.duration>0 && (playing || session.lastSong) &&
          (!session.lastSong || session.lastSong===current.id && !(session.lastPosition>=current.duration-4 && current.position<2))){
        if(!session.lastSong || current.position>=current.duration-4 && !session.lastPosition)
          save({...session,lastSong:current.id,lastPosition:current.position>=current.duration-4?current.position:0})
        const finalSeconds=(current.duration-current.position)/(current.speed||1)
        if(finalSeconds<=3 && finalSeconds>0 && playing && !fading){fading=true;fade(finalSeconds)}
        return false
      }
    }
    if(left<=0) {
      const bye=closing?.audio
      // End this show without disabling the station. Only playback starts another.
      stop(true)
      reset()

      if(bye && (playing||ended))close(bye,settings.djVolume??1)
      return false
    }
    if(left<=45 && playing && !closing) {
      const pending=closing={}
      prepare(farewell(settings)).then(result=>{
        if(result?.audio)pending.audio=result
      }).catch(()=>{})
    }
    if(!settings.finishSong && left<=3 && playing && !fading){fading=true;fade(left)}
    return true
  }
  function nextReminder(now,minutes) {
    return now+60000*Math.min(minutes*.45,12+Math.random()*8)
  }
  function spokenMinutes(minutes) {
    const step=minutes<10?1:5
    return Math.max(1,Math.round(minutes/step)*step)
  }
  function reminder(delay,now=Date.now()) {
    const at=now+delay*1000
    const left=remaining(at)/60
    if(!session?.end || left<2 || at<session.remindAt)return null
    return spokenMinutes(left)
  }
  function reminded() {
    if(session)save({...session,remindAt:nextReminder(Date.now(),session.minutes)})
  }
  function openingMinutes(delay=0,now=Date.now()) {
    const seconds=remaining(now)
    return Number.isFinite(seconds)?spokenMinutes((seconds-delay)/60):0
  }
  return {configure,tick,remaining,openingMinutes,reminder,reminded,welcomed(){if(session)save({...session,welcomed:true})}}
}

export function formatAirtime(end,now) {
  const left=Math.max(0,Math.ceil((end-now)/1000))
  return [Math.floor(left/3600),Math.floor(left/60)%60,left%60].map(n=>String(n).padStart(2,'0')).join(':')
}

export function PlayerAirtime({R,mixer,label,status,topic,since}) {
  const [now,setNow]=R.useState(Date.now)
  R.useEffect(()=>{
    const id=setInterval(()=>setNow(Date.now()),1000)
    return ()=>clearInterval(id)
  },[])
  const [configured,setConfigured]=R.useState(60)
  R.useEffect(()=>{
    chrome.storage.local.get('horisFmSettings',data=>setConfigured(airMinutes(data.horisFmSettings||{})))
    const sync=changes=>{
      if(changes.horisFmSettings)setConfigured(airMinutes(changes.horisFmSettings.newValue||{}))
    }
    chrome.storage.onChanged.addListener(sync)
    return ()=>chrome.storage.onChanged.removeListener(sync)
  },[])
  const session=readSession()
  const minutes=session?.minutes??configured
  const value=session?.lastSong?'Last song':!minutes?'Unlimited':session?formatAirtime(session.end,now)+' left':formatAirtime(minutes*60000,0)
  const elapsed=Math.floor((now-since)/1000)
  const pending=['READY','WRITING_SCRIPT','GENERATING_AUDIO','GENERATING'].includes(status)
  const caption=!session?'Airtime':pending&&topic&&elapsed%8>=4?'Next · '+topic:label+(pending&&status!=='READY'&&elapsed>0?' '+elapsed+'s':'')
  return R.createElement(PlayerTimerControl,{R,mixer,value,minutes,idle:!session,setConfigured,caption})
}

function PlayerTimerControl({R,mixer,value,minutes,idle,setConfigured,caption}) {
  const h=R.createElement, dialog=R.useRef(null)
  const [draft,setDraft]=R.useState(minutes||60)
  const [error,setError]=R.useState('')
  const button={border:'1px solid #ffffff25',background:'#ffffff0b',borderRadius:10,color:'#fff',padding:'9px 12px',cursor:'pointer',font:'inherit'}
  const row={display:'flex',gap:8,alignItems:'center'}
  const [finish,setFinish]=R.useState(false)
  function open(){
    chrome.storage.local.get('horisFmSettings',data=>setFinish(!!data.horisFmSettings?.finishSong))
    setDraft(minutes||60)
    setError('')
    const box=dialog.current
    box.showModal()
    const rect=box.previousElementSibling.getBoundingClientRect()
    box.style.left=Math.max(8,Math.min(innerWidth-box.offsetWidth-8,rect.right-box.offsetWidth))+'px'
    box.style.top=Math.max(8,rect.top-box.offsetHeight-12)+'px'
  }
  function startStation(){
    const play=()=>{
      const videos=Array.from(document.querySelectorAll('video, ytmusic-player audio, #movie_player audio, audio.html5-main-video'))
      const video=videos.find(v=>!v.paused)||videos.find(v=>v.currentSrc||v.src)
      if(video){
        if(video.paused)video.play().catch(()=>setError('Press Play in YouTube Music.'))
      }else setError('Select a song to start the radio.')
    }
    setError('')
    chrome.storage.local.get('horisFmSettings',({horisFmSettings:latest={}})=>{
      if(chrome.runtime.lastError)return setError('Could not load radio settings.')
      if(latest.enabled!==false)return play()
      chrome.storage.local.set({horisFmSettings:{...latest,enabled:true}},()=>{
        if(chrome.runtime.lastError)setError('Could not start radio.')
        else play()
      })
    })
  }
  function apply(duration){
    chrome.storage.local.get('horisFmSettings',({horisFmSettings:latest={}})=>{
      if(chrome.runtime.lastError){
        setError('Timer unavailable. Check the station settings.')
        return
      }
      chrome.storage.local.set({horisFmSettings:{...latest,airMinutes:duration,finishSong:finish,airTimerRevision:Date.now()}},()=>{
        if(chrome.runtime.lastError)setError('Could not save airtime. Try again.')
        else {setConfigured(duration);dialog.current?.close()}
      })
    })
  }
  const input=(label,max,n,change)=>h('label',{style:{flex:1}},label,
    h('input',{type:'number',required:true,min:0,max,value:n,
      style:{...button,display:'block',marginTop:6,width:'100%',boxSizing:'border-box',cursor:'text'},
      onChange:e=>setDraft(change(Math.min(max,Math.max(0,Math.floor(+e.target.value)))))}))
  return h(R.Fragment,null,
    idle?h('button',{type:'button',onClick:startStation,title:'Start radio','aria-label':'Start radio',className:'fm-start'},
      h('svg',{viewBox:'0 0 24 24',width:22,height:22,fill:'currentColor','aria-hidden':true},
        h('path',{d:'M8 5.7a1 1 0 0 1 1.55-.83l9.6 6.3a1 1 0 0 1 0 1.66l-9.6 6.3A1 1 0 0 1 8 18.3z'}),
        h('path',{d:'M5 6Q1 12 5 18M20 6Q25 12 20 18',fill:'none',stroke:'currentColor',strokeWidth:1.7,strokeLinecap:'round'})),
      h('span',null,'Start radio')):
      h(AudioMeter,{R,mixer}),
    idle&&error&&!dialog.current?.open&&h('small',{role:'alert'},error),
    h('button',{type:'button',className:'fm-display',title:caption+' · Set airtime','aria-haspopup':'dialog','aria-label':'Set airtime, '+value,onClick:open},
      h('span',{className:'fm-caption'},!idle&&h('span',{className:'hr-on-air-light','aria-hidden':'true'}),caption),
      h('span',{className:'fm-clock',role:idle?undefined:'timer'},value)),
    h('dialog',{className:'fm-timer',ref:dialog,'aria-label':'Set airtime',onKeyDown:e=>e.stopPropagation(),
      onClick:e=>{if(e.target===dialog.current)dialog.current.close()},
      style:{position:'fixed',margin:0,padding:0,width:320,maxWidth:'94vw',background:'#17171f',color:'#fafaff',border:'1px solid #ffffff24',borderRadius:16,boxShadow:'0 12px 48px #0009',font:'14px system-ui',colorScheme:'dark'}},
      h('form',{style:{display:'grid',gap:14,padding:18},onSubmit:e=>{e.preventDefault();if(draft)apply(draft)}},
        h('div',{style:{...row,justifyContent:'space-between'}},h('strong',{style:{fontSize:17}},'Set airtime'),
          h('button',{type:'button','aria-label':'Close timer',style:{...button,padding:'3px 9px'},onClick:()=>dialog.current.close()},'×')),
        h('div',{className:'fm-readout'},h('small',null,idle?'Next broadcast':'On air'),value),
        h('div',{style:row},...[15,30,60,120].map(n=>h('button',{key:n,type:'button','aria-pressed':draft===n,style:{...button,flex:1,padding:'8px 3px',background:draft===n?'#49468f':button.background},onClick:()=>setDraft(n)},n<60?n+' min':n/60+' hr'))),
        h('div',{style:row},input('Hours',99,Math.floor(draft/60),n=>n*60+draft%60),input('Minutes',59,draft%60,n=>draft-draft%60+n)),
        h('label',{style:row},h('input',{type:'checkbox',checked:finish,onChange:e=>{const value=e.target.checked;setFinish(value);chrome.storage.local.get('horisFmSettings',data=>chrome.storage.local.set({horisFmSettings:{...data.horisFmSettings,finishSong:value}}))}}),'Finish the current song'),
        h('small',{style:{color:'#c6c6d4'}},idle?'Applies when you start the next show.':'The checkbox saves immediately. Starting a timer resets the countdown.'),
        error&&h('div',{role:'alert'},error),
        h('div',{style:row},h('button',{type:'button',style:button,onClick:()=>apply(0)},'Unlimited'),
          h('button',{type:'submit',disabled:!draft,style:{...button,flex:1,background:'#5953ca',opacity:draft?1:.45}},idle?'Save duration':'Start timer')))))
}

export function AirTimer({R,s,patch,field,check,grid,hint}) {
  const h=R.createElement, minutes=airMinutes(s)
  const [now,setNow]=R.useState(Date.now)
  const [draft,setDraft]=R.useState(minutes||60)
  R.useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),1000);return ()=>clearInterval(id)},[])
  R.useEffect(()=>{if(minutes)setDraft(minutes)},[minutes])
  const session=readSession(),end=session?.end
  const countdown=formatAirtime(end,now)
  return h('div',{className:'hr-editor'},
    h('b',null,'Airtime · '+(session?.lastSong?'Last song':!minutes?'Unlimited':end?countdown+' left':'Starts with playback')),
    grid(field('Hours',h('input',{type:'number',min:0,max:99,disabled:!minutes,value:Math.floor(draft/60),
      onChange:e=>setDraft(Math.min(99,Math.max(0,Math.floor(+e.target.value)))*60+draft%60)})),
    field('Minutes',h('input',{type:'number',min:0,max:59,disabled:!minutes,value:draft%60,
      onChange:e=>setDraft(draft-draft%60+Math.min(59,Math.max(0,Math.floor(+e.target.value))))}))),
    grid(check('Unlimited airtime',!minutes,()=>patch({airMinutes:minutes?0:draft||60})),
      h('button',{type:'button',className:'hr-choice',disabled:!minutes||!draft||draft===minutes,
        onClick:()=>patch({airMinutes:draft})},'Apply duration')),
    check('Finish the current song',!!s.finishSong,()=>patch({finishSong:!s.finishSong})),
    hint(s.finishSong?'At zero, let the last track finish before the DJ signs off. No new commentary starts during the final stretch.':'Default 1 hour. Changing the duration restarts the clock. Pauses count toward airtime. At zero, music stops and the DJ signs off. Play or resume a song to start a fresh show. Manual Standby keeps the radio off.'))
}

import {activeSpeechNodes} from './transition.js'

function AudioMeter({R,mixer}){
  const ref=R.useRef(null)
  R.useEffect(()=>{
    const bars=Array.from(ref.current.children)
    const motion=matchMedia('(prefers-reduced-motion: reduce)')
    const taps=new Map(), levels=new Float32Array(7)
    const edges=[35,100,220,500,1100,2400,5200,12500]
    let video,last=0,frame,attempted
    function remove(source){
      try{source.disconnect(taps.get(source).node)}catch{}
      taps.delete(source)
    }
    function draw(now){
      frame=requestAnimationFrame(draw)
      if(now-last<33)return
      last=now
      if(motion.matches){
        taps.forEach((_,source)=>remove(source))
        bars.forEach((bar,i)=>bar.style.height=[6,12,9,19,12,6,9][i]+'px')
        return
      }
      if(!video?.isConnected||video.paused)video=document.querySelector('video.html5-main-video,video,ytmusic-player audio,#movie_player audio,audio.html5-main-video')
      const sources=new Set(activeSpeechNodes)
      if(video&&!video.paused&&!video.muted&&video.volume>0){
        if(!video._horisGainNode&&attempted!==video){
          attempted=video
          mixer?.init(video)
        }
        if(video._horisGainNode)sources.add(video._horisGainNode)
      }
      taps.forEach((_,source)=>{if(!sources.has(source))remove(source)})
      levels.fill(0)
      for(const source of sources){
        const ctx=source.context
        if(ctx.state!=='running')continue
        if(!taps.has(source)){
          const node=ctx.createAnalyser()
          node.fftSize=2048
          node.smoothingTimeConstant=.55
          node.minDecibels=-85
          node.maxDecibels=-15
          source.connect(node)
          taps.set(source,{node,data:new Uint8Array(node.frequencyBinCount),
            bins:edges.map(f=>Math.max(1,Math.round(f*node.fftSize/ctx.sampleRate)))})
        }
        const {node,data,bins}=taps.get(source)
        node.getByteFrequencyData(data)
        for(let i=0;i<7;i++){
          let peak=0
          for(let j=bins[i];j<Math.min(data.length,bins[i+1]);j++)peak=Math.max(peak,data[j])
          levels[i]=Math.max(levels[i],peak/255)
        }
      }
      bars.forEach((bar,i)=>{
        const target=3+22*levels[i]**1.6
        const prev=parseFloat(bar.style.height)||3
        bar.style.height=Math.max(target,prev-2.5)+'px'
      })
    }
    frame=requestAnimationFrame(draw)
    return ()=>{cancelAnimationFrame(frame);taps.forEach((_,source)=>remove(source))}
  },[mixer])
  return R.createElement('div',{className:'fm-meter',ref,'aria-hidden':true},
    ...Array.from({length:7},(_,key)=>R.createElement('i',{key})))
}
