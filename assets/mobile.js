// Native YTM mobile layout adapter. Desktop mounting and metadata remain intact.
const mobileQuery = '(max-width: 760px) and (pointer: coarse)'
const mobileMarkers = 'ytmusic-player-page[is-mweb-modernization-enabled], ytmusic-app[is-mweb], ytmusic-app-layout[is-mweb], ytmusic-mobile-player-bar, ytmusic-player-bar[is-mweb-modernization-enabled]'
export function isMobileLayout(doc=document, win=window) {
  return !!doc.querySelector(mobileMarkers) ||
    /Android|iPhone|iPad|Mobile/i.test(win.navigator.userAgent) ||
    !!win.matchMedia?.(mobileQuery).matches
}
export function controlsMount(doc=document, win=window) {
  const mobile = isMobileLayout(doc,win)
  doc.documentElement.classList.toggle('hr-mobile-layout',mobile)
  const parent = mobile ? doc.body : doc.querySelector('.middle-controls-buttons')
  if(!parent) return null
  let node=doc.getElementById('horis-controls-container')
  if(!node) {node=doc.createElement('div');node.id='horis-controls-container'}
  node.className=mobile?'hr-mobile-controls':'flex items-center gap-1.5 px-4 mr-4 border-l border-white/5'
  if(node.parentNode!==parent)parent.appendChild(node)
  return node
}
export function watchControls(setMount,doc=document,win=window) {
  let current
  const update=()=>{
    const node=controlsMount(doc,win)
    if(node && node!==current){current=node;setMount(node)}
  }
  update()
  const id=win.setInterval(update,1000)
  win.addEventListener('resize',update)
  return ()=>{win.clearInterval(id);win.removeEventListener('resize',update)}
}
const text=(root,selectors)=>{
  for(const selector of selectors){
    const node=root?.querySelector(selector)
    const value=node?.textContent?.trim()
    if(value)return value
  }
  return ''
}
const clean=value=>String(value||'').replace(/\bExplicit\b/gi,'').trim()
const norm=value=>clean(value).replace(/\s+/g,' ').toLowerCase()
const rowTitle=row=>text(row,['.song-title','#song-title','.title','yt-formatted-string.title','[role=heading]'])
const rowArtist=row=>text(row,['.byline','.subtitle','#subtitle','.secondary-text'])
function queueFrom(doc,current,queueDuration) {
  const queue=doc.querySelector('ytmusic-player-queue, ytmusic-queue, ytmusic-player-page #queue')
  const rows=Array.from(queue?.querySelectorAll('ytmusic-player-queue-item, ytmusic-responsive-list-item-renderer, ytmusic-playlist-panel-video-renderer')||[])
  let index=rows.findIndex(row=>row.hasAttribute('selected')||row.getAttribute('aria-current')==='true'||['playing','paused'].includes(row.getAttribute('play-button-state'))||!!row.querySelector('ytmusic-play-button-renderer[state="playing"],ytmusic-play-button-renderer[state="paused"]'))
  if(index<0&&current.title)index=rows.findIndex(row=>norm(rowTitle(row))===norm(current.title))
  if(index<0)return {next:{title:'',artist:''},playlistContext:[]}
  const next=rows.slice(index+1).find(row=>rowTitle(row))
  return {next:next?{title:clean(rowTitle(next)),artist:rowArtist(next),duration:queueDuration(next)}:{title:'',artist:''},
    playlistContext:rows.slice(Math.max(0,index-5),index+5).map((row,i)=>{
      const offset=Math.max(0,index-5)+i-index
      return (offset===0?'[NOW PLAYING]':offset>0?'[UP NEXT +'+offset+']':'[PREVIOUS '+offset+']')+': '+rowTitle(row)+' by '+rowArtist(row)
    })}
}
let pageTrack=null
export function setMobileTrack(info) {
  if(info&&typeof info==='object')pageTrack=info
}
export function mobileTrack(doc=document,win=window,queueDuration=()=>null) {
  const page=doc.querySelector('ytmusic-player-page')
  const bar=doc.querySelector('ytmusic-player-bar, ytmusic-mobile-player-bar')
  const session=win.navigator.mediaSession?.metadata
  // Prefer player metadata for the current video ID. Do not use stale data
  // after a watch URL changes or an SPA navigation replaces the player.
  const id=new URL(win.location.href).searchParams.get('v')
  const info=pageTrack&&Date.now()-pageTrack.at<6000&&(!id||pageTrack.id===id)?pageTrack:null
  const fromPage=text(page,['#song-title','.song-title','#title.ytmusic-player-page','.title.ytmusic-player-page','ytmusic-player-page-header-renderer .title','.content-info-wrapper .title'])
  const fromBar=text(bar,['.content-info-wrapper .title','.song-title','.title','#title'])
  const title=clean(info?.title||session?.title||fromPage||fromBar)
  const subtitle=text(page,['#subtitle.ytmusic-player-page','.subtitle.ytmusic-player-page','#byline','.byline','ytmusic-player-page-header-renderer .subtitle','.content-info-wrapper .subtitle'])||
    text(bar,['.content-info-wrapper .subtitle','.subtitle','#subtitle','.byline'])
  const parts=subtitle.split('•').map(x=>x.trim())
  const artist=info?.artist||session?.artist||parts[0]||''
  const album=session?.album||parts[1]||''
  const art=session?.artwork?.at(-1)?.src||page?.querySelector('#song-image img,#thumbnail img,.thumbnail img,.image img')?.src||bar?.querySelector('img.image,.image img,img')?.src||''
  const current={title,artist,album,art}
  return {current,...queueFrom(doc,current,queueDuration)}
}
export function mobileProgress(media) {
  if(!media||!Number.isFinite(media.currentTime)||!Number.isFinite(media.duration)||media.duration<=0)return null
  return {currentTime:Math.max(0,Math.min(media.currentTime,media.duration)),duration:media.duration}
}
export function progressElement(doc=document) {
  const candidates=Array.from(doc.querySelectorAll('ytmusic-player-page #progress-bar, ytmusic-player-page [role="slider"][aria-valuemax], ytmusic-player-bar #progress-bar, #progress-bar'))
  return candidates.find(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&r.bottom>0&&r.right>0})||null
}
