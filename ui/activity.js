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
