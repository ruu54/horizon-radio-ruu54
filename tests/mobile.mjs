import assert from 'node:assert/strict'
import {isMobileLayout,controlsMount,watchControls,mobileTrack,mobileProgress,progressElement,setMobileTrack} from '../assets/mobile.js'

function element(textContent='',attributes={}) {
  const children=new Map()
  return {textContent,children,parentNode:null,className:'',id:'',
    querySelector(selector){return children.get(selector)||null},
    querySelectorAll(selector){return children.get(selector)||[]},
    hasAttribute(key){return key in attributes},
    getAttribute(key){return attributes[key]??null},
    appendChild(node){node.parentNode=this;return node},
    getBoundingClientRect(){return {width:100,height:4,bottom:100,right:100}}}
}
const doc=element()
const classes=new Set()
doc.documentElement={classList:{toggle(name,on){if(on)classes.add(name);else classes.delete(name)}}}
doc.body=element()
let mounted
doc.createElement=()=>element()
doc.getElementById=()=>mounted||null
const win={navigator:{userAgent:'Android Mobile'},location:{href:'https://music.youtube.com/watch?v=example00001'},matchMedia:()=>({matches:false}),setInterval:fn=>{win.tick=fn;return 1},clearInterval:()=>{},addEventListener(){},removeEventListener(){}}
assert(isMobileLayout(doc,win))
mounted=controlsMount(doc,win)
assert.equal(mounted.parentNode,doc.body)
assert(classes.has('hr-mobile-layout'))
assert.equal(mounted.className,'hr-mobile-controls')
let calls=0
const cancel=watchControls(()=>calls++,doc,win)
win.tick();assert.equal(calls,1);cancel()
const desktop=element()
doc.children.set('.middle-controls-buttons',desktop)
win.navigator.userAgent='Desktop Chrome'
assert.equal(controlsMount(doc,win),mounted)
assert.equal(mounted.parentNode,desktop)
assert(!classes.has('hr-mobile-layout'))
assert(mounted.className.includes('fm-player-mount'))

const mobile=element()
doc.children.set('ytmusic-player-page',mobile)
mobile.children.set('.song-title',element('Example track'))
mobile.children.set('.byline',element('Example artist • Example album'))
let track=mobileTrack(doc,win)
assert.equal(track.current.title,'Example track')
assert.equal(track.current.artist,'Example artist')
assert.equal(track.current.album,'Example album')
const queue=element(),first=element('',{selected:''}),second=element()
first.children.set('.song-title',element('Example track'))
first.children.set('.byline',element('Example artist'))
second.children.set('.song-title',element('Next track'))
second.children.set('.byline',element('Next artist'))
queue.children.set('ytmusic-player-queue-item, ytmusic-responsive-list-item-renderer, ytmusic-playlist-panel-video-renderer',[first,second])
doc.children.set('ytmusic-player-queue, ytmusic-queue, ytmusic-player-page #queue',queue)
track=mobileTrack(doc,win,()=>240)
assert.deepEqual(track.next,{title:'Next track',artist:'Next artist',duration:240})
assert(track.playlistContext[0].startsWith('[NOW PLAYING]'))
setMobileTrack({id:'example00001',title:'API track',artist:'API artist',at:Date.now()})
assert.equal(mobileTrack(doc,win).current.title,'API track')
win.location.href='https://music.youtube.com/watch?v=example00002'
assert.equal(mobileTrack(doc,win).current.title,'Example track')
win.navigator.mediaSession={metadata:{title:'Media session',artist:'Media artist',artwork:[{src:'test.png'}]}}
assert.equal(mobileTrack(doc,win).current.title,'Media session')
assert.equal(mobileTrack(doc,win).current.art,'test.png')
assert.deepEqual(mobileProgress({currentTime:44,duration:235}),{currentTime:44,duration:235})
assert.equal(mobileProgress({currentTime:44,duration:Infinity}),null)
assert.equal(mobileProgress({currentTime:0,duration:0}),null)
const hidden=element(),visible=element()
hidden.getBoundingClientRect=()=>({width:0,height:0,bottom:0,right:0})
doc.children.set('ytmusic-player-page #progress-bar, ytmusic-player-page [role="slider"][aria-valuemax], ytmusic-player-bar #progress-bar, #progress-bar',[hidden,visible])
assert.equal(progressElement(doc),visible)
console.log('Mobile mount, desktop fallback, metadata, queue, progress and visible controls passed')
