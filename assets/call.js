import {G as Client,j as models,d as prompt,V as profiles,e as decode,f as bytes} from './liveAudioUtils-DI88aMes.js'
import {voices} from './studio.js'
import {fade} from './transition.js'

export function callPanel(cancel,initialTitle='Call queued',initialMessage='The DJ will introduce you near the end of the song. Mic off.',initialEnd='Cancel call') {
  const root=document.createElement('aside')
  root.className='hr-call'
  const label=document.createElement('strong'), detail=document.createElement('span')
  const action=document.createElement('button'), stop=document.createElement('button')
  stop.className='hr-hangup'
  stop.onclick=cancel
  root.setAttribute('aria-live','polite')
  root.append(label,detail,action,stop)
  document.body.append(root)
  function show(title,message,button,fn,end='Hang up'){
    label.textContent=title
    detail.textContent=message
    action.hidden=!button
    action.textContent=button || ''
    action.onclick=e=>{if(e.isTrusted)fn?.()}
    stop.textContent=end
  }
  show(initialTitle,initialMessage,null,null,initialEnd)
  return {show,finish(message){
    if(!message){root.remove();return}
    show('Call ended',message,null,null,'Dismiss')
    stop.onclick=()=>root.remove()
    setTimeout(()=>root.remove(),10000)
  }}
}

