import {progressElement} from './mobile.js'
export function speechSpan(start,end,duration){
  if(![start,end,duration].every(Number.isFinite)||duration<=0||start<0||start>=duration||end<=start)return null
  return {left:100*start/duration,width:100*(Math.min(end,duration)-start)/duration}
}

export function speechBar(){
  let layer,active
  const spans=[]
  function reset(){
    layer?.remove()
    layer=active=null
    spans.length=0
  }
  function start(position){
    if(!Number.isFinite(position)||position<0)return
    active={start:position,end:position}
    spans.push(active)
  }
  function finish(position){
    if(!active)return
    if(Number.isFinite(position)&&position>=active.start&&position<=active.end+2)active.end=position
    active=null
  }
  function draw(duration,position,remaining,speed=1){
    if(active&&Number.isFinite(position)&&Number.isFinite(remaining)&&position>=active.start){
      active.end=position+Math.max(0,remaining)*speed
    }
    if(!(duration>0)||!spans.length){layer?.remove();return}
    const bar=progressElement()||document.querySelector('#progress-bar')
    const selector='#sliderBar, #progressContainer, #sliderContainer'
    const rail=bar?.shadowRoot?.querySelector(selector)||bar?.querySelector(selector)||bar
    const rect=rail?.getBoundingClientRect()
    if(!rect?.width||rect.bottom<=0){layer?.remove();return}
    if(!layer){
      layer=document.createElement('div')
      layer.className='hr-speech-rail'
      layer.setAttribute('aria-hidden','true')
    }
    if(!layer.isConnected)document.body.appendChild(layer)
    Object.assign(layer.style,{left:rect.left+'px',top:(rect.top+rect.height/2)+'px',width:rect.width+'px'})
    for(const span of spans){
      const bounds=speechSpan(span.start,span.end,duration)
      if(!bounds){span.el?.remove();continue}
      if(!span.el)span.el=document.createElement('span')
      if(!span.el.isConnected)layer.appendChild(span.el)
      span.el.dataset.live=String(span===active)
      span.el.style.left=bounds.left+'%'
      span.el.style.width=bounds.width+'%'
    }
  }
  return {start,finish,draw,reset,hasSpans:()=>spans.length>0}
}
