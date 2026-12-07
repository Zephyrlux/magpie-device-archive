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

function page(body) {
  return '<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>会话归档</title><style>:root{color-scheme:light dark;font:15px system-ui}body{padding:1rem 2rem}summary,a{cursor:pointer}details,p{margin:.65rem 1rem}pre{white-space:pre-wrap;overflow-wrap:anywhere}a{color:inherit}</style><body>'+body+'</body></html>'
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
  function tree(group){
    return [...group].sort(([a,x],[b,y])=>String(x.time||a).localeCompare(String(y.time||b))).map(([label,item])=>item instanceof Map?
      '<details><summary>'+escape(item.first?.title||label)+'</summary>'+tree(item)+'</details>':
      '<p><a href="records/'+item.id+'.html">'+escape(item.time)+' · '+(item.kind==='request'?'请求':'回复')+'</a></p>').join('')
  }
  return page('<h2>会话归档</h2><a href="index.html">刷新</a>'+ (tree(people)||'<p>暂无归档记录</p>'))
}

async function sync(){
  await mkdir(cache,{recursive:true,mode:0o700})
  for await(const path of files(archive)){
    if(known.has(path))continue
    const row=JSON.parse(await readFile(path,'utf8'))
    const id=createHash('sha256').update(path).digest('hex')
    await publish(join(cache,id+'.html'),page('<a href="../index.html">返回会话归档</a><pre>'+escape(JSON.stringify(row.payload,null,2))+'</pre>'))
    known.set(path,{id, time:row.time,kind:row.kind,title:row.title,person:row.person||row.device||row.keyId,project:row.project||'未识别项目',session:row.session||id})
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
