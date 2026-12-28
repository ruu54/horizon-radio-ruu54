import annotations from './salami-data.js'

// Only use a unique recording match. Keep qualifiers such as live and remix.
const normalize=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const artistKey=value=>normalize(value.split('•')[0]).replace(/^the /,'')
export function annotatedTiming(track,rows=annotations){
  if(!track.artist||!track.title||!Number.isFinite(track.duration))return null
  const artist=artistKey(track.artist),title=normalize(track.title)
  if(!artist||!title||['unknown','compilations','various artists'].includes(artist))return null
  const matches=rows.filter(([a,t,d])=>Math.abs(track.duration-d)<=2&&artistKey(a)===artist&&normalize(t)===title)
  if(matches.length!==1)return null
  const [,,,gaps,blocked]=matches[0]
  return {sections:gaps.map(([start,end])=>({kind:'instrumental',start,end})),blocked,source:'SALAMI'}
}

export async function withAnnotations(track,search){
  const local=annotatedTiming(track)
  if(!local)return search(track)
  // A long enough annotated break avoids a model lookup entirely.
  if(local.sections.some(({start,end})=>Math.min(track.duration-35,end)-Math.max(25,start)>=18))return local
  const other=await search(track).catch(()=>null)
  const sections=(other?.sections||[]).filter(({start,end})=>!local.blocked.some(([a,b])=>a<end&&b>start))
  const blocked=[...local.blocked,...(other?.blocked||[])]
  const gaps=local.sections.filter(({start,end})=>!blocked.some(([a,b])=>a<end&&b>start))
  return {sections:[...gaps,...sections],blocked,source:'SALAMI + search'}
}
