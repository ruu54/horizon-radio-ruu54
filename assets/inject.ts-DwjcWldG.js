import{l as g}from"./Logger-D0UIPoqx.js";const s=g.withContext("Inject");let E=!0;const f=15;(function(){function i(){try{const t=window;t.ytcfg&&t.ytcfg.data_&&window.dispatchEvent(new CustomEvent("HORIS_YTM_CONTEXT",{detail:JSON.stringify({apiKey:t.ytcfg.data_.INNERTUBE_API_KEY,context:t.ytcfg.data_.INNERTUBE_CONTEXT,clientVersion:t.ytcfg.data_.INNERTUBE_CLIENT_VERSION})}))}catch(t){s.error("Context broadcast failed",t)}}window.addEventListener("HORIS_REQUEST_YTM_CONTEXT",i),setTimeout(i,500),setTimeout(i,1e3),setTimeout(i,2e3),setTimeout(i,5e3),setTimeout(i,1e4),setTimeout(i,2e4),window.addEventListener("HORIS_CMD_PLAY_NEXT",t=>{let e=t.detail;try{typeof e=="string"&&(e=JSON.parse(e))}catch(o){s.error("Parse error",o)}const n=e==null?void 0:e.videoId;if(n)try{const o=document.querySelector("ytmusic-player-queue");o&&o.dispatch?o.dispatch({type:"ADD",payload:n}):(s.log("Standard queue access failed. Switching to direct navigation."),window.location.href="/watch?v="+n)}catch(o){s.error("Play action failed",o)}}),window.addEventListener("HORIS_SEEK_PROTECTION_TOGGLE",t=>{const e=t.detail;typeof(e==null?void 0:e.enabled)=="boolean"&&(E=e.enabled)});const c=()=>{const t=document.querySelector("video");return{video:t,duration:(t==null?void 0:t.duration)||0}},p=(t,e)=>{const n=e.getBoundingClientRect(),o=t.clientX-n.left,a=Math.max(0,Math.min(1,o/n.width)),{duration:r}=c();return!r||r<=0?null:a*r},d=t=>{var l;if(!E)return;const e=(l=t.target)==null?void 0:l.closest("#progress-bar");if(!e)return;const{video:n,duration:o}=c();if(!n||!o||o<=0)return;const a=p(t,e);if(a===null)return;const r=o-f;if(o<=f){t.preventDefault(),t.stopPropagation(),t.stopImmediatePropagation(),window.dispatchEvent(new CustomEvent("HORIS_SEEK_BLOCKED",{detail:{reason:"Song too short",duration:o,targetPosition:a}}));return}a>r&&(t.preventDefault(),t.stopPropagation(),t.stopImmediatePropagation(),n.currentTime=r,window.dispatchEvent(new CustomEvent("HORIS_SEEK_BLOCKED",{detail:{reason:"protected_zone",duration:o,targetPosition:a,snappedTo:r}})))},u=()=>{const t=document.querySelector("#progress-bar");if(!t){setTimeout(u,2e3);return}t.addEventListener("mousedown",d,{capture:!0}),t.addEventListener("click",d,{capture:!0})};setTimeout(u,1500)})();

// Mobile YTM may hide its mini-player or render a different title hierarchy.
// Use the active player API if exposed; otherwise the content adapter uses
// MediaSession metadata and the visible player DOM.
function broadcastMobileTrack(){
  try{
    const player=document.querySelector('#movie_player')||document.querySelector('ytmusic-player #player')
    const data=player?.getVideoData?.()
    if(!data?.video_id||!data.title||!data.author)return
    window.dispatchEvent(new CustomEvent('HORIS_MOBILE_TRACK',{detail:JSON.stringify({id:data.video_id,title:data.title,artist:data.author,at:Date.now()})}))
  }catch{}
}
if(/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)||matchMedia('(max-width: 760px) and (pointer: coarse)').matches){
  setInterval(broadcastMobileTrack,1500)
  window.addEventListener('yt-navigate-finish',broadcastMobileTrack)
  document.addEventListener('loadedmetadata',broadcastMobileTrack,true)
}
