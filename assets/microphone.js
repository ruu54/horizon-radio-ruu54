import {l as resample,k as pcm} from './liveAudioUtils-DI88aMes.js'

export class Microphone {
  async initialize(ctx){
    // Request permission only in response to the caller pressing Answer.
    const stream=await navigator.mediaDevices.getUserMedia({audio:{
      echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1
    }})
    if(this.closed){stream.getTracks().forEach(t=>t.stop());return}
    this.stream=stream
    try {
      await ctx.audioWorklet.addModule(chrome.runtime.getURL('assets/mic-worklet.js'))
      this.worklet=true
    } catch {
      // Some embedded players cannot load extension worklets.
      this.worklet=false
    }
  }
  connect(ctx,send){
    if(this.closed || !this.stream)throw Error('Microphone already closed')
    this.source=ctx.createMediaStreamSource(this.stream)
    const transmit=samples=>{if(!this.closed)send(pcm(resample(samples,ctx.sampleRate)))}
    if(this.worklet){
      this.processor=new AudioWorkletNode(ctx,'radio-input')
      this.processor.port.onmessage=e=>transmit(e.data)
      this.processor.onprocessorerror=()=>this.onDisconnect?.()
    }else{
      this.processor=ctx.createScriptProcessor(2048,1,1)
      this.processor.onaudioprocess=e=>transmit(e.inputBuffer.getChannelData(0))
    }
    this.source.connect(this.processor)
    this.processor.connect(ctx.destination)
  }
  setOnDisconnect(fn){
    this.onDisconnect=fn
    this.stream.oninactive=fn
  }
  disconnect(){
    this.closed=true
    if(this.stream){
      this.stream.oninactive=null
      this.stream.getTracks().forEach(track=>track.stop())
      this.stream=null
    }
    if(this.processor){
      if(this.worklet)this.processor.port.close()
      else this.processor.onaudioprocess=null
      this.processor.disconnect()
    }
    this.source?.disconnect()
  }
}
