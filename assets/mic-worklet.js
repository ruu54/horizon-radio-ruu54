// Pass mono frames to the extension. Leave the output silent to avoid feedback.
class RadioInput extends AudioWorkletProcessor {
  constructor(){
    super()
    this.frame=new Float32Array(2048)
    this.offset=0
  }
  process(inputs){
    const channel=inputs[0]?.[0]
    if(channel)for(const sample of channel){
      this.frame[this.offset++]=sample
      if(this.offset===this.frame.length){
        this.port.postMessage(this.frame)
        this.offset=0
      }
    }
    return true
  }
}
registerProcessor('radio-input',RadioInput)
