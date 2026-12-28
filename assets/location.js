// Web Mercator world coordinates, with horizontal wrapping at the date line.
const clamp=y=>Math.min(1,Math.max(0,y))
const wrap=x=>x-Math.floor(x)
export function project(lat,lon) {
  const angle=Math.max(-85.051129,Math.min(85.051129,lat))*Math.PI/180
  return {x:wrap(lon/360+.5),y:clamp(.5-Math.asinh(Math.tan(angle))/(2*Math.PI))}
}
export function coordinates({x,y}) {
  return [Math.atan(Math.sinh(Math.PI*(1-2*y)))*180/Math.PI,360*x-180]
}
const format=point=>point.map(v=>v.toFixed(2)).join(', ')
function initial(city) {
  const pair=city.split(',').map(Number)
  if(/^\s*-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?\s*$/.test(city) && Math.abs(pair[0])<=90 && Math.abs(pair[1])<=180)
    return {...project(...pair),z:11}
  return {...project(15,0),z:2}
}

function MapPicker({R,city,choose}) {
  const h=R.createElement
  const [center,set]=R.useState(()=>initial(city))
  const [width,resize]=R.useState(0)
  const [failed,fail]=R.useState(false)
  const box=R.useRef(null),drag=R.useRef(null)
  R.useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>resize(entry.contentRect.width))
    observer.observe(box.current)
    return ()=>observer.disconnect()
  },[])
  const {x,y,z}=center, n=2**z, world=256*n, height=320
  const left=x*world-width/2,top=y*world-height/2
  const tiles=[]
  for(let i=Math.floor(left/256);i*256<left+width && width;i++)
    for(let j=Math.max(0,Math.floor(top/256));j*256<top+height && j<n;j++)
      tiles.push(h('img',{key:[z,i,j].join('/'),alt:'',draggable:false,referrerPolicy:'origin',
        src:'https://tile.openstreetmap.org/'+[z,(i%n+n)%n,j].join('/')+'.png',
        style:{position:'absolute',left:i*256-left,top:j*256-top,width:256,height:256,maxWidth:'none',pointerEvents:'none'},
        onError:()=>fail(true)}))
  const move=(start,dx,dy)=>set({...start,x:wrap(start.x+dx/world),y:clamp(start.y+dy/world)})
  const zoom=by=>set({...center,z:Math.min(13,Math.max(1,z+by))})
  const point=format(coordinates(center))
  return h('div',{className:'hr-picker'},
    h('p',{className:'hr-note'},'Click a place or drag it under the center pin. Use + and − to zoom.'),
    h('div',{className:'hr-map',ref:box,style:{height},tabIndex:0,role:'group','aria-label':'Location map. Move with arrow keys and zoom with plus or minus.',
      onKeyDown:e=>{
        const offset={ArrowLeft:[-70,0],ArrowRight:[70,0],ArrowUp:[0,-70],ArrowDown:[0,70]}[e.key]
        if(offset){e.preventDefault();move(center,...offset)}
        if(['+','=','-'].includes(e.key))zoom(e.key==='-'?-1:1)
      },
      onPointerDown:e=>{
        if(!e.isPrimary || e.button!==0)return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current={center,x:e.clientX,y:e.clientY}
      },
      onPointerMove:e=>{
        const d=drag.current
        if(!d || !e.isPrimary)return
        if(Math.hypot(e.clientX-d.x,e.clientY-d.y)>4)d.moved=true
        if(d.moved)move(d.center,d.x-e.clientX,d.y-e.clientY)
      },
      onPointerCancel:()=>{drag.current=null},
      onPointerUp:e=>{
        if(!drag.current || !e.isPrimary)return
        const rect=e.currentTarget.getBoundingClientRect()
        if(!drag.current.moved)move(center,e.clientX-rect.left-width/2,e.clientY-rect.top-height/2)
        drag.current=null
      }
    },...tiles,h('span',{className:'hr-pin'})),
    h('div',{className:'hr-mapbar'},
      h('button',{type:'button','aria-label':'Zoom in',disabled:z===13,onClick:()=>zoom(1)},'+'),
      h('button',{type:'button','aria-label':'Zoom out',disabled:z===1,onClick:()=>zoom(-1)},'−'),
      h('a',{href:'https://www.openstreetmap.org/copyright',target:'_blank',rel:'noopener noreferrer'},'© OpenStreetMap contributors')),
    failed && h('p',{role:'status'},'Some tiles could not load. Try browser location or enter a city.'),
    h('button',{type:'button',onClick:()=>choose(point)},'Use map pin · '+point))
}

export function RegionLocation({R,city='',save}) {
  const h=R.createElement
  const [open,toggle]=R.useState(false)
  const [waiting,wait]=R.useState(false)
  const [note,notify]=R.useState('')
  const seq=R.useRef(0)
  const latest=R.useRef(save)
  latest.current=save
  R.useEffect(()=>()=>{seq.current++},[])
  const change=(value,message='')=>{
    seq.current++
    toggle(false);wait(false);notify(message);latest.current(value)
  }
  function locate(){
    if(!navigator.geolocation)return notify('Location unavailable. Choose a map pin or enter a city.')
    const ticket=++seq.current
    wait(true);notify('Waiting for browser location…')
    navigator.geolocation.getCurrentPosition(({coords})=>{
      if(seq.current!==ticket)return
      change(format([coords.latitude,coords.longitude]),'Saved approximate location. Use the button again to update it.')
    },error=>{
      if(seq.current!==ticket)return
      wait(false)
      notify((error.code===1?'Location blocked. Check site permissions for YouTube Music.':'Could not get your location.')+' You can still enter a city or pick a map location.')
    },{enableHighAccuracy:false,maximumAge:300000,timeout:12000})
  }
  return h('div',{className:'hr-picker'},
    h('label',{className:'hr-field'},'Home location for weather and local or national news',
      h('input',{value:city,placeholder:'City and country or latitude, longitude',onChange:e=>change(e.target.value)})),
    h('div',{className:'hr-grid'},
      h('button',{type:'button',onClick:locate,disabled:waiting},waiting?'Locating…':'Use browser location'),
      h('button',{type:'button','aria-expanded':open,onClick:()=>{seq.current++;wait(false);notify('');toggle(!open)}},open?'Close map':'Choose on map')),
    h('p',{className:'hr-note'},'Optional. Gemini uses this location for weather and local or national news. Browser location is read once and coordinates are rounded to two decimals. Opening the map loads tiles from OpenStreetMap.'),
    note && h('div',{role:'status'},note),
    open && h(MapPicker,{R,city,choose:value=>change(value,'Map location saved.')}))
}
