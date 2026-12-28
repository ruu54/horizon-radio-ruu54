import {AirTimer} from './airtime.js'
import {expression,levels,cues} from './expression.js'
import {Jingle} from './jingle.js'
import {RegionLocation} from './location.js'
import {TopicPicker} from './topics.js'
import {Timing} from './timing.js'
import {config,voices,lengths,styles,scripts,chatgptScripts,speech,elevenModels,localModels,region,defaults,songTopics} from './studio.js'
import {localPresetConfig} from './local-tts.js'

export function Studio({react:R,settings:s,save,section,names,profiles}) {
  const h=R.createElement
  const [message,status]=R.useState('')
  const [busy,setBusy]=R.useState(false)
  const [lastError,setLastError]=R.useState('')
  const [chatgptState,setChatgptState]=R.useState({signedIn:false,user:null,hasPending:false})
  const [callbackInput,setCallbackInput]=R.useState('')
  const [showManual,setShowManual]=R.useState(false)
  R.useEffect(()=>{
    if(section!=='models')return
    let mounted=true
    chrome.storage.local.get('radioLastError',data=>{
      if(mounted)setLastError(data?.radioLastError || '')
    })
    chrome.runtime?.sendMessage?.({type:'CHATGPT_STATUS'})?.then?.(res=>{
      if(mounted && res && !res.error){
        setChatgptState(res)
        if(res.hasPending && !res.signedIn)setShowManual(true)
      }
    })?.catch?.(()=>{})
    return ()=>{mounted=false}
  },[section])
  const player=R.useRef(null)
  const current=R.useRef(s)
  current.current=s
  const {eleven,local,chatgpt,host,guest,model,text,dual}=config(s)
  const allowPair=!eleven || model==='eleven_v3'
  const stop=()=>{ player.current?.pause(); player.current=null }
  const attempt=R.useRef(0)
  R.useEffect(()=>{
    if(section==='voices') status('')
    return ()=>{attempt.current++;stop()}
  },[model,host,guest,s.language,s.djStyle,s.expressionLevel,s.voiceCues,s.previewCue])
  const patch=values=>save({...current.current,...values})
  const update=field=>e=>patch({[field]:e.target.value})
  const hint=t=>h('p',{className:'hr-note'},t)
  const button=(t,fn)=>h('button',{type:'button',disabled:busy,onClick:fn},t)
  const grid=(...items)=>h('div',{className:'hr-grid'},...items)
  const field=(label,control)=>h('label',{className:'hr-field'},label,control)
  const check=(label,checked,onChange)=>h('label',{className:'hr-choice'},h('input',{type:'checkbox',checked,onChange}),label)
  function select(label,value,entries,fn) {
    const options=entries.map(e=>typeof e==='string'?[e,e]:e)
    if(!options.some(([id])=>id===value)) options.unshift([value||'',value?value+' (not listed — choose another)':'Choose a voice…'])
    return field(label,h('select',{value:value||'',onChange:fn},...options.map(([id,name])=>h('option',{key:id,value:id,disabled:!id},name))))
  }
  function panel(...items) {
    return h('div',{className:'hr-studio',onKeyDown:e=>e.stopPropagation()},...items,
      h('div',{role:'status',className:'hr-status'},message))
  }
  async function refresh(isEleven) {
    const key=isEleven?'elevenKey':'apiKey'
    setBusy(true); status('Loading catalog…')
    try {
      const result=await chrome.runtime.sendMessage({type:'RADIO_CATALOG',data:{eleven:isEleven}})
      if(current.current[key]!==s[key]) throw Error('Key changed. Refresh again.')
      if(result.error) throw Error(result.error)
      if(isEleven) {
        const {models,list}=result
        const pick=id=>list.some(([v])=>v===id)
        const first=pick(s.elevenHost)?s.elevenHost:list[0][0]
        patch({elevenCatalog:result,elevenHost:first,elevenGuest:pick(s.elevenGuest)&&s.elevenGuest!==first?s.elevenGuest:list.find(([v])=>v!==first)?.[0] || ''})
        status(models.length+' models · '+list.length+' voices loaded. Choose your hosts in General.')
      } else {
        patch({googleCatalog:result})
        status(result.scripts.length+' script models · '+result.speech.length+' speech models listed. Check your selections.')
      }
    } catch(e){status(e.message)} finally {setBusy(false)}
  }
  if(section==='location')return panel(h(RegionLocation,{R,city:region(s),save:location=>patch({location,city:'',newsCity:'',newsCountry:''})}))
  if(section==='station') {
    return panel(
      grid(field('Station name',h('input',{value:s.stationName || '',maxLength:60,placeholder:'e.g. Midnight FM',onChange:update('stationName')})),
        field('Your name or nickname',h('input',{value:s.listenerName || '',maxLength:40,placeholder:'What should the DJ call you?',onChange:update('listenerName')}))),
      hint('The DJ occasionally uses one name in a break, with at least two ordinary breaks between mentions. Leave either blank to skip it.'),
      h(AirTimer,{R,s,patch,field,check,grid,hint}),
      h(Jingle,{R,s,patch,field,check,grid,hint}))
  }
  async function chatgptAction(type,data,pendingMsg) {
    setBusy(true); status(pendingMsg)
    try {
      const result=await chrome.runtime.sendMessage({type,data})
      if(result?.error) throw Error(result.error)
      if(type==='CHATGPT_SIGN_OUT'){
        setChatgptState({signedIn:false,user:null,hasPending:false})
        setShowManual(false); setCallbackInput('')
        patch({chatgptCatalog:null,...(current.current.scriptProvider==='ChatGPT'?{scriptProvider:'Gemini'}:{})})
        status('Signed out of ChatGPT.')
        return
      }
      if(type==='CHATGPT_MODELS'){
        const models=result?.models || []
        const keep=current.current.chatgptModel
        patch({chatgptCatalog:models,...(!models.includes(keep)&&models.length?{chatgptModel:models[0]}:{})})
        status(models.length+' ChatGPT models loaded.')
        return
      }
      setChatgptState({signedIn:!!result.signedIn,user:result.user || null,hasPending:false})
      setShowManual(false); setCallbackInput('')
      const models=result?.models || []
      const nextModel=current.current.chatgptModel && (!models.length || models.includes(current.current.chatgptModel))
        ? current.current.chatgptModel
        : (models[0] || chatgptScripts[0])
      patch({scriptProvider:'ChatGPT',chatgptModel:nextModel,...(models.length?{chatgptCatalog:models}:{})})
      status('Signed in to ChatGPT'+(result.user?.email?' as '+result.user.email:'')+'.'+(models.length?' '+models.length+' models loaded.':''))
    } catch(e){
      if(type==='CHATGPT_SIGN_IN') setShowManual(true)
      status(e.message)
    } finally { setBusy(false) }
  }
  async function refreshLocal(override=null) {
    setBusy(true); status('Connecting to local TTS server (auto-starting if installed)…')
    try {
      const targetPreset=override?.preset || current.current.localPreset
      const targetUrl=override?.url || current.current.localUrl || localPresetConfig(targetPreset).url
      const result=await chrome.runtime.sendMessage({type:'RADIO_CATALOG',data:{provider:'Local',preset:targetPreset,url:targetUrl}})
      if(result?.error) throw Error(result.error)
      const {models,list,autoStarted}=result
      const pick=id=>list.some(([v])=>v===id)
      const preset=localPresetConfig(targetPreset)
      const first=pick(current.current.localHost)?current.current.localHost:(pick(preset.host)?preset.host:list[0][0])
      const second=pick(current.current.localGuest)&&current.current.localGuest!==first
        ? current.current.localGuest
        : (pick(preset.guest)&&preset.guest!==first?preset.guest:(list.find(([v])=>v!==first)?.[0] || ''))
      const nextModel=models.includes(current.current.localModel)?current.current.localModel:models[0]
      patch({provider:'Local',localPreset:preset.id,localUrl:targetUrl,localCatalog:result,localModel:nextModel,localHost:first,localGuest:second})
      status((autoStarted?'Auto-started server! ':'')+models.length+' model(s) · '+list.length+' local voices loaded. Choose your hosts in General.')
    } catch(e){status(e.message)} finally {setBusy(false)}
  }
  function selectLocalPreset(presetId) {
    const preset=localPresetConfig(presetId)
    patch({provider:'Local',localPreset:preset.id,localUrl:preset.url,localModel:preset.model,localHost:preset.host,localGuest:preset.guest,localCatalog:null})
    refreshLocal({preset:preset.id,url:preset.url})
  }
  async function copyAutostartCommand() {
    const extId=chrome.runtime?.id || '<extension-id>'
    const cmd='local-tts\\install-autostart.bat '+extId
    try {
      await navigator.clipboard.writeText(cmd)
      status('Copied: '+cmd+' — run it once in Horizon Radio folder, then reload the extension.')
    } catch {
      status('Run once in Horizon Radio folder: '+cmd)
    }
  }
  if(section==='models') {
    const google=s.googleCatalog
    const chatgptChoices=s.chatgptCatalog?.length?s.chatgptCatalog:chatgptScripts
    const identityLabel=chatgptState.user?.email || chatgptState.user?.name || 'your ChatGPT account'
    const activePreset=localPresetConfig(s.localPreset)
    const speechOptions=eleven?s.elevenCatalog?.models || elevenModels:local?(s.localCatalog?.models?.length?s.localCatalog.models:localModels):google?.speech?.length?google.speech:speech
    return panel(
      lastError && hint('Last broadcast error · '+lastError),
      field('Script provider',grid(
        h('button',{type:'button',disabled:busy,'aria-pressed':!chatgpt,onClick:()=>patch({scriptProvider:'Gemini'})},'Google Gemini'),
        h('button',{type:'button',disabled:busy,'aria-pressed':chatgpt,onClick:()=>patch({scriptProvider:'ChatGPT'})},'ChatGPT (Sign in)'))),
      grid(chatgpt
          ? select('Script · ChatGPT',text,chatgptChoices,update('chatgptModel'))
          : select('Script · Google Gemini',text,google?.scripts || scripts,update('textModel')),
        select('Speech provider',s.provider || 'Gemini',['Gemini','ElevenLabs','Local'],update('provider'))),
      select('Speech model',model,speechOptions,update(eleven?'elevenModel':local?'localModel':'ttsModel')),
      hint('Refresh to check available models. Defaults are built in. Live calls use Gemini separately.'),
      grid(button('Refresh Gemini models',()=>refresh(false)),button('Load ElevenLabs models & voices',()=>refresh(true))),
      h('div',{className:'hr-editor'},
        h('b',null,'Local TTS (Kokoro / Edge TTS)'),
        hint('Use a free local server for DJ voices & spoken IDs ($0 TTS credits). Live calls still use Gemini Live.'),
        grid(
          h('button',{type:'button',disabled:busy,'aria-pressed':local && activePreset.id==='kokoro',onClick:()=>selectLocalPreset('kokoro')},'Kokoro 82M (CPU · :8880)'),
          h('button',{type:'button',disabled:busy,'aria-pressed':local && activePreset.id==='edge',onClick:()=>selectLocalPreset('edge')},'Edge TTS (Free · :5050)')),
        field('Local TTS server URL',h('input',{
          value:s.localUrl ?? activePreset.url,
          placeholder:'http://127.0.0.1:8880',
          onChange:e=>patch({localUrl:e.target.value})
        })),
        grid(button('Test & load local voices',()=>refreshLocal()),button('Copy auto-start setup command',copyAutostartCommand)),
        hint('Run local-tts\\install-autostart.bat once to let those buttons auto-start the server silently in the background.')),
      h('div',{className:'hr-editor'},
        h('b',null,'Sign in with ChatGPT'),
        hint(chatgptState.signedIn
          ? 'Signed in as '+identityLabel+'. DJ scripts & web search use your ChatGPT Plus/Pro plan.'
          : 'Uses your ChatGPT Plus/Pro plan for DJ scripts & web search. Voice TTS and Live Calls still use Gemini or ElevenLabs.'),
        chatgptState.signedIn
          ? grid(button('Refresh ChatGPT models',()=>chatgptAction('CHATGPT_MODELS',null,'Loading ChatGPT models…')),
              button('Sign out',()=>chatgptAction('CHATGPT_SIGN_OUT',null,'Signing out…')))
          : button('Sign in with ChatGPT',()=>chatgptAction('CHATGPT_SIGN_IN',null,'Waiting for ChatGPT sign-in in the new tab…')),
        showManual && !chatgptState.signedIn && h('div',{className:'hr-picker'},
          field('Paste callback URL (http://127.0.0.1:1455/auth/callback?...)',h('input',{
            value:callbackInput,
            placeholder:'http://127.0.0.1:1455/auth/callback?code=...',
            onChange:e=>setCallbackInput(e.target.value)
          })),
          button('Complete sign-in',()=>chatgptAction('CHATGPT_COMPLETE_CALLBACK',{url:callbackInput},'Completing ChatGPT sign-in…')))),
      field('ElevenLabs API key · optional',h('input',{type:'password',autoComplete:'off',placeholder:'Required for ElevenLabs speech',value:s.elevenKey || '',
        onChange:e=>patch({elevenKey:e.target.value.trim(),elevenCatalog:null,elevenHost:'',elevenGuest:''})})),
      hint('Keys are saved in local extension storage. Allow voice and model listing plus speech generation. Choose Eleven v3 for two hosts.'))
  }
  async function preview(id) {
    const ticket=++attempt.current
    stop(); setBusy(true); status('Preparing voice sample…')
    try {
      const result=await chrome.runtime.sendMessage({type:'TEST_VOICE',data:{voice:id}})
      if(ticket!==attempt.current)return
      if(!result.audio) throw Error(result.error || 'No audio returned.')
      const latest=config(current.current)
      if(latest.model!==model || ![latest.host,latest.guest].includes(id)) return status('')
      const audio=new Audio('data:'+result.mime+';base64,'+result.audio)
      player.current=audio
      audio.onended=()=>status('')
      await audio.play()
      status(result.fromCache?'Playing cached preview':'Playing preview')
    } catch(e){status(e.message)} finally {setBusy(false)}
  }
  if(section==='voices') {
    const exp=expression(s)
    const preset=localPresetConfig(s.localPreset)
    const rawLocalChoices=s.localCatalog?.list?.length?s.localCatalog.list:preset.list
    const langPrefix=s.language && s.language!=='en'?s.language+'-':'en-'
    const localChoices=preset.id==='edge'
      ? [...rawLocalChoices].sort((a,b)=>(b[0].toLowerCase().startsWith(langPrefix)?1:0)-(a[0].toLowerCase().startsWith(langPrefix)?1:0))
      : rawLocalChoices
    const choices=eleven?s.elevenCatalog?.list || []:local?localChoices:Object.entries(voices).map(([id,v])=>{
      const alias=profiles.find(p=>p.id===id)?.personaNames[s.language==='id'?'en':s.language]
      return [id,[alias,v.name,v.tone].filter(Boolean).join(' · ')]
    })
    const main=eleven?'elevenHost':local?'localHost':'djVoice'
    const second=eleven?'elevenGuest':local?'localGuest':'secondaryDjVoice'
    return panel(hint((eleven?'ElevenLabs':local?'Local TTS':'Gemini')+' · '+model+' · '+choices.length+' voices. Change provider in Advanced.'),
      !choices.length?hint('Add a key and load ElevenLabs voices in Advanced Settings.'):
        grid(select('Primary host',host,choices,e=>patch({[main]:e.target.value,...(guest===e.target.value?{[second]:host}:{})})),
          dual && select('Co-host',guest,choices.filter(([id])=>id!==host),update(second))),
      allowPair?check('Two hosts · alternate voices',dual,()=>patch({dualDjMode:!dual,[second]:guest && guest!==host?guest:choices.find(([id])=>id!==host)?.[0] || ''})):
        hint('Single host. Select eleven_v3 for a co-host.'),
      dual && !guest && hint('Choose a second voice before broadcasting.'),
      exp.supported?h('div',{className:'hr-editor'},
        field('DJ expression · '+levels[exp.level],h('input',{type:'range',min:0,max:3,value:exp.level,'aria-label':'DJ expression','aria-valuetext':levels[exp.level],onChange:e=>patch({expressionLevel:+e.target.value})})),
        hint('Off / Subtle / Natural / Animated. The script writer chooses reactions that fit each moment.'),
        exp.level>0 && h('div',{className:'hr-topics'},...cues.map(c=>check(c[0].toUpperCase()+c.slice(1),exp.allowed.includes(c),()=>patch({voiceCues:exp.allowed.includes(c)?exp.allowed.filter(v=>v!==c):[...exp.allowed,c]})))),
        exp.level>0 && exp.allowed.length>0 && select('Reaction for voice previews',exp.allowed.includes(s.previewCue)?s.previewCue:exp.allowed[0],exp.allowed,update('previewCue')),
        !exp.native && hint('Preview model cue support varies. Use Gemini 3.8 TTS for native reactions.')):
        !local && !eleven && hint('Select Gemini 3.8 TTS in Advanced for expressive reactions.'),
      grid(host && button('▶ Preview host',()=>preview(host)),dual && guest && button('▶ Preview co-host',()=>preview(guest)),button('Stop preview',()=>{stop();status('')})),
      hint(local?'Runs locally via your TTS server (no cloud TTS credits). Samples are cached locally.':'New previews use provider credits. Samples are cached locally.'))
  }
  const index=s.lengthIndex ?? 1, every=s.every || 1
  const randomEvery=!!s.randomEvery, randomLength=!!s.randomLength
  const midSongRandom=s.midSongRandom!==false, midSongEvery=s.midSongEvery ?? 3
  const midLength=s.midSongLengthIndex ?? 0, randomMidLength=!!s.midSongRandomLength
  const hasSongTopic=(s.elements ?? defaults).some(id=>songTopics.includes(id) && !s.hiddenTopics?.includes(id))
  const slider=(name,value,min,max,key,caption,disabled=false)=>field(
    h('span',null,name,h('strong',null,caption)),
    h('input',{type:'range',min,max,step:1,value,disabled,onChange:e=>patch({[key]:+e.target.value})}))
  return panel(
    grid(
      h('div',{className:'hr-picker'},
        slider('Frequency',every,1,8,'every',randomEvery?'Randomized · 1–4 songs':every===1?'Every song':'Every '+every+' songs',randomEvery),
        check('Randomize frequency',randomEvery,()=>patch({randomEvery:!randomEvery}))),
      h('div',{className:'hr-picker'},
        slider('Length',index,0,3,'lengthIndex',randomLength?'Randomized · Short–Deep':lengths[index][0]+' · '+lengths[index][1]+' s',randomLength),
        check('Randomize length',randomLength,()=>patch({randomLength:!randomLength})))),
    hint('Short  /  Medium  /  Long  /  Deep conversation. Times are approximate. Music waits for the voice to finish.'),
    h('div',{className:'hr-editor'},
      h('b',null,'Mid-song drop-ins'),
      grid(h('div',{className:'hr-picker'},
        slider('Drop-in frequency',midSongEvery,0,8,'midSongEvery',midSongRandom?'Randomized · 1–3 songs':midSongEvery===0?'Off':midSongEvery===1?'Every song':'Every '+midSongEvery+' songs',midSongRandom),
        check('Randomize mid-song drop-ins',midSongRandom,()=>patch({midSongRandom:!midSongRandom}))),
        h('div',{className:'hr-picker'},
          slider('Drop-in length',midLength,0,3,'midSongLengthIndex',randomMidLength?'Randomized · Short–Deep':lengths[midLength][0]+' · '+lengths[midLength][1]+' s',randomMidLength),
          check('Randomize drop-in length',randomMidLength,()=>patch({midSongRandomLength:!randomMidLength})))),
      hint('The full 15–25 second welcome plays in the second half of your first song, even over vocals. On short tracks it can play before the music. Refreshing repeats the welcome and keeps your timer.'),
      check('Smart timing · protect song highlights',s.protectVocals!==false,()=>patch({protectVocals:s.protectVocals===false})),
      hint('Checks offline SALAMI section annotations, caption timing and researched sections. Highlight protection applies after the welcome. Short drop-ins can also use a repeated refrain, away from its opening and ending. One extra text model search per selected song may cost credits. Uncertain or crowded passages are skipped. Timing is approximate.'),
      hint('Frequency applies once per song. Selected songs can get up to two drop-ins from 3 minutes and three from 5 minutes. A longer comment can use two slots with at least 25 seconds of music between parts. Only new comments require another generation.'),
      hint('Drop-ins cover the current song. Random length picks a duration that fits. Fixed lengths are skipped if there is too little time before the next transition.'),
      !hasSongTopic && hint('Enable at least one song-related topic below for more drop-ins after the welcome.')),
    grid(...Object.entries(names).map(([key,name])=>h('button',{key,type:'button','aria-pressed':name===s.djStyle,onClick:()=>patch({djStyle:name})},name,h('small',null,styles[key])))),
    s.djStyle===names.CUSTOM && field('Custom personality',h('textarea',{rows:2,value:s.customStylePrompt || '',onChange:update('customStylePrompt')})),
    h('b',null,'Commentary topics'),
    hint('Choose what the DJ can discuss. Set the timing for each choice below. Weather and news require Google Search results.'),
    h(TopicPicker,{R,s,patch}),
    h(Timing,{R,s,patch}),
    field('Custom instructions · all characters',h('textarea',{rows:3,value:s.instructions || '',onChange:update('instructions'),placeholder:'For example, call the station Horizon FM and avoid spoilers.'})))
}
