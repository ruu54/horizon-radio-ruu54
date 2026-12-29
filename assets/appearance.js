export function isDark(theme){
  return theme==='Dark'||theme==='Apple Music'
}
export function StudioTheme({R,theme}){
  R.useLayoutEffect(()=>{
    document.documentElement.classList.toggle('fm-dark',isDark(theme))
    return ()=>document.documentElement.classList.remove('fm-dark')
  },[theme])
  return null
}
export function Appearance({R,settings,save}){
  const h=R.createElement,enabled=settings.protectTransitions??true
  const dark=isDark(settings.visualTheme)
  const toggle=()=>{
    save({...settings,protectTransitions:!enabled})
    window.dispatchEvent(new CustomEvent('HORIS_SEEK_PROTECTION_TOGGLE',{detail:{enabled:!enabled}}))
  }
  function choice(name,selected,palette){
    return h('button',{type:'button',className:'fm-theme-option','aria-pressed':selected,onClick:()=>{
      document.documentElement.classList.toggle('fm-dark',name==='Dark')
      save({...settings,visualTheme:name})
    }},h('span',{className:'fm-swatch','aria-hidden':true},...palette.map(color=>h('i',{key:color,style:{backgroundColor:color}}))),
      h('strong',null,name),h('span',{className:'fm-selected'},selected?'✓ Selected':'Select'))
  }
  return h('div',{className:'fm-options'},
    h('h2',null,'Playback'),
    h('button',{className:'fm-protection',role:'switch',type:'button','aria-label':'Protect DJ transitions','aria-checked':enabled,onClick:toggle},
      h('span',null,h('strong',null,'Protect DJ transitions'),h('small',null,enabled?'Seeking is blocked during the final 15 seconds.':'You can seek anywhere in a song.')),
      h('b',null,enabled?'ON':'OFF'),h('i',{'aria-hidden':true})),
    h('h2',null,'Studio theme'),
    h('div',{className:'fm-themes'},choice('Standard',!dark,['#123d37','#f5f4ea','#a8c897','#fb794b']),choice('Dark',dark,['#090909','#272727','#f4f4f4','#ff0033'])))
}
