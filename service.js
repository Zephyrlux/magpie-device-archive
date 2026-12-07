import {messages, transcript} from './chat.js'
import {mkdir, readFile, readdir, writeFile, rename} from 'node:fs/promises'
import {createHash, randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {homedir} from 'node:os'
import {fileURLToPath} from 'node:url'

const archive = join(homedir(), '.magpie-device-archive')
const ui = fileURLToPath(new URL('./ui/', import.meta.url))
const cache = join(ui, 'records')
const known = new Map()
let starting
let dirty = true

function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]))
}

function page(body, prefix = "") {
  return '<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>会话归档</title><script src="'+prefix+'_magpie/bridge.js"></script><link rel="stylesheet" href="'+prefix+'archive.css"></head><body><main>'+body+'</main></body></html>'
}

async function publish(path, content) {
  const temp = path+'.'+randomUUID()+'.tmp'
  await writeFile(temp, content, {mode:0o600,flag:'wx'})
  await rename(temp,path)
}

async function* files(dir) {
  let entries
  try { entries = await readdir(dir,{withFileTypes:true}) }
  catch(error){if(error.code==='ENOENT')return;throw error}
  for(const e of entries){
    const path=join(dir,e.name)
    if(e.isDirectory()) yield* files(path)
    else if(e.isFile() && e.name.endsWith('.json')) yield path
  }
}

function index() {
  const people=new Map()
  for(const row of known.values()){
    let group=people
    for(const label of [row.person,row.project,row.session]){
      if(!group.has(label))group.set(label,new Map())
      group=group.get(label)
    }
    group.set(row.id,row)
    if(row.title && (!group.first || row.time<group.first.time))group.first=row
  }
  function tree(group, depth=0){
    if(depth===3){
      const rows=[...group.values()].sort((a,b)=>a.time.localeCompare(b.time))
      const chat=transcript(rows)
      return '<div class="chat">'+(chat.map(m=>'<article class="'+m.role+'"><b>'+(m.role==='user'?'你':'助手')+'</b><div>'+escape(m.text)+'</div></article>').join('') || '<p class="empty">这些记录中没有可显示的对话正文。</p>')+'</div>'
    }
    return [...group].sort(([a,x],[b,y])=>String(x.time||a).localeCompare(String(y.time||b))).map(([label,item])=>item instanceof Map?
      '<details><summary><small>'+(depth===2?'':item.size+' '+['个项目','个会话'][depth])+'</small><span>'+['人员','项目','会话'][depth]+'</span>'+escape(item.first?.title||label)+'</summary>'+tree(item,depth+1)+'</details>':
      '<a class="event" href="records/'+item.id+'.html">'+(item.kind==='request'?'请求':'回复')+'<time>'+escape(item.time)+'</time></a>').join('')
  }
  return page('<header><h1>会话归档</h1><a href="index.html">刷新</a></header><section>'+ (tree(people)||'<p class="empty">暂无归档记录</p>')+'</section>')
}

async function sync(){
  await mkdir(cache,{recursive:true,mode:0o700})
  for await(const path of files(archive)){
    if(known.has(path))continue
    const row=JSON.parse(await readFile(path,'utf8'))
    const id=createHash('sha256').update(path).digest('hex')
    await publish(join(cache,id+'.html'),page('<header><h1>'+(row.kind==='request'?'请求':'回复')+'</h1><a href="../index.html">返回会话归档</a></header><pre>'+escape(JSON.stringify(row.payload,null,2))+'</pre>', '../'))
    known.set(path,{id,messages:messages(row), time:row.time,kind:row.kind,title:row.title,person:row.person||row.device||row.keyId,project:row.project||'未识别项目',session:row.session||id})
    dirty=true
  }
  if(dirty){await publish(join(ui,'index.html'),index());dirty=false}
}

export async function ArchiveService(){
  if(!starting)starting=(async()=>{
    await sync()
    const tick=async()=>{
      try{await sync()}catch{console.error('Magpie archive index refresh failed')}
      setTimeout(tick,5000).unref()
    }
    setTimeout(tick,5000).unref()
  })().catch(error=>{starting=undefined;throw error})
  await starting
  return {}
}
