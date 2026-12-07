
const pick=document.querySelector('#pick'), tree=document.querySelector('#tree'), status=document.querySelector('#status')
function branch(parent,label){
  const d=document.createElement('details'), s=document.createElement('summary')
  s.textContent=label; d.append(s); parent.append(d); return d
}
pick.onchange=async()=>{
  pick.disabled=true; tree.replaceChildren(); const people=new Map(); let skipped=0,count=0
  try{
    for(const f of Array.from(pick.files).filter(f=>f.name.endsWith('.json')).sort((a,b)=>a.name.localeCompare(b.name))){
      try{
        const r=JSON.parse(await f.text()); if(!r.keyId || !r.kind){skipped++;continue}
        const values=[r.person||r.device||r.keyId,r.project||'未识别项目',r.session||f.webkitRelativePath]
        let map=people, parent=tree
        for(const [level,key] of values.entries()){
          if(!map.has(key)){
            const node=branch(parent,key)
            map.set(key,{node,children:new Map(),titled:false})
          }
          const item=map.get(key)
          if(level===2 && r.title && !item.titled){item.node.firstChild.textContent=r.title+' · '+key;item.titled=true}
          parent=item.node;map=item.children
        }
        const event=branch(parent,(r.kind==='request'?'请求':'回复')+' · '+r.time)
        event.ontoggle=async()=>{if(event.open && event.children.length===1){const pre=document.createElement('pre');event.append(pre);pre.textContent=JSON.stringify(JSON.parse(await f.text()).payload,null,2)}}
        count++
      }catch{skipped++}
    }
    status.textContent=count+' 条归档记录'+(skipped?'，跳过 '+skipped+' 个文件':'')
  }finally{pick.disabled=false}
}
