import {config} from './studio.js'
import {finishMusicalJingle} from './jingle-audio.js'

function defaultStationLine(s) {
  const name=s.stationName?.trim()
  if(!name)return ''
  const prefix={id:'Anda sedang mendengarkan ',cs:'Posloucháte ',ja:'お聴きの放送局は ',en:"You're listening to "}
  return (prefix[s.language] || prefix.en)+name+(s.language==='ja'?'です。':'.')
}

export function stationLine(s) {
  return s.jingleText?.trim() || defaultStationLine(s)
}

function readFile(file) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onerror=()=>reject(Error('Could not read that file.'))
    reader.onload=()=>resolve(reader.result)
    reader.readAsDataURL(file)
  })
}

export function Jingle({R,s,patch,field,check,grid,hint}) {
  const h=R.createElement
  const [draft,setDraft]=R.useState(null)
  const [saved,setSaved]=R.useState(null)
  const [busy,setBusy]=R.useState('')
  const [message,status]=R.useState('')
  const [queued,setQueued]=R.useState(false)
  const file=R.useRef(null)
  const player=R.useRef(null)
  const name=s.stationName?.trim() || ''
  const defaultLine=defaultStationLine(s)
  const line=stationLine(s)
  const {model,host}=config(s)
  const button=(label,onClick,disabled=false)=>h('button',{type:'button',onClick,disabled:!!busy || disabled},label)
  R.useEffect(()=>{
    let live=true
    if(s.clipId)chrome.storage.local.get('radioStationClip',result=>{
      if(live && result.radioStationClip?.id===s.clipId)setSaved(result.radioStationClip)
    })
    return ()=>{live=false}
  },[s.clipId])
  R.useEffect(()=>{
    let live=true
    chrome.storage.local.get('radioForceJingle',result=>{
      if(live)setQueued(!!result?.radioForceJingle)
    })
    const onChange=changes=>{
      if('radioForceJingle' in changes)setQueued(!!changes.radioForceJingle.newValue)
    }
    chrome.storage.onChanged?.addListener?.(onChange)
    return ()=>{live=false;chrome.storage.onChanged?.removeListener?.(onChange)}
  },[])
  async function prepare(modeOrUpload='spoken'){
    const isUpload=modeOrUpload && typeof modeOrUpload==='object'
    const isMusical=modeOrUpload==='musical'
    setBusy(isMusical?'Composing musical jingle (usually 15–30 s)…':'Preparing audio…')
    status('');setDraft(null)
    try {
      let src,label
      if(isUpload){
        if(modeOrUpload.size>1048576 || !modeOrUpload.type.startsWith('audio/'))throw Error('Choose an audio file up to 1 MB.')
        src=await readFile(modeOrUpload)
        label=modeOrUpload.name
      }else if(isMusical){
        const result=await chrome.runtime.sendMessage({type:'STATION_JINGLE',data:{style:s.jingleStyle || '',text:s.jingleText || ''}})
        if(!result?.audio)throw Error(result?.error || 'Could not generate musical jingle.')
        setBusy('Finishing intro & outro…')
        const finished=await finishMusicalJingle(result.audio,result.mime)
        src=finished.src
        label='Musical jingle · '+(name || line.slice(0,32))
      }else{
        const result=await chrome.runtime.sendMessage({type:'STATION_ID',data:{text:s.jingleText || ''}})
        if(!result.audio)throw Error(result.error || 'Could not generate audio.')
        src='data:'+result.mime+';base64,'+result.audio
        label=line
      }
      const audio=new Audio()
      await new Promise((resolve,reject)=>{
        audio.onloadedmetadata=resolve
        audio.onerror=()=>reject(Error('Cannot play this format. Try MP3 or WAV.'))
        audio.src=src
      })
      if(!Number.isFinite(audio.duration)||audio.duration<=0||audio.duration>12 || src.length>1400000)
        throw Error('Choose a clip up to 12 seconds and 1 MB.')
      setDraft({src,label,id:crypto.randomUUID(),name,seconds:audio.duration.toFixed(1)})
    }catch(e){status(e.message)}finally{setBusy('')}
  }
  async function save(){
    setBusy('Saving jingle…')
    try{
      await chrome.storage.local.set({radioStationClip:draft,radioForceJingle:true})
      setSaved(draft);setDraft(null);setQueued(true)
      patch({clipId:draft.id,clipName:name,jingles:true})
      status('Saved and enabled. Queued to play on the next DJ break.')
    }catch{status('Could not save. Clear the voice preview cache and try again.')}
    finally{setBusy('')}
  }
  async function toggleQueue(){
    if(queued){
      await chrome.storage.local.remove?.('radioForceJingle')
      setQueued(false);status('')
    }else{
      await chrome.storage.local.set({radioForceJingle:true})
      setQueued(true);status('Jingle queued to play on the next DJ break.')
    }
  }
  const clip=draft || saved
  const matching=s.clipId && name===s.clipName
  const builtin=!name && !s.clipId && s.language!=='id'
  return h('div',{className:'hr-editor'},
    h('b',null,'Station jingle'),
    hint('Generate a custom musical jingle, a spoken ID with your primary voice, or upload your own clip. Up to 12 seconds and 1 MB.'),
    line && hint('“'+line+'” · Musical: lyria-3-clip-preview (paid Gemini API, auto-finished to ≤ 12 s) · Spoken: '+model+'. Generation uses provider credits.'),
    grid(
      field('Jingle lyrics / tagline · optional',h('input',{
        value:s.jingleText || '',
        maxLength:160,
        placeholder:defaultLine || 'e.g. R Station — nonstop late-night vibes!',
        onChange:e=>patch({jingleText:e.target.value})
      })),
      field('Musical jingle style · optional',h('input',{
        value:s.jingleStyle || '',
        maxLength:140,
        placeholder:'e.g. upbeat indie pop, synth chime, bright vocal',
        onChange:e=>patch({jingleStyle:e.target.value})
      }))),
    h('div',{className:'hr-jingle-actions'},
      button('Generate musical jingle',()=>prepare('musical'),!line),
      button('Generate spoken ID',()=>prepare('spoken'),!line || !host),
      button('Upload audio',()=>file.current.click())),
    h('input',{type:'file',hidden:true,style:{display:'none'},ref:file,accept:'audio/*',onChange:e=>{
      const upload=e.target.files?.[0]
      e.target.value=''
      if(upload)prepare(upload)
    }}),
    !line && hint('Enter a station name or custom jingle lyrics to generate.'),
    clip && h('div',{className:'hr-picker'},
      hint((draft?'Preview':'Saved')+' · '+clip.label+' · '+clip.seconds+' s'),
      h('audio',{controls:true,ref:player,src:clip.src,style:{width:'100%'}}),
      draft?grid(button('Save & enable jingle',save,name!==draft.name),button('Discard preview',()=>setDraft(null))):
        button('Remove saved jingle',async()=>{
          await chrome.storage.local.remove?.(['radioStationClip','radioForceJingle'])
          patch({clipId:null,clipName:null,jingles:false})
          setSaved(null);setQueued(false);status('')
        })),
    (clip && name!==clip.name) && hint('Station name changed. Generate or upload a replacement to match.'),
    (matching || builtin) && check(matching?'Play my jingle occasionally':'Occasional legacy Horizon Radio jingles after songs',!!s.jingles,()=>patch({jingles:!s.jingles})),
    (matching || builtin) && s.jingles && button(queued?'Jingle queued for next break (cancel)':'Queue jingle for next break',toggleQueue),
    hint('Plays after songs finish. At least two DJ breaks between jingles. Adjust chance and cooldown below Topic timing.'),
    h('div',{role:'status'},busy || message))
}
