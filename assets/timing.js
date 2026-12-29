import {defaults,topicNames,region,newsArea} from './studio.js'
import {shares,adjustShares,subjectKey} from './schedule.js'

function Range({R,label,value,unit='min',max=300,step=1,min=1,save,note,disabled=false,probability=false}) {
  const h=R.createElement
  const [draft,set]=R.useState(null)
  function commit(){
    if(draft!==null && draft.trim() && Number.isFinite(+draft))
      save(Math.max(min,Math.min(max,Math.round(+draft/step)*step)))
    set(null)
  }
  return h('div',{className:'hr-time'},
    h('div',{className:'hr-time-head'},h('b',null,label),
      h('span',null,h('input',{type:'number',min,max,step,disabled,'aria-label':label+' exact '+unit,value:draft ?? value,
        onChange:e=>set(e.target.value),onBlur:commit,onKeyDown:e=>{
          if(e.key==='Enter')e.currentTarget.blur()
          if(e.key==='Escape')set(null)
        }}),unit)),
    h('input',{type:'range',min,max,step,disabled,value,'aria-label':label+(probability?' probability':' interval'),'aria-valuetext':value+' '+unit,onChange:e=>save(+e.target.value)}),
    note && h('small',null,note))
}

export function Timing({R,s,patch,jingles=false}){
  const h=R.createElement, names=topicNames(s)
  const enabled=(s.elements ?? defaults).filter(id=>names[id] && !s.hiddenTopics?.includes(id))
  const news=enabled.includes('NEWS')
  const beats=news?(s.newsBeats || []).filter(name=>!s.hiddenBeats?.includes(name)):[]
  const scheduler=s.scheduler || {}
  const hint=text=>h('p',{className:'hr-note'},text)
  const grid=items=>h('div',{className:'hr-grid'},...items)
  const range=(label,key,keys,note)=>{
    const available=keys.includes(key)
    const value=available?+(shares(s,keys)[key].toFixed(2)):0
    return h(Range,{key,R,label,value,note,unit:'%',min:0,max:100,step:.01,probability:true,
      disabled:!available||keys.length===1&&value===100,
      save:v=>patch({topicWeights:adjustShares(s,keys,key,v)})})
  }
  const option=(label,key,value,max,unit='min',step=1,min=1,scale=1)=>h(Range,{key,R,label,value,max,unit,step,min,
    save:v=>patch({scheduler:{...scheduler,[key]:v/scale}})})
  if(jingles)return h('div',{className:'hr-picker'},    
    hint(s.jingles?'These limits apply after songs finish.':'Jingles are off. Enable a jingle to hear it between songs.'),
    grid([option('Jingle chance','sweeperProbability',Math.round((scheduler.sweeperProbability ?? .35)*100),100,'%',1,0,100),
      option('Jingle cooldown','sweeperCooldownMin',scheduler.sweeperCooldownMin ?? 1.5,300,'min',.5)]),
h('button',{type:'button',onClick:()=>patch({scheduler:{...scheduler,sweeperProbability:.35,sweeperCooldownMin:1.5}})},'Reset jingle timing'))
  const blocked=id=>id==='WEATHER'?!region(s).trim():id==='NEWS' && ['Local','National'].includes(s.newsScope) && !newsArea(s)
  const subjects=beats.map(subjectKey)
  const noSubjects=subjects.length&&!Object.values(shares(s,subjects)).some(Boolean)
  const eligible=enabled.filter(id=>!blocked(id)&&!(id==='NEWS'&&noSubjects))
  return h('div',{className:'hr-picker'},
    hint(enabled.length?'Each break draws one topic. Adjust a percentage and the others rebalance to 100%. Repeats are possible. Mid-song drops use only eligible song topics.':'Enable topics to set probabilities. Otherwise the DJ introduces tracks only.'),
    grid(enabled.map(id=>range(names[id],id,eligible,blocked(id)?'Set a location in Language & location.':id==='NEWS'&&noSubjects?'Raise a news subject above 0%.':null))),
    news && h('div',{className:'hr-editor'},h('b',null,'News subjects'),
      beats.length>0 && hint('These percentages apply only when News is selected.'),
      grid([...beats.map(name=>range(name,subjectKey(name),subjects)),
        option('News history','maxNewsHistory',scheduler.maxNewsHistory ?? 3,10,'stories')])),
    h('button',{type:'button',onClick:()=>patch({topicWeights:{}})},'Reset to equal probabilities'))
}
