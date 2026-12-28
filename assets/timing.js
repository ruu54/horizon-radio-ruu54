import {defaults,topicNames,region,newsArea} from './studio.js'
import {minutes,subjectKey} from './schedule.js'

function Range({R,label,value,unit='min',max=300,step=1,min=1,save,note}) {
  const h=R.createElement
  const [draft,set]=R.useState(null)
  function commit(){
    if(draft!==null && draft.trim() && Number.isFinite(+draft))
      save(Math.max(min,Math.min(max,Math.round(+draft/step)*step)))
    set(null)
  }
  return h('div',{className:'hr-time'},
    h('div',{className:'hr-time-head'},h('b',null,label),
      h('span',null,h('input',{type:'number',min,max,step,'aria-label':label+' exact '+unit,value:draft ?? value,
        onChange:e=>set(e.target.value),onBlur:commit,onKeyDown:e=>{
          if(e.key==='Enter')e.currentTarget.blur()
          if(e.key==='Escape')set(null)
        }}),unit)),
    h('input',{type:'range',min,max,step,value,'aria-label':label+' interval','aria-valuetext':value+' '+unit,onChange:e=>save(+e.target.value)}),
    note && h('small',null,note))
}

export function Timing({R,s,patch}){
  const h=R.createElement, names=topicNames(s)
  const enabled=(s.elements ?? defaults).filter(id=>names[id] && !s.hiddenTopics?.includes(id))
  const news=enabled.includes('NEWS')
  const beats=news?(s.newsBeats || []).filter(name=>!s.hiddenBeats?.includes(name)):[]
  const scheduler=s.scheduler || {}
  const hint=text=>h('p',{className:'hr-note'},text)
  const grid=items=>h('div',{className:'hr-grid'},...items)
  const range=(label,key,note)=>h(Range,{key,R,label,value:minutes(s,key),note,
    save:value=>patch({topicMinutes:{...s.topicMinutes,[key]:value}})})
  const option=(label,key,value,max,unit='min',step=1,min=1,scale=1)=>h(Range,{key,R,label,value,max,unit,step,min,
    save:v=>patch({scheduler:{...scheduler,[key]:v/scale}})})
  const blocked=id=>id==='WEATHER'?!region(s).trim():id==='NEWS' && ['Local','National'].includes(s.newsScope) && !newsArea(s)
  return h('div',{className:'hr-picker'},
    h('b',null,'Topic timing'),
    hint(enabled.length?'Set the minimum gap between repeats, from 1 to 300 minutes. Drag or enter a number. At each scheduled DJ break, one due topic plays. Shorter gaps get more turns. Ties are randomized.':'Enable a topic above to set its timing. Until then, the DJ introduces tracks only.'),
    grid(enabled.map(id=>range(names[id],id,blocked(id)?'Waiting for Region & Location.':id==='NEWS' && beats.length?'Minimum gap across all news subjects.':null))),
    news && h('div',{className:'hr-editor'},h('b',null,'News timing'),
      beats.length>0 && hint('A subject needs both its own gap and the overall News gap. Set News to 1 minute to let the subjects set the pace.'),
      grid([...beats.map(name=>range(name,subjectKey(name),minutes(s,subjectKey(name))<minutes(s,'NEWS')?'Limited by the '+minutes(s,'NEWS')+' min News gap.':null)),
        option('News history','maxNewsHistory',scheduler.maxNewsHistory ?? 3,10,'stories')])),
    h('b',null,'Station jingles'),
    hint(s.jingles?'These limits apply after songs finish.':'Jingles are off. Enable them in My station.'),
    grid([option('Jingle chance','sweeperProbability',Math.round((scheduler.sweeperProbability ?? .35)*100),100,'%',1,0,100),
      option('Jingle cooldown','sweeperCooldownMin',scheduler.sweeperCooldownMin ?? 1.5,300,'min',.5)]),
    h('button',{type:'button',onClick:()=>patch({topicMinutes:{},scheduler:{...scheduler,newsCooldownMin:20,weatherCooldownMin:20,maxNewsHistory:3,sweeperProbability:.35,sweeperCooldownMin:1.5}})},'Reset timing to defaults'))
}