export class StudioCall {
  constructor(options){
    Object.assign(this,options)
    this.sources=new Set()
    this.buffers=[]
    this.schedule=0
    this.timers=new Map()
    this.active=true
    this.stopOnLeave=()=>this.stop()
    window.addEventListener('pagehide',this.stopOnLeave)
  }
  timer(key,ms,fn){
    clearTimeout(this.timers.get(key))
    if(fn)this.timers.set(key,setTimeout(()=>{if(this.active)fn()},ms))
  }
  async start(){
    const {caller,settings:s,current,next}=this
    this.remote=caller.inputSource || caller.remoteSource
    this.panel.show('Connecting to Gemini','Music continues until the DJ is ready. Mic off.')
    this.timer('startup',16000,()=>this.stop('No DJ greeting received. Check your Gemini Live access and try again.'))
    try {
      if(!s.apiKey?.trim())return this.stop('Add a Gemini key in Advanced settings.')
      this.ctx=new AudioContext()
      await this.ctx.resume()
      if(!this.active)return
      const {horisCallHistory=[]}=await chrome.storage.local.get('horisCallHistory')
      if(!this.active)return
      const profile=profiles.find(p=>p.id===s.djVoice)
      const name=caller.name?.trim() || s.listenerName?.trim() || 'Listener'
      const history=horisCallHistory.filter(row=>row.name?.toLowerCase()!==name.toLowerCase())
      this.saveHistory=()=>chrome.storage.local.set({horisCallHistory:[
        {name,reason:caller.message,timestamp:Date.now()},...history
      ].slice(0,s.debug?.callHistoryLimit || 5)}).catch(()=>{})
      const host=profile?.personaNames[s.language] || profile?.personaNames.en || voices[s.djVoice]?.name || 'DJ'
      const guest=profiles.find(p=>p.id===s.secondaryDjVoice)
      const system=prompt(host,name,current.title,current.artist,caller.song?.title||next.title,
        caller.song?.artist||next.artist,caller.message,history.length!==horisCallHistory.length,
        s.dualDjMode,guest?.personaNames[s.language]||guest?.personaNames.en,s.djStyle,s.customStylePrompt,
        s.language,horisCallHistory.map(x=>x.name).join(', '),profile)
        .replaceAll('Horizon Radio',()=>s.stationName?.trim()||'this station')
      const client=this.client || new Client({apiKey:s.apiKey,httpOptions:{apiVersion:'v1beta'}})
      console.log('[LiveCall] connecting',{model:models.LIVE.PRO,voice:voices[s.djVoice]?.name||'Kore',language:s.language})
      const session=await client.live.connect({
        model:models.LIVE.PRO,
        config:{responseModalities:['AUDIO'],systemInstruction:system,
          speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:voices[s.djVoice]?.name||'Kore'}}},
          tools:[{googleSearch:{}},{functionDeclarations:[
            {name:'endCall',description:'End the call after saying goodbye.'},
            {name:'addPlayNext',description:'Queue the song the caller requests.',parameters:{type:'OBJECT',properties:{songQuery:{type:'STRING'}},required:['songQuery']}}
          ]}],realtimeInputConfig:{activityHandling:'START_OF_ACTIVITY_INTERRUPTS',automaticActivityDetection:{disabled:false,silenceDurationMs:700}}},
        callbacks:{
          onopen:()=>{console.log('[LiveCall] socket open')},
          onmessage:msg=>{
            if(!this.active)return
            this.chain=(this.chain || Promise.resolve()).then(()=>this.receive(msg)).catch(err=>{
              console.error('[LiveCall] receive error',err)
              this.stop('Unable to process the live audio.'+(err?.message?' ('+err.message+')':''))
            })
          },
          onerror:err=>{
            console.error('[LiveCall] socket error',err)
            this.stop('Gemini Live connection failed.'+(err?.message?' ('+err.message+')':' Check your API access.'))
          },
          onclose:ev=>{
            console.warn('[LiveCall] socket closed',{code:ev?.code,reason:ev?.reason,wasClean:ev?.wasClean,started:!!this.started})
            const detail=ev?.code?` (${ev.code}${ev.reason?': '+ev.reason:''})`:''
            this.stop((this.started?'Connection closed':'Gemini closed the connection before the greeting')+detail+'.')
          }
        }
      })
      if(!this.active){session.close();return}
      this.session=session
      this.greet()
    } catch(err) {
      console.error('[LiveCall] start error',err)
      this.stop('Could not start Gemini Live.'+(err?.message?' ('+err.message+')':' Check your connection and API access.'))
    }
  }
  greet(){
    if(!this.ready || !this.session || this.sent || !this.active)return
    this.sent=true
    console.log('[LiveCall] sending greeting trigger')
    this.session.sendRealtimeInput({text:'Begin the broadcast now. Introduce the caller in one short sentence, ask them a question, and wait for their answer.'})
  }
  async receive(msg){
    if(!this.active)return
    if(msg.setupComplete){console.log('[LiveCall] setupComplete');this.ready=true;this.greet()}
    const turn=msg.serverContent
    if(turn?.interrupted){
      console.log('[LiveCall] interrupted')
      for(const source of this.sources){try{source.stop()}catch{}}
      this.sources.clear()
      this.schedule=this.ctx.currentTime
      if(this.connected)this.listening()
    }
    for(const part of turn?.modelTurn?.parts || []){
      const data=part.inlineData
      if(!data?.data || (data.mimeType && !data.mimeType.startsWith('audio/')))continue
      const rawPcm=bytes(data.data)
      if(rawPcm.byteLength<2)continue
      if(rawPcm.byteLength<=4 && rawPcm.every(b=>b===0))continue
      const aligned=rawPcm.byteLength%2?rawPcm.slice(0,rawPcm.byteLength-1):rawPcm
      const rate=Number(data.mimeType?.match(/rate=(\d+)/)?.[1])||24000
      const buffer=await decode(aligned,this.ctx,rate,1)
      if(!this.active)return
      if(!this.started){
        this.buffers.push(buffer)
        if(buffer.getChannelData(0).some(value=>Math.abs(value)>.002))this.audible=true
      }else this.play(buffer)
    }
    if(turn?.turnComplete && !this.started && this.audible){
      console.log('[LiveCall] first turnComplete with audible greeting',{buffers:this.buffers.length,ctxState:this.ctx.state})
      if(this.ctx.state!=='running')return this.stop('Audio output is suspended. Try again after playing music.')
      this.timer('startup')
      this.started=true
      this.timer('maximum',120000,()=>this.stop('Call time limit reached.'))
      this.panel.show('DJ introducing you','Wait for the invitation. Mic off.')
      this.beginMusicFade()
      this.schedule=this.ctx.currentTime+2.6
      for(const buffer of this.buffers)this.play(buffer)
      this.buffers=[]
      this.timer('greeting',25000,()=>this.stop('The DJ introduction timed out.'))
      this.saveHistory()
      if(this.caller.song?.title)this.request(this.caller.song.id)
    }
    for(const fn of msg.toolCall?.functionCalls || []){
      console.log('[LiveCall] toolCall',fn.name,fn.args)
      const reply=response=>{if(this.active)this.session.sendToolResponse({functionResponses:[{id:fn.id,name:fn.name,response}]})}
      if(fn.name==='endCall'){
        reply({result:'ok'})
        this.timer('goodbye',Math.max(0,this.schedule-this.ctx.currentTime)*1000+450,()=>this.stop())
      }else if(fn.name==='addPlayNext'){
        Promise.resolve(this.queue(fn.args?.songQuery)).then(ok=>reply({success:!!ok})).catch(()=>reply({success:false}))
      }
    }
  }
  beginMusicFade(){
    const {mixer,track}=this
    if(!track || track.paused || !mixer?.init(track))return
    this.ducked=true
    mixer.isDucked=true
    mixer.targetGainWhileDucked=.12
    fade(mixer.gainNode.gain,mixer.ctx.currentTime,.12,2.6)
    this.timer('hold',2700,()=>{
      if(!track.paused && !track.ended && this.ctx.state==='running'){
        this.held=true
        track.pause()
      }
    })
  }
  play(buffer){
    const node=this.ctx.createBufferSource()
    node.buffer=buffer
    node.connect(this.ctx.destination)
    this.sources.add(node)
    this.timer('idle')
    node.onended=()=>{
      this.sources.delete(node)
      if(!this.active || this.sources.size)return
      if(!this.invited){
        this.invited=true
        this.timer('greeting')
        if(this.remote){this.answer();return}
        this.panel.show('Your turn','Mic off. Answer to share your voice with Gemini.','Answer',()=>this.answer())
        this.timer('answer',20000,()=>this.stop('No answer. Microphone stayed off.'))
      }else if(this.connected)this.listening()
    }
    this.schedule=Math.max(this.ctx.currentTime,this.schedule)
    node.start(this.schedule)
    this.schedule+=buffer.duration
    if(this.connected)this.controls('DJ speaking')
  }
  controls(title){
    this.panel.show(title,this.muted?'Muted':this.remote?'Remote caller connected':'Mic on · Audio sent to Gemini',
      this.muted?'Unmute':'Mute',()=>{
        this.muted=!this.muted
        for(const track of this.input.stream?.getTracks()||[])track.enabled=!this.muted
        this.controls(title)
      })
  }
  listening(){
    this.controls('Your turn')
    this.timer('idle',25000,()=>this.stop('No further DJ audio. The call ended automatically.'))
  }
  async answer(){
    if(!this.active || !this.invited || this.input)return
    this.timer('answer')
    this.panel.show('Connecting your voice',this.remote?'Waiting for guest audio…':'Waiting for microphone permission…')
    this.timer('permission',15000,()=>this.stop('Microphone connection timed out.'))
    const input=this.input=this.remote || this.microphone()
    try {
      await input.initialize(this.ctx)
      if(!this.active){input.disconnect();return}
      this.timer('permission')
      input.setOnDisconnect?.(()=>this.stop('Microphone or caller disconnected.'))
      for(const track of input.stream?.getTracks()||[])track.onended=()=>this.stop('Microphone disconnected.')
      input.connect(this.ctx,audio=>{
        if(!this.active || this.muted)return
        try{this.session.sendRealtimeInput({audio})}catch{this.stop('Could not transmit audio.')}
      })
      this.remote?.sendGoLive()
      this.connected=true
      console.log('[LiveCall] mic connected')
      this.listening()
    }catch(err){
      console.error('[LiveCall] microphone error',err)
      this.stop('Microphone unavailable or permission denied.')
    }
  }
  stop(message){
    if(!this.active)return
    this.active=false
    if(message){
      console.warn('[LiveCall] stop:',message)
      chrome.storage?.local?.set?.({radioLastCallError:message}).catch(()=>{})
    }else console.log('[LiveCall] stop')
    for(const timer of this.timers.values())clearTimeout(timer)
    window.removeEventListener('pagehide',this.stopOnLeave)
    for(const track of this.input?.stream?.getTracks()||[])track.stop()
    try{this.input?.disconnect()}catch{}
    try{this.session?.close()}catch{}
    for(const source of this.sources){try{source.stop()}catch{}}
    this.ctx?.close().catch(()=>{})
    if(this.ducked)this.mixer.unduck(3000).catch(()=>{})
    if(this.held && this.track.paused && !this.track.ended)this.track.play().catch(()=>{})
    this.panel.finish(message)
    this.finished()
  }
}
