function refreshActivity() {
  for(const badge of document.querySelectorAll('.activity[data-call]')){
    if(!badge.dataset.call) continue
    const elapsed=Date.now()-Number(badge.dataset.call)
    const active=elapsed>=0 && elapsed<300000
    badge.textContent=active?'近期活跃':'空闲'
    badge.classList.toggle('active',active)
    badge.title='按最近一次已归档请求判断，近 5 分钟有调用为近期活跃'
  }
}
refreshActivity()
setInterval(refreshActivity,15000)

const branches=Array.from(document.querySelectorAll('details[data-key]'))
const sessions=branches.filter(d=>d.querySelector(':scope > .chat'))
const replyCount=d=>d.querySelectorAll(':scope > .chat > article.assistant').length
function markReply(d){
  while(d){
    d.querySelector(':scope > summary').classList.add('new-reply')
    d=d.parentElement.closest('details[data-key]')
  }
}
function updatePending(){
  for(const p of document.querySelectorAll('.pending')){
    const recent=Date.now()-Number(p.dataset.start)<300000
    p.hidden=!recent
    p.closest('details').querySelector(':scope > summary').classList.toggle('waiting',recent)
  }
}
updatePending()
try{
  if(location.hash.startsWith('#archive=')){
    const state=JSON.parse(decodeURIComponent(location.hash.slice(9)))
    for(const d of branches) d.open=state.open.includes(d.dataset.key)
    for(const d of sessions){
      const old=state.counts[d.dataset.key]||0
      if(replyCount(d)>old || state.marked.includes(d.dataset.key)){
        markReply(d)
        for(const a of Array.from(d.querySelectorAll('article.assistant')).slice(old)) a.classList.add('fresh')
      }
    }
    requestAnimationFrame(()=>scrollTo(0,state.scroll))
    history.replaceState(null,'',location.pathname+location.search)
  }
}catch{}
let checking=false
function checkArchive(){
  updatePending()
  if(checking || document.hidden)return
  checking=true
  const script=document.createElement('script')
  script.src='revision.js?t='+Date.now()
  script.onerror=()=>{checking=false;script.remove()}
  script.onload=()=>{
    checking=false
    script.remove()
    if(!globalThis.archiveRevision || archiveRevision===document.querySelector('header')?.dataset.revision)return
    const state={
      open:branches.filter(d=>d.open).map(d=>d.dataset.key),
      counts:Object.fromEntries(sessions.map(d=>[d.dataset.key,replyCount(d)])),
      marked:sessions.filter(d=>!d.open && d.firstElementChild.classList.contains('new-reply')).map(d=>d.dataset.key),
      scroll:scrollY
    }
    const url=new URL(location.href)
    url.searchParams.set('rev',archiveRevision)
    url.hash='archive='+encodeURIComponent(JSON.stringify(state))
    location.replace(url.href)
  }
  document.head.appendChild(script)
}
setInterval(checkArchive,5000)
