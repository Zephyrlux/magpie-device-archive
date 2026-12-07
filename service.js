import {createServer} from 'node:http'
import {randomBytes,createHash} from 'node:crypto'
import {readdir,readFile,writeFile,rename} from 'node:fs/promises'
import {homedir} from 'node:os'
import {join} from 'node:path'

const defaultPort = 43528
let startup
const root = join(homedir(), '.magpie-device-archive')
const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))

async function* records(dir=root) {
  let entries
  try { entries = await readdir(dir,{withFileTypes:true}) }
  catch(e){if(e.code==='ENOENT')return;throw e}
  for(const entry of entries){
    const path=join(dir,entry.name)
    if(entry.isDirectory()) yield* records(path)
    else if(entry.isFile() && entry.name.endsWith('.json')) yield path
  }
}

async function render(selected, token){
  const groups=new Map()
  for await(const path of records()){
    const id=createHash('sha256').update(path).digest('hex')
    if(selected && selected!==id)continue
    const row=JSON.parse(await readFile(path,'utf8'))
    if(selected)return '<a href="?access='+token+'">返回会话归档</a><pre>'+escape(JSON.stringify(row.payload,null,2))+'</pre>'
    let node=groups
    for(const label of [row.person||row.device||row.keyId,row.project||'未识别项目',row.session||id]){
      if(!node.has(label))node.set(label,new Map())
      node=node.get(label)
    }
    node.set(id,row.time+' · '+(row.kind==='request'?'请求':'回复'))
    if(row.title && (!node.first || row.time<node.first.time))node.first={time:row.time,title:row.title}
  }
  function tree(map){
    return [...map].sort((a,b)=>String(a[1] instanceof Map?a[0]:a[1]).localeCompare(String(b[1] instanceof Map?b[0]:b[1]))).map(([key,value])=>value instanceof Map?
      '<details><summary>'+escape(value.first?.title||key)+'</summary>'+tree(value)+'</details>':
      '<p><a href="?access='+token+'&amp;event='+key+'">'+escape(value)+'</a></p>').join('')
  }
  return tree(groups)||'<p>暂无归档。使用网关密钥发起一次对话后刷新此页。</p>'
}

export async function ArchiveService(input, options = {}){
  if (!startup) startup = start(options).catch(error => { startup = undefined; throw error })
  await startup
  return {}
}

async function start(options){
  const preferred = Number(options.archivePort) || defaultPort
  let port = preferred
  const token=randomBytes(32).toString('hex')
  const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'")
    const url=new URL(req.url,'http://localhost')
    if(req.method!=='GET'||req.headers.host!=='127.0.0.1:'+port||url.pathname!=='/'||url.searchParams.get('access')!==token){
      res.writeHead(404).end();return
    }
    try{
      const content=await render(url.searchParams.get('event'), token)
      res.setHeader('Content-Type','text/html; charset=utf-8')
      res.end('<!doctype html><meta charset=utf-8><title>会话归档</title><style>:root{color-scheme:light dark;font:15px system-ui}body{margin:2rem}details,p{padding:.4rem 1rem}summary{cursor:pointer}a{color:inherit}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style><h2>会话归档</h2><a href="?access='+token+'">刷新</a>'+content)
    }catch{res.writeHead(500).end('Archive read failed')}
  })
  function listen(number){
    return new Promise((ok, fail)=>{
      server.once('error', fail)
      server.listen(number,'127.0.0.1',()=>{
        server.removeListener('error', fail)
        ok()
      })
    })
  }
  try { await listen(preferred) }
  catch(error){
    if(error.code !== 'EADDRINUSE' && !/port.*in use/i.test(error.message))throw error
    await listen(0)
    port = server.address().port
  }
  try{
    const target=new URL('./ui/launch.js',import.meta.url)
    const temp=new URL('./launch-'+token+'.tmp',target)
    const launch = `(async()=>{
      await magpie.ready
      const options=await magpie.options.get()
      if(magpie.service && (Number(options.archivePort)||${defaultPort})!==${port}){
        await magpie.options.set({...options,archivePort:${port}})
        location.reload()
        return
      }
      location.replace(new URL((magpie.service||"http://127.0.0.1:${port}/")+"?access=${token}",location.href))
    })().catch(()=>{document.querySelector("p").textContent="归档服务未就绪，请重新打开会话归档。"})`
    await writeFile(temp,launch,{mode:0o600})
    await rename(temp,target)
  }catch(error){server.close();throw error}
  return {}
}
