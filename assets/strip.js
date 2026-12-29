export function RadioStrip({R,settings,contact,status,plan,Timer}){
  const h=R.createElement
  const glyph=(paths)=>h('svg',{viewBox:'0 0 24 24',width:22,height:22,fill:'none',stroke:'currentColor',strokeWidth:1.8,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},
    ...paths.map((d,i)=>h('path',{key:i,d})))
  const chat=glyph(['M7 18H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-5l-6 3z','M8 10v2m4-5v8m4-6v4'])
  const dial=glyph(['M5 19a9 9 0 1 1 14 0','M12 4v2M5 7l1.5 1.5M19 7l-1.5 1.5','M12 13l3-3','M14 13a2 2 0 1 1-4 0 2 2 0 1 1 4 0','M10 20h4'])
  const icon=(label,action,art)=>h('button',{className:'fm-key',type:'button',title:label,'aria-label':label,onClick:action},art)
  const labels={IDLE:'On-Air',PLAYING:'On-Air',COOLDOWN:'Resting',GENERATING:'Preparing',WRITING_SCRIPT:'Writing',GENERATING_AUDIO:'Voicing',READY:'DJ ready',LIVE_CALL:'Live call'}
  const topic=plan?.longTheme?.replaceAll('_',' ')||({WEATHER:'Weather',NEWS:'News',SMS:'Studio SMS',MID_SONG:'Drop-in'})[plan?.segment]
  const [since,setSince]=R.useState(Date.now)
  R.useEffect(()=>setSince(Date.now()),[status])
  return h('div',{className:'fm-strip',role:'group','aria-label':'Radio controls'},
    h(Timer,{R,label:labels[status]||'On-Air',status,topic,since}),
    h('div',{className:'fm-keys'},icon('Call or SMS Studio',contact,chat),icon('Studio settings',settings,dial)))
}
