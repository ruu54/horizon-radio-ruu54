import {topics,defaults,topicNames,newsArea} from './studio.js'
import {subjectKey} from './schedule.js'

const beats=['Sports','Politics','Music','Entertainment','Technology','Science','Business','Culture','Environment','Gaming','Community']
export function TopicPicker({R,s,patch}) {
  const h=R.createElement, chosen=s.elements ?? defaults, custom=s.customTopics || []
  const [draft,edit]=R.useState(null)
  const [manage,show]=R.useState(false)
  const hidden=s.hiddenTopics || []
  const names=topicNames(s)
  const button=(label,onClick,props={})=>h('button',{type:'button',onClick,...props},label)
  const check=(label,checked,onChange)=>h('label',{className:'hr-choice'},h('input',{type:'checkbox',checked,onChange}),label)
  const field=(label,control)=>h('label',{className:'hr-field'},label,control)
  const toggle=(list,item)=>list.includes(item)?list.filter(v=>v!==item):[...list,item]
  const duplicate=draft && Object.entries(names).some(([id,name])=>id!==draft.id && name.toLowerCase()===draft.name.trim().toLowerCase())
  function save(){
    if(!draft.name.trim() || duplicate)return
    const item={...draft,name:draft.name.trim(),detail:draft.detail.trim(),id:draft.id || 'custom-'+crypto.randomUUID()}
    patch(draft.id?{customTopics:custom.map(t=>t.id===draft.id?item:t)}:
      {customTopics:[...custom,item],elements:[...chosen,item.id]})
    edit(null)
  }
  function remove(id){
    const topicWeights={...s.topicWeights}
    if(!topics[id])delete topicWeights[id]
    patch({topicWeights,elements:chosen.filter(v=>v!==id),...(topics[id]?{hiddenTopics:[...hidden,id]}:{customTopics:custom.filter(t=>t.id!==id)})})
    if(draft?.id===id)edit(null)
  }
  const scope=s.newsScope || 'Any region', selected=s.newsBeats || []
  const extra=s.customBeats || [], hiddenBeats=s.hiddenBeats || []
  const [newsDraft,setDraft]=R.useState(null)
  const [managingNews,manageNews]=R.useState(false)
  const subjects=[...beats,...extra]
  const subject=newsDraft?.name.trim() || ''
  const repeated=subjects.some(name=>name!==newsDraft?.original && name.toLowerCase()===subject.toLowerCase())
  function saveSubject(){
    if(!subject || repeated)return
    const old=newsDraft.original
    const rename=name=>name===old?subject:name
    const topicWeights={...s.topicWeights}
    if(old && old!==subject && topicWeights[subjectKey(old)]!=null){
      topicWeights[subjectKey(subject)]=topicWeights[subjectKey(old)]
      delete topicWeights[subjectKey(old)]
    }
    patch({topicWeights,customBeats:old?extra.map(rename):[...extra,subject],
      newsBeats:old?selected.map(rename):[...selected,subject]})
    setDraft(null)
  }
  function removeSubject(name){
    if(newsDraft?.original===name)setDraft(null)
    const topicWeights={...s.topicWeights}
    if(!beats.includes(name))delete topicWeights[subjectKey(name)]
    patch({topicWeights,newsBeats:selected.filter(v=>v!==name),
      ...(beats.includes(name)?{hiddenBeats:[...hiddenBeats,name]}:{customBeats:extra.filter(v=>v!==name)})})
  }
  return h('div',{className:'hr-picker'},
    h('div',{className:'hr-topics'},...Object.entries(names).filter(([id])=>!hidden.includes(id)).map(([id,name])=>
      h('div',{key:id,className:'hr-topic'},
        check(name,chosen.includes(id),()=>patch({elements:toggle(chosen,id)})),
        manage && !topics[id] && button('Edit',()=>edit(custom.find(t=>t.id===id)),{'aria-label':'Edit '+name}),
        manage && button('×',()=>remove(id),{'aria-label':'Remove '+name})))),
    h('div',{className:'hr-grid'},
      button('+ Add topic',()=>edit({name:'',detail:'',search:false})),
      button(manage?'Done':'Manage topics',()=>show(!manage)),
      manage && hidden.length>0 && button('Restore built-in topics',()=>patch({hiddenTopics:[]}))),
    draft && h('div',{className:'hr-editor'},
      field('Topic name',h('input',{maxLength:70,value:draft.name,placeholder:'Behind the album cover',onChange:e=>edit({...draft,name:e.target.value})})),
      field('What should the DJ talk about? · optional',h('textarea',{rows:2,value:draft.detail,placeholder:'Tell the story behind the artwork and who designed it.',onChange:e=>edit({...draft,detail:e.target.value})})),
      check('Use Google Search for current facts',draft.search,()=>edit({...draft,search:!draft.search})),
      duplicate && h('small',null,'This name already exists. Check hidden topics in Manage topics.'),
      h('div',{className:'hr-grid'},button(draft.id?'Save changes':'Save & enable',save,{disabled:!draft.name.trim() || duplicate}),button('Cancel',()=>edit(null)))),
    chosen.includes('NEWS') && h('div',{className:'hr-editor'},
      h('b',null,'News preferences'),
      h('p',{className:'hr-note'},'Choose the subjects you want to hear. Leave all unchecked for general headlines or use your own brief.'),
      h('div',{className:'hr-topics'},...subjects.filter(beat=>!hiddenBeats.includes(beat)).map(beat=>
        h('div',{key:beat,className:'hr-topic'},
          check(beat,selected.includes(beat),()=>patch({newsBeats:toggle(selected,beat)})),
          managingNews && extra.includes(beat) && button('Edit',()=>setDraft({name:beat,original:beat}),{'aria-label':'Edit news subject '+beat}),
          managingNews && button('×',()=>removeSubject(beat),{'aria-label':'Remove news subject '+beat})))),
      h('div',{className:'hr-grid'},
        button('+ Add news subject',()=>setDraft({name:''})),
        button(managingNews?'Done managing news':'Manage news subjects',()=>manageNews(!managingNews)),
        managingNews && hiddenBeats.length>0 && button('Restore built-in subjects',()=>patch({hiddenBeats:[]}))),
      newsDraft && h('div',{className:'hr-picker'},
        field('News subject',h('input',{maxLength:100,placeholder:'Indonesian football, space exploration…',value:newsDraft.name,
          onChange:e=>setDraft({...newsDraft,name:e.target.value}),
          onKeyDown:e=>{if(e.key==='Enter' && !e.nativeEvent.isComposing)saveSubject()}})),
        repeated && h('small',null,'This subject already exists. You can restore hidden subjects under Manage news subjects.'),
        h('div',{className:'hr-grid'},button(newsDraft.original?'Save subject':'Save & enable subject',saveSubject,{disabled:!subject || repeated}),button('Cancel',()=>setDraft(null)))),
      h('div',{className:'hr-grid'},
        field('Coverage',h('select',{value:scope,onChange:e=>patch({newsScope:e.target.value})},
          ...['Any region','Local','National','International'].map(v=>h('option',{key:v},v)))),
        ['Local','National'].includes(scope) && h('small',null,newsArea(s)?'Using Region & Location · '+newsArea(s):'Open Language & location and set your region to enable this coverage.')),
      field('Custom news brief · optional',h('textarea',{rows:3,value:s.newsBrief || '',placeholder:'Focus on football transfers and upcoming matches. No score spoilers.',onChange:e=>patch({newsBrief:e.target.value})}))))
}
