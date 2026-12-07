(async function openArchive(){
  const message = document.querySelector('p')
  const retry = document.querySelector('button')
  retry.onclick = () => location.reload()
  const timer = setTimeout(() => {
    message.textContent = 'Magpie 尚未完成归档页面连接。'
    retry.hidden = false
  }, 12000)
  try {
    const runtime = globalThis.archiveRuntime
    if (!runtime) throw new Error('页面未收到归档服务的启动信息，请检查插件的加载状态。')
    await magpie.ready
    if (magpie.service && runtime.port !== 43528) {
      const options = await magpie.options.get()
      if (Number(options.archivePort) !== runtime.port) {
        await magpie.options.set({...options,archivePort:runtime.port})
        location.reload()
        return
      }
    }
    const url = new URL(magpie.service || 'http://127.0.0.1:'+runtime.port+'/',location.href)
    url.searchParams.set('access',runtime.token)
    location.replace(url)
  } catch (error) {
    clearTimeout(timer)
    message.textContent = error.message
    retry.hidden = false
  }
})()
