import {collect, answerHtml} from './attachments.js'
import {clientEvents} from './client-events.js'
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
const sources=new Map()
let starting
let dirty = true

function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]))
}

function page(body, prefix = "") {
  return '<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>会话归档</title><script src="'+prefix+'_magpie/bridge.js"></script><link rel="stylesheet" href="'+prefix+'archive.css"></head><body><main>'+body+'</main>'+(!prefix?'<script src="activity.js"></script>':'')+'</body></html>'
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

const messageClock=new Intl.DateTimeFormat('zh-CN',{
  timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
})
function messageTime(message){
  const date=new Date(message.time ?? NaN)
  if(!Number.isFinite(date.getTime()))return '<time>时间未知</time>'
  const archive=message.source==='archive'
  return '<time datetime="'+date.toISOString()+'" title="北京时间 · '+(archive?'网关首次记录':'客户端消息时间')+'">'+(archive?'首次记录 ':'')+messageClock.format(date)+'</time>'
}

function index(revision) {
  const people=new Map()
  for(const row of known.values()){
    let group=people
    for(const label of [row.person,row.project,row.session]){
      if(!group.has(label))group.set(label,new Map())
      group=group.get(label)
      if(!group.latest || row.time>group.latest) group.latest=row.time
      if(row.kind==='request' && (!group.lastCall || row.time>group.lastCall)) group.lastCall=row.time
    }
    group.set(row.id,row)
    if(row.title && (!group.first || row.time<group.first.time))group.first=row
  }
  function tree(group, depth=0, ancestors=[]){
    if(depth===3){
      const rows=[...group.values()].sort((a,b)=>a.time.localeCompare(b.time))
      const chat=transcript(rows,sources.get(rows[0].session))
      const latest=rows.at(-1)
      const waiting=latest.kind==='request' ? '<p class="pending" data-start="'+Date.parse(latest.time)+'">等待回复归档</p>' : ''
      return '<div class="chat">'+(chat.map(m=>'<article class="'+m.role+'"><b>'+(m.role==='user'?'你':'助手')+' '+messageTime(m)+'</b><div>'+(m.role==='assistant'?answerHtml(m,escape):escape(m.text))+'</div></article>').join('') || '<p class="empty">现有记录中没有可确认的用户提问或最终回答。</p>')+waiting+'</div>'
    }
    return [...group].sort((a,b)=>(depth===0?(b[1].lastCall||'').localeCompare(a[1].lastCall||''):b[1].latest.localeCompare(a[1].latest))).map(([label,item])=>{
      const path=String(label).replaceAll('\\','/').replace(/\/$/,'')
      const slash=depth===1 ? path.lastIndexOf('/') : -1
      const name=depth===2 ? item.first?.title||label : slash>=0 ? path.slice(slash+1)||label : label
      const parent=slash>=0 ? path.slice(0,slash).replace(/^\/(Users|home)\/[^/]+/, '~') : ''
      const call=new Date(item.lastCall)
      const validCall=Number.isFinite(call.getTime())
      const state=depth===0 ? '<span class="activity" data-call="'+(validCall?call.getTime():'')+'">'+(validCall?'已调用':'暂无调用')+'</span>' : ''
      const lastCall=validCall ? call.toLocaleString('zh-CN',{hour12:false}) : '暂无记录'
      const count=depth<2 ? item.size+[' 个项目',' 个会话'][depth] : ''
      const date=new Date(item.latest)
      const when=Number.isNaN(date.getTime())?'':date.toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})
      const branch=[...ancestors,label]
      const key=createHash('sha256').update(JSON.stringify(branch)).digest('hex').slice(0,24)
      return '<details data-key="'+key+'"><summary title="'+escape(label)+'"><div class="row-text"><strong>'+escape(name)+'</strong> <em>'+escape(parent)+'</em>'+state+'</div><small>'+(depth===0?'最近调用 '+escape(lastCall):escape(when))+(count?'<br>'+count:'')+'</small></summary>'+tree(item,depth+1,branch)+'</details>'
    }).join('')
  }
  return page('<header data-revision="'+revision+'"><h1>会话归档</h1><a href="index.html">刷新</a></header><section>'+ (tree(people)||'<p class="empty">暂无归档记录</p>')+'</section>')
}

async function sync(){
  await mkdir(cache,{recursive:true,mode:0o700})
  for await(const path of files(archive)){
    if(known.has(path))continue
    const row=JSON.parse(await readFile(path,'utf8'))
    const id=createHash('sha256').update(path).digest('hex')
    await publish(join(cache,id+'.html'),page('<header><h1>'+(row.kind==='request'?'请求':'回复')+'</h1><a href="../index.html">返回会话归档</a></header><pre>'+escape(JSON.stringify(row.payload,null,2))+'</pre>', '../'))
    const visible = messages(row)
    await collect(row,visible,ui)
    const title = visible.findLast(m=>m.role==='user' && m.confirmed)?.text.slice(0,100)
    known.set(path,{id,messages:visible, time:row.time,kind:row.kind,title,person:row.person||row.device||row.keyId,project:row.project||'未识别项目',session:row.session||id})
    dirty=true
  }
  for(const session of new Set([...known.values()].map(row=>row.session))){
    const events=await clientEvents(session)
    if(events.length && sources.get(session)!==events){sources.set(session,events);dirty=true}
  }
  if(dirty){
    const revision=randomUUID()
    await publish(join(ui,'index.html'),index(revision))
    await publish(join(ui,'revision.js'),'globalThis.archiveRevision='+JSON.stringify(revision))
    dirty=false
  }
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
