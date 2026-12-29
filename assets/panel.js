import {AirTimer} from './airtime.js'
import {expression,levels,cues} from './expression.js'
import {Jingle} from './jingle.js'
import {RegionLocation} from './location.js'
import {TopicPicker} from './topics.js'
import {Timing} from './timing.js'
import {config,voices,lengths,styles,scripts,chatgptScripts,speech,elevenModels,localModels,cloudTtsModels,azureModels,region,defaults,songTopics} from './studio.js'
import {localPresetConfig} from './local-tts.js'
import {filterCloudVoices,DEFAULT_CLOUD_VOICES} from './cloud-tts.js'
import {AZURE_REGIONS,AZURE_TIERS,DEFAULT_AZURE_VOICES,filterAzureVoices} from './azure-tts.js'

export function Studio({react:R,settings:s,save,section,names,profiles,view,openSetup,initialProvider}) {
  const h=R.createElement
  const [message,status]=R.useState('')
  const [selectedProvider,pickProvider]=R.useState(initialProvider||'Gemini')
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
  const {eleven,local,cloudTts,azure,chatgpt,host,guest,model,text,dual}=config(s)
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
  const box=(title,...parts)=>h('div',{className:'fm-box'},h('h2',null,title),...parts)
  const split=(left,right)=>h('div',{className:'fm-split'},left,right)
  function panel(...items) {
    if(section==='station'){
      const [identity,note,clock,jingle]=items
      items=view==='jingles'?[split(jingle,box('Jingle timing',h(Timing,{R,s,patch,jingles:true})))]:[split(box('Station identity',identity,note),clock)]
    }
    if(section==='voices'){
      const [info,voices,pair,warning,expression,preview,note]=items
      items=[split(box('Host lineup',info,voices,pair,warning,preview,note),box('Delivery',expression))]
    }
    if(section==='show'){
      const [breaks,note,drops,characters,custom,heading,brief,topics,timing,instructions]=items
      if(view==='persona')items=[split(box('On-air character',characters,custom),box('Direction for the DJ',instructions))]
      if(view==='schedule')items=[split(box('Between songs',breaks,note),drops)]
      if(view==='topics')items=[split(box('Commentary topics',brief,topics),box('Topic probabilities',timing))]
    }
    return h('div',{className:'hr-studio',onKeyDown:e=>e.stopPropagation()},...items,
      h('div',{role:'status',className:'hr-status'},message))
  }
  function elevenControls(){
    const list=s.elevenCatalog?.list||[]
    const selected=s.elevenModel||elevenModels[0]
    const activate=values=>patch({provider:'ElevenLabs',...values})
    function picker(label,key,other){
      const id=s[key]||''
      const options=list.filter(([v])=>v!==s[other])
      if(id&&!options.some(([v])=>v===id))options.unshift([id,'Saved ID · '+id.slice(-5)])
      return h('div',{className:'hr-editor',key},
        options.length>0&&select(label,id,options,e=>activate({[key]:e.target.value})),
        id&&button('Check '+label.toLowerCase()+' voice',async()=>{
          setBusy(true);status('Checking Voice ID…')
          try{
            const result=await chrome.runtime.sendMessage({type:'RADIO_CATALOG',data:{eleven:true,checkVoice:id,elevenKey:s.elevenKey}})
            if(result.error)throw Error(result.error)
            if(current.current[key]===id)status('Voice found · '+result.name+' · Speech generation has not been tested.')
          }catch(e){status(e.message)}finally{setBusy(false)}
        }),
        h(VoiceId,{R,label,other:s[other],apply:value=>activate({[key]:value})}))
    }
    return h('div',{className:'hr-editor'},
      !s.elevenKey&&hint('Add your key in Advanced → API credentials → ElevenLabs.'),
      view==='credentials'?eleven?h('strong',null,'✓ ElevenLabs is your speech provider'):
        button('Use ElevenLabs',()=>activate({})):
        s.elevenKey&&button('Load ElevenLabs voices',()=>refresh(true)),
      select('ElevenLabs model',selected,s.elevenCatalog?.models||elevenModels,e=>activate({elevenModel:e.target.value})),
      hint('Choose a voice from the loaded list or paste a Voice ID from ElevenLabs. Choosing a voice or model activates ElevenLabs.'),
      picker('Primary host','elevenHost','elevenGuest'),
      selected==='eleven_v3'&&s.dualDjMode&&picker('Co-host','elevenGuest','elevenHost'))
  }
  async function refresh(isEleven) {
    const key=isEleven?'elevenKey':'apiKey'
    setBusy(true); status('Loading catalog…')
    try {
      const result=await chrome.runtime.sendMessage({type:'RADIO_CATALOG',data:{eleven:isEleven,...(isEleven?{elevenKey:s.elevenKey}:{})}})
      if(current.current[key]!==s[key]) throw Error('Key changed. Refresh again.')
      if(result.error) throw Error(result.error)
      if(isEleven) {
        const {models,list}=result
        const first=current.current.elevenHost||list[0]?.[0]||''
        const second=current.current.elevenGuest
        patch({elevenCatalog:result,elevenHost:first,elevenGuest:second&&second!==first?second:''})
        status(list.length+' voices loaded. '+(result.fallback?'Showing built-in models. ':'')+(!list.length?'Paste a Voice ID below.':''))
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
      status('Copied: '+cmd+' — run it once in the extension folder, then reload the extension.')
    } catch {
      status('Run once in the extension folder: '+cmd)
    }
  }
  async function refreshCloudTts() {
    const key=(current.current.googleCloudTtsKey || '').trim()
    setBusy(true); status('Loading Google Cloud TTS voices…')
    try {
      const result=await chrome.runtime.sendMessage({type:'RADIO_CATALOG',data:{provider:'GoogleCloud',apiKey:key}})
      if(result?.error) throw Error(result.error)
      if(current.current.googleCloudTtsKey!==key)throw Error('Key changed. Refresh again.')
      const models=result.models?.length?result.models:cloudTtsModels
      const nextModel=models.includes(current.current.cloudTtsModel)?current.current.cloudTtsModel:models[0]
      const pairs=filterCloudVoices(result.voices,nextModel,current.current.language || 'en')
      const pick=id=>pairs.some(([v])=>v===id)
      const first=pick(current.current.cloudTtsHost)?current.current.cloudTtsHost:(pairs[0]?.[0] || '')
      const second=pick(current.current.cloudTtsGuest)&&current.current.cloudTtsGuest!==first
        ? current.current.cloudTtsGuest
        : (pairs.find(([v])=>v!==first)?.[0] || '')
      patch({googleCloudCatalog:result,cloudTtsModel:nextModel,cloudTtsHost:first,cloudTtsGuest:second})
      status(models.length+' tiers · '+result.voices.length+' Google Cloud voices loaded. Choose your hosts in General.')
    } catch(e){status(e.message)} finally {setBusy(false)}
  }
  async function refreshAzure() {
    const apiKey=(current.current.azureKey || '').trim()
    const reg=(current.current.azureRegion || 'eastus').trim() || 'eastus'
    setBusy(true); status('Loading Azure Speech voices…')
    try {
      const result=await chrome.runtime.sendMessage({type:'RADIO_CATALOG',data:{provider:'Azure',apiKey,region:reg}})
      if(result?.error) throw Error(result.error)
      if(current.current.azureKey!==apiKey||(current.current.azureRegion?.trim()||'eastus')!==reg)throw Error('Key or region changed. Refresh again.')
      const models=result.models?.length?result.models:azureModels
      const nextModel=models.includes(current.current.azureModel)?current.current.azureModel:models[0]
      const pairs=filterAzureVoices(result.voices,nextModel,current.current.language || 'en')
      const pick=id=>pairs.some(([v])=>v===id)
      const first=pick(current.current.azureHost)?current.current.azureHost:(pairs[0]?.[0] || '')
      const second=pick(current.current.azureGuest)&&current.current.azureGuest!==first
        ? current.current.azureGuest
        : (pairs.find(([v])=>v!==first)?.[0] || '')
      patch({azureRegion:reg,azureCatalog:result,azureModel:nextModel,azureHost:first,azureGuest:second})
      status(models.length+' tier(s) · '+result.voices.length+' Azure voices loaded. Choose your hosts & styles in General.')
    } catch(e){status(e.message)} finally {setBusy(false)}
  }
  function onSpeechModelChange(e) {
    const val=e.target.value
    if(eleven) return patch({elevenModel:val})
    if(local) return patch({localModel:val})
    if(cloudTts){
      const pairs=filterCloudVoices(current.current.googleCloudCatalog?.voices || DEFAULT_CLOUD_VOICES,val,current.current.language || 'en')
      const pick=id=>pairs.some(([v])=>v===id)
      const first=pick(current.current.cloudTtsHost)?current.current.cloudTtsHost:(pairs[0]?.[0] || '')
      const second=pick(current.current.cloudTtsGuest)&&current.current.cloudTtsGuest!==first
        ? current.current.cloudTtsGuest
        : (pairs.find(([v])=>v!==first)?.[0] || '')
      return patch({cloudTtsModel:val,cloudTtsHost:first,cloudTtsGuest:second})
    }
    if(azure){
      const pairs=filterAzureVoices(current.current.azureCatalog?.voices || DEFAULT_AZURE_VOICES,val,current.current.language || 'en')
      const pick=id=>pairs.some(([v])=>v===id)
      const first=pick(current.current.azureHost)?current.current.azureHost:(pairs[0]?.[0] || '')
      const second=pick(current.current.azureGuest)&&current.current.azureGuest!==first
        ? current.current.azureGuest
        : (pairs.find(([v])=>v!==first)?.[0] || '')
      return patch({azureModel:val,azureHost:first,azureGuest:second})
    }
    return patch({ttsModel:val})
  }
  if(section==='models') {
    const google=s.googleCatalog
    const chatgptChoices=s.chatgptCatalog?.length?s.chatgptCatalog:chatgptScripts
    const identityLabel=chatgptState.user?.email || chatgptState.user?.name || 'your ChatGPT account'
    const activePreset=localPresetConfig(s.localPreset)
    const speechOptions=eleven?s.elevenCatalog?.models || elevenModels
      : local?(s.localCatalog?.models?.length?s.localCatalog.models:localModels)
      : cloudTts?(s.googleCloudCatalog?.models?.length?s.googleCloudCatalog.models:cloudTtsModels)
      : azure?(AZURE_TIERS.filter(([id])=>(s.azureCatalog?.models || ['neural']).includes(id)))
      : google?.speech?.length?google.speech:speech
    const services={
      Gemini:['Google Gemini','apiKey','googleCatalog','Scripts, Gemini speech and live studio calls. Live calls use this key even when you choose another DJ voice.','Refresh Gemini models',()=>refresh(false)],
      ElevenLabs:['ElevenLabs','elevenKey','elevenCatalog','Speech and voice previews. Allow access to models, voices and speech generation.','Load ElevenLabs models & voices',()=>refresh(true)],
      GoogleCloud:['Google Cloud TTS','googleCloudTtsKey','googleCloudCatalog','Speech only. Use a Google Cloud key with Text-to-Speech enabled. This is separate from Gemini.','Load Google Cloud voices',refreshCloudTts],
      Azure:['Azure Speech','azureKey','azureCatalog','Speech only. The key and region must belong to the same Azure Speech resource.','Load Azure voices',refreshAzure]
    }
    const voiceId=s.provider||'Gemini'
    const role=id=>[(!chatgpt&&id==='Gemini')&&'Scripts',voiceId===id&&'Speech',id==='Gemini'&&'Live calls'].filter(Boolean).join(' · ')
    const summary=id=>id==='ChatGPT'?(chatgptState.signedIn?'Signed in':'Sign-in required'):id==='Local'?'Local server':s[services[id]?.[1]]?.trim()?'Key saved':'No key'
    if(view==='credentials'){
      const id=services[selectedProvider]?selectedProvider:'Gemini'
      const [title,key,catalog,note,action,load]=services[id]
      return panel(h('div',{className:'fm-key-layout'},
        h('nav',{'aria-label':'API providers',className:'fm-key-nav'},
          ...Object.keys(services).map(code=>h('button',{type:'button',key:code,disabled:busy,'aria-pressed':code===id,
            onClick:()=>{pickProvider(code);status('')}},
            h('span',null,services[code][0]),h('small',{'data-saved':!!s[services[code][1]]?.trim()},summary(code))))),
        box(title,role(id)&&h('strong',{className:'fm-role'},role(id)),hint(note),
          field(title+' API key',h('input',{key,type:'password',autoComplete:'off',spellCheck:false,disabled:busy,
            placeholder:'Paste your key',value:s[key]||'',onChange:e=>{
              status('')
              patch({[key]:e.target.value.trim(),[catalog]:null})
            }})),
          id==='Azure'&&field('Azure Speech region',h('input',{list:'hr-azure-regions',disabled:busy,value:s.azureRegion??'eastus',onChange:e=>patch({azureRegion:e.target.value.trim(),azureCatalog:null})})),
          id==='Azure'&&h('datalist',{id:'hr-azure-regions'},...AZURE_REGIONS.map(r=>h('option',{key:r,value:r}))),
          h('button',{type:'button',className:'fm-load',disabled:busy||!s[key]?.trim(),onClick:load},action),
          id==='ElevenLabs'&&elevenControls(),
          id==='Gemini'&&h('a',{href:'https://aistudio.google.com/app/apikey',target:'_blank',rel:'noreferrer'},'Get a Gemini API key ↗'),
          hint('Keys are masked and saved in local extension storage. Clear the field to remove a key. Loading the catalog checks access without changing your selected provider.'))))
    }
    if(view!=='connections'){
      const manage=id=>h('button',{type:'button',className:'fm-manage',onClick:()=>openSetup(id)},summary(id)+' · '+(services[id]?'Manage key':'Open setup')+' →')
      return panel(lastError&&hint('Last broadcast error · '+lastError),
        split(box('01   Script writing',field('Script provider',grid(
          h('button',{type:'button','aria-pressed':!chatgpt,onClick:()=>patch({scriptProvider:'Gemini'})},'Google Gemini'),
          h('button',{type:'button','aria-pressed':chatgpt,onClick:()=>patch({scriptProvider:'ChatGPT'})},'ChatGPT'))),
          chatgpt?select('Script · ChatGPT',text,chatgptChoices,update('chatgptModel')):select('Script · Google Gemini',text,google?.scripts||scripts,update('textModel')),
          manage(chatgpt?'ChatGPT':'Gemini')),
        box('02   Speech synthesis',select('Speech provider',voiceId,['Gemini','ElevenLabs','Local',['GoogleCloud','Google Cloud TTS'],['Azure','Azure Neural TTS']],update('provider')),
          select('Speech model',model,speechOptions,onSpeechModelChange),manage(voiceId))),
        hint('Change hosts under General → Presenters. Live studio calls always use Gemini.'))
    }
    return panel(split(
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
      ))
  }
  async function preview(id) {
    const ticket=++attempt.current
    stop(); setBusy(true); status('Preparing voice sample…')
    try {
      const result=await chrome.runtime.sendMessage({type:'TEST_VOICE',data:{voice:id,previewSettings:eleven?{provider:'ElevenLabs',elevenKey:s.elevenKey,elevenModel:model,elevenHost:id,language:s.language,djStyle:s.djStyle,expressionLevel:s.expressionLevel,voiceCues:s.voiceCues,previewCue:s.previewCue}:undefined}})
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
    const cloudChoices=filterCloudVoices(s.googleCloudCatalog?.voices || DEFAULT_CLOUD_VOICES,model,s.language || 'en')
    const azureChoices=filterAzureVoices(s.azureCatalog?.voices || DEFAULT_AZURE_VOICES,model,s.language || 'en')
    const choices=eleven?s.elevenCatalog?.list || []:local?localChoices:cloudTts?cloudChoices:azure?azureChoices:Object.entries(voices).map(([id,v])=>{
      const alias=profiles.find(p=>p.id===id)?.personaNames[s.language==='id'?'en':s.language]
      return [id,[alias,v.name,v.tone].filter(Boolean).join(' · ')]
    })
    const main=eleven?'elevenHost':local?'localHost':cloudTts?'cloudTtsHost':azure?'azureHost':'djVoice'
    const second=eleven?'elevenGuest':local?'localGuest':cloudTts?'cloudTtsGuest':azure?'azureGuest':'secondaryDjVoice'
    const isAzureExp=exp.mode==='azure-ssml'
    const styleKey=isAzureExp?'azureStyles':'voiceCues'
    const styleItems=isAzureExp?exp.available:cues
    const previewItems=exp.allowed
    return panel(hint((eleven?'ElevenLabs':local?'Local TTS':cloudTts?'Google Cloud TTS':azure?'Azure Neural TTS':'Gemini')+' · '+model+' · '+choices.length+' voices. Change provider in Advanced.'),
      eleven?elevenControls():
        grid(select('Primary host',host,choices,e=>patch({[main]:e.target.value,...(guest===e.target.value?{[second]:host}:{})})),
          dual && select('Co-host',guest,choices.filter(([id])=>id!==host),update(second))),
      allowPair?check('Two hosts · alternate voices',dual,()=>patch({dualDjMode:!dual,[second]:guest && guest!==host?guest:choices.find(([id])=>id!==host)?.[0] || ''})):
        hint('Single host. Select eleven_v3 for a co-host.'),
      dual && !guest && hint('Choose a second voice before broadcasting.'),
      exp.supported?h('div',{className:'hr-editor'},
        field('DJ expression · '+levels[exp.level]+(isAzureExp && exp.degree?' (intensity '+exp.degree+')':''),h('input',{type:'range',min:0,max:3,value:exp.level,'aria-label':'DJ expression','aria-valuetext':levels[exp.level],onChange:e=>patch({expressionLevel:+e.target.value})})),
        hint(isAzureExp
          ? 'Off / Subtle / Natural / Animated (Azure styledegree 0.8–1.75). Script writer (ChatGPT or Gemini) inserts {style:...} cues automatically converted to Azure SSML.'
          : 'Off / Subtle / Natural / Animated. Script writer (ChatGPT or Gemini) chooses '+ (exp.native?'<cue>':'[cue]') +' reactions that fit each moment.'),
        exp.level>0 && h('div',{className:'hr-topics'},...styleItems.map(c=>check(c[0].toUpperCase()+c.slice(1),exp.allowed.includes(c),()=>patch({[styleKey]:exp.allowed.includes(c)?exp.allowed.filter(v=>v!==c):[...exp.allowed,c]})))),
        exp.level>0 && previewItems.length>0 && select(isAzureExp?'Emotion style for voice previews':'Reaction for voice previews',previewItems.includes(s.previewCue)?s.previewCue:previewItems[0],previewItems,update('previewCue')),
        !isAzureExp && !exp.native && hint('Preview model cue support varies. Use Gemini 3.8 TTS for native reactions.')):
        azure?hint('This Azure voice has no SSML emotion styles. Try en-US-JennyNeural, AriaNeural, GuyNeural, DavisNeural, or ja-JP-NanamiNeural.'):
        !local && !eleven && !cloudTts && hint('Select Gemini 3.8 TTS or Azure Neural TTS in Advanced for expressive emotions.'),
      grid(host && button('▶ Preview host',()=>preview(host)),dual && guest && button('▶ Preview co-host',()=>preview(guest)),button('Stop preview',()=>{stop();status('')})),
      hint(local?'Runs locally via your TTS server (no cloud TTS credits). Samples are cached locally.':cloudTts?'Uses Google Cloud Text-to-Speech monthly free tier (1M chars Chirp 3: HD / Neural2, 4M WaveNet). Samples are cached locally.':azure?'Uses Azure Speech F0 monthly free tier (500K chars/mo). Samples are cached locally.':'New previews use provider credits. Samples are cached locally.'))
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
      !hasSongTopic && hint('Enable a song-related topic in Topics & news for more drop-ins after the welcome.')),
    grid(...Object.entries(names).map(([key,name])=>h('button',{key,type:'button','aria-pressed':name===s.djStyle,onClick:()=>patch({djStyle:name})},name,h('small',null,styles[key])))),
    s.djStyle===names.CUSTOM && field('Custom personality',h('textarea',{rows:2,value:s.customStylePrompt || '',onChange:update('customStylePrompt')})),
    h('b',null,'Commentary topics'),
    hint('Choose what the DJ can discuss. Selected topics share the available DJ breaks. Weather and news use web search.'),
    h(TopicPicker,{R,s,patch}),
    h(Timing,{R,s,patch}),
    field('Custom instructions · all characters',h('textarea',{rows:3,value:s.instructions || '',onChange:update('instructions'),placeholder:'For example, call the station Midnight FM and avoid spoilers.'})))
}

function VoiceId({R,label,other,apply}){
  const h=R.createElement
  const [draft,set]=R.useState('')
  const value=draft.trim()
  const invalid=value===other?'Choose different voices for each host.':
    !/^[a-z0-9_-]{3,64}$/i.test(value)||/^sk_/i.test(value)?'Paste only the Voice ID, without a link or API key.':''
  return h('div',{className:'hr-editor'},
    h('label',{className:'hr-field'},label+' Voice ID',h('input',{value:draft,placeholder:'Paste Voice ID',spellCheck:false,onChange:e=>set(e.target.value)})),
    value&&invalid&&h('small',{role:'alert'},invalid),
    h('button',{type:'button',disabled:!!invalid,onClick:()=>{apply(value);set('')}},'Use '+label.toLowerCase()+' ID'))
}
