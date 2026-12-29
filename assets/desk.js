import {Appearance} from './appearance.js'
export function RadioDesk({R,close,autoSave,toggleAuto,settings,save,saved,general,advanced,page,change,tab,setTab,children}){
  const h=R.createElement, modal=R.useRef(null),scroll=R.useRef(null)
  const calls=!!tab, sms=tab==='SMS'
  const [selected,select]=R.useState(0)
  const [provider,setProvider]=R.useState('Gemini')
  const openSetup=id=>{
    setProvider(id)
    select(['ChatGPT','Local'].includes(id)?2:1)
  }
  const setup=view=>R.cloneElement(advanced[2].props.children,{view,openSetup,initialProvider:provider})
  const node=(i,view)=>R.cloneElement(general[i].props.children,{view,key:view||i})
  const row=(title,icon,content)=>({title,icon,content})
  const studio=(title,i,content)=>row(title,general[i].props.icon,content)
  const routes=calls?[]:page==='general'?[
    studio('Station desk',1,h('div',{className:'fm-dashboard'},node(1,'home'),h('div',{className:'fm-mix'},h('h2',null,'Mix levels'),node(4)))),
    studio('Language & location',2,h('div',{className:'fm-split fm-region'},h('div',null,h('h2',null,'Language'),node(0)),h('div',null,h('h2',null,'Location'),node(2)))),
    studio('Presenters',3,node(3)),
    studio('DJ personality',5,node(5,'persona')),
    studio('Show format',4,node(5,'schedule')),
    studio('Topics & news',0,node(5,'topics')),
    studio('Station jingles',1,node(1,'jingles'))
  ]:[
    row('Models & voices',advanced[2].props.icon,setup('models')),
    row('API credentials',advanced[3].props.icon,setup('credentials')),
    row('Accounts & local TTS',advanced[0].props.icon,setup('connections')),
    row('Playback & appearance',advanced[1].props.icon,h(Appearance,{R,settings,save})),
    row('Diagnostics',null,advanced[4])
  ]
  const current=routes[selected]||routes[0]
  R.useLayoutEffect(()=>{
    const box=modal.current
    box.showModal()
    return ()=>box.close()
  },[])
  R.useLayoutEffect(()=>{if(scroll.current)scroll.current.scrollTop=0;select(0)},[page,tab])
  const navButton=(title,active,action,icon)=>h('button',{key:title,type:'button','aria-pressed':active,onClick:action},icon,title)
  const logo=h('div',{className:'fm-brand'},
    h('svg',{viewBox:'0 0 46 46',width:42,height:42,fill:'none','aria-hidden':true},
      h('circle',{cx:23,cy:23,r:23,fill:'#fe7645'}),
      ...[9,18,28,14,22,10].map((v,i)=>h('path',{key:i,d:'M'+(10+5*i)+' '+(23-v/2)+'v'+v,stroke:'#172c29',strokeWidth:3,strokeLinecap:'round'}))),
    h('span',null,'Radio ',h('em',null,'Studio')))
  return h('dialog',{ref:modal,className:'fm-desk'+(calls?' fm-contact':''),'aria-label':calls?'Contact the DJ':'Radio studio settings',
    onCancel:e=>{e.preventDefault();close()},onClick:e=>{if(e.target===modal.current)close()},
    onKeyDown:e=>e.stopPropagation()},
    h('div',{className:'fm-layout'},
      h('aside',{className:'fm-side'},logo,
        h('nav',{'aria-label':calls?'Contact options':'Studio settings'},
          h('div',{className:'fm-switch'},...(calls?
            [navButton('Live Call',!sms,()=>setTab('CALL')),navButton('Studio SMS',sms,()=>setTab('SMS'))]:
            [navButton('General',page==='general',()=>change('general')),navButton('Advanced',page==='advanced',()=>change('advanced'))])),
          calls?h('p',{className:'fm-tip'},sms?'Leave a note or request a track for an upcoming break.':'Your microphone stays off until you answer. Voice goes to Gemini during the call.'):
          h('div',{className:'fm-jumps'},...routes.map((el,i)=>navButton(el.title,current===el,()=>select(i),
            el.icon?h(el.icon,{size:17,'aria-hidden':true}):h('span',null,'＋'))))),
        h('div',{className:'fm-art','aria-hidden':true},h('i'),h('i'),h('i'),h('i')),
        !calls&&h('button',{className:'fm-power','aria-pressed':!!settings.enabled,onClick:()=>save({...settings,enabled:!settings.enabled})},
          h('i'),settings.enabled?'Radio enabled':'Standby')),
      h('div',{className:'fm-work'},
        h('header',{className:'fm-head'},h('div',null,h('small',null,calls?'Listener line':settings.stationName?.trim()||'My station'),
          h('h1',null,calls?(sms?'Message the DJ':'Call the studio'):current.title)),
          !calls&&saved&&h('span',{className:'fm-saved',role:'status'},saved),
          !calls&&h('button',{type:'button',className:'fm-auto',role:'switch','aria-label':'Auto-save','aria-checked':autoSave,onClick:toggleAuto,
            title:autoSave?'Save changes automatically':'Turn on to save pending changes and future edits'},
            h('i',{'aria-hidden':true}),'Auto-save '+(autoSave?'on':'off')),
          !calls&&h('button',{type:'button',className:'fm-manual-save',disabled:saved==='Saving…',
            'aria-label':'Save settings',title:'Save current settings now',onClick:()=>save(settings,true)},
            h('svg',{width:16,height:16,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:2,strokeLinejoin:'round','aria-hidden':true},
              h('path',{d:saved==='Settings saved'?'M4 12l5 5L20 6':'M4 3h12l5 5v13H3V3z M8 3v6h8V3 M7 21v-8h10v8'})),
            saved==='Settings saved'?'Saved':saved==='Saving…'?saved:saved==='Save failed'?'Retry':saved==='Unsaved changes'?'Save •':'Save'),
          h('button',{className:'fm-close','aria-label':'Close',onClick:close},'×')),
        calls?h('div',{className:'fm-listener '+(sms?'fm-sms':'fm-phone')},children):
        h('div',{className:'fm-pages',key:current.title,ref:scroll},
          h('section',{className:'fm-section'},current.content)))))
}

export function MixLevels({R,settings,save}){
  const h=R.createElement
  return h('div',{className:'hr-studio'},h('div',{className:'hr-grid'},
    ...[['djVolume','DJ voice volume'],['sweeperVolume','Jingle volume']].map(([key,title])=>{
      const value=Math.round((settings[key]??1)*100)
      return h('label',{key,className:'hr-editor hr-field'},
        h('span',null,title,h('strong',null,value+'%')),
        h('input',{type:'range',min:10,max:100,step:5,value,'aria-label':title,'aria-valuetext':value+'%',
          onChange:e=>save({...settings,[key]:+e.target.value/100})}))
    })))
}
