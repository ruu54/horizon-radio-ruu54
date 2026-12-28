const key='horisRadioAirSession'
export function airMinutes(s) {
  return s.airMinutes===0?0:Number.isInteger(s.airMinutes)&&s.airMinutes>0?s.airMinutes:60
}
export function farewell(s) {
  const station=s.stationName?.trim()
  return ({
    id:'Sampai di sini dulu siaran kita. Terima kasih sudah menemani'+(station?' '+station:'')+'. Sampai jumpa lagi, dadah!',
    ja:'今日の放送はここまでです。'+(station?station+'を':'')+'聴いてくれてありがとう。また会いましょう。バイバイ！',
    cs:'Dnešní vysílání končí. Díky za poslech'+(station?' na '+station:'')+'. Mějte se krásně, ahoj!'
  })[s.language] || 'That’s our show for today. Thanks for spending time with us'+(station?' on '+station:'')+'. Until next time, bye-bye!'
}
export function readSession() {
  try {return JSON.parse(sessionStorage.getItem(key))} catch {return null}
}
export function airClock({start,prepare,fade,restore,stop,close}) {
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
    } else if(session && initial) {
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
  function tick(playing,now=Date.now()) {
    if(!settings || settings.enabled===false)return false
    if(!session) {
      if(!playing)return false
      begin(now)
    }
    const left=remaining(now)
    if(left<=0) {
      const bye=closing?.audio
      // End this show without disabling the station. Only playback starts another.
      stop(true)
      reset()

      if(bye && playing)close(bye,settings.djVolume??1)
      return false
    }
    if(left<=45 && playing && !closing) {
      const pending=closing={}
      prepare(farewell(settings)).then(result=>{
        if(result?.audio)pending.audio=result
      }).catch(()=>{})
    }
    if(left<=3 && playing && !fading){fading=true;fade(left)}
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

export function PlayerAirtime({R}) {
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
  const value=!minutes?'Unlimited':session?formatAirtime(session.end,now)+' left':formatAirtime(minutes*60000,0)
  return R.createElement(PlayerTimerControl,{R,value,minutes,idle:!session,setConfigured})
}

function PlayerTimerControl({R,value,minutes,idle,setConfigured}) {
  const h=R.createElement, dialog=R.useRef(null)
  const [draft,setDraft]=R.useState(minutes||60)
  const [error,setError]=R.useState('')
  const button={border:'1px solid #ffffff25',background:'#ffffff0b',borderRadius:10,color:'#fff',padding:'9px 12px',cursor:'pointer',font:'inherit'}
  const row={display:'flex',gap:8,alignItems:'center'}
  function open(){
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
      const videos=Array.from(document.querySelectorAll('video'))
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
      chrome.storage.local.set({horisFmSettings:{...latest,airMinutes:duration,airTimerRevision:Date.now()}},()=>{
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
    idle&&h('button',{type:'button',onClick:startStation,style:{...button,background:'#49468f',whiteSpace:'nowrap',padding:'6px 10px',fontSize:'13px'}},'▶ Start radio'),
    idle&&error&&!dialog.current?.open&&h('small',{role:'alert'},error),
    h('button',{type:'button',title:'Set airtime','aria-haspopup':'dialog','aria-label':'Set airtime, '+value,onClick:open,
      style:{...button,fontVariantNumeric:'tabular-nums',whiteSpace:'nowrap',fontSize:'13px',padding:'6px 9px'}},
      !idle&&h('span',{className:'hr-on-air-light','aria-hidden':'true'}),h('span',{role:idle?undefined:'timer'},value)),
    h('dialog',{ref:dialog,'aria-label':'Set airtime',onKeyDown:e=>e.stopPropagation(),
      onClick:e=>{if(e.target===dialog.current)dialog.current.close()},
      style:{position:'fixed',margin:0,padding:0,width:320,maxWidth:'94vw',background:'#17171f',color:'#fafaff',border:'1px solid #ffffff24',borderRadius:16,boxShadow:'0 12px 48px #0009',font:'14px system-ui',colorScheme:'dark'}},
      h('form',{style:{display:'grid',gap:14,padding:18},onSubmit:e=>{e.preventDefault();if(draft)apply(draft)}},
        h('div',{style:{...row,justifyContent:'space-between'}},h('strong',{style:{fontSize:17}},'Set airtime'),
          h('button',{type:'button','aria-label':'Close timer',style:{...button,padding:'3px 9px'},onClick:()=>dialog.current.close()},'×')),
        h('div',{style:row},...[15,30,60,120].map(n=>h('button',{key:n,type:'button',style:{...button,flex:1,padding:'8px 3px',background:draft===n?'#49468f':button.background},onClick:()=>setDraft(n)},n<60?n+' min':n/60+' hr'))),
        h('div',{style:row},input('Hours',99,Math.floor(draft/60),n=>n*60+draft%60),input('Minutes',59,draft%60,n=>draft-draft%60+n)),
        h('small',{style:{color:'#c6c6d4'}},idle?'Applies when you start the next show.':'Starts from now and saves this duration for future shows.'),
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
  const end=readSession()?.end
  const countdown=formatAirtime(end,now)
  return h('div',{className:'hr-editor'},
    h('b',null,'Airtime · '+(!minutes?'Unlimited':end?countdown+' left':'Starts with playback')),
    grid(field('Hours',h('input',{type:'number',min:0,max:99,disabled:!minutes,value:Math.floor(draft/60),
      onChange:e=>setDraft(Math.min(99,Math.max(0,Math.floor(+e.target.value)))*60+draft%60)})),
    field('Minutes',h('input',{type:'number',min:0,max:59,disabled:!minutes,value:draft%60,
      onChange:e=>setDraft(draft-draft%60+Math.min(59,Math.max(0,Math.floor(+e.target.value))))}))),
    grid(check('Unlimited airtime',!minutes,()=>patch({airMinutes:minutes?0:draft||60})),
      h('button',{type:'button',className:'hr-choice',disabled:!minutes||!draft||draft===minutes,
        onClick:()=>patch({airMinutes:draft})},'Apply duration')),
    hint('Default 1 hour. Changing the duration restarts the clock. Pauses count toward airtime. At zero, music stops and the DJ signs off. Play or resume a song to start a fresh show. Manual Standby keeps the radio off.'))
}
