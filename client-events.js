import {homedir} from 'node:os'
import {join} from 'node:path'
import {readdir,stat} from 'node:fs/promises'
import {createReadStream} from 'node:fs'
import {createInterface} from 'node:readline'
import {clientEvent} from './chat.js'

const root=process.env.CODEX_HOME || join(homedir(),'.codex')
const sources=new Map()
export async function clientEvents(session){
  // Codex UUIDv7 embeds the rollout start date; check neighbouring local dates.
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(session))return []
  const stamp=parseInt(session.replace('-','').slice(0,12),16)
  let source=sources.get(session)
  if(!source){
    for(const day of [0,-1,1]){
      const dir=join(root,'sessions',...new Date(stamp+day*86400000).toISOString().slice(0,10).split('-'))
      const entries=await readdir(dir).catch(()=>[])
      const name=entries.find(n=>n.startsWith('rollout-') && n.endsWith('-'+session+'.jsonl'))
      if(name){source={path:join(dir,name)}; sources.set(session,source);break}
    }
  }
  if(!source)return []
  const info=await stat(source.path).catch(()=>null)
  if(!info)return []
  if(source.size===info.size && source.mtime===info.mtimeMs)return source.events
  const events=new Map()
  for await(const line of createInterface({input:createReadStream(source.path),crlfDelay:Infinity})){
    try{
      const event=clientEvent(JSON.parse(line),session)
      if(event)events.set(event.id,event)
    }catch(error){if(!(error instanceof SyntaxError))throw error}
  }
  Object.assign(source,{size:info.size,mtime:info.mtimeMs,events:[...events.values()]})
  return source.events
}
