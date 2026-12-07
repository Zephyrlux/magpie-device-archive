// A gateway request is a replayable snapshot, not a new conversation turn.
function plain(content) {
  if (typeof content === 'string') return content.trim()
  if (!Array.isArray(content)) return ''
  return content.filter(p => ['text','Text','input_text','output_text'].includes(p?.type))
    .map(p => p.text).filter(t => typeof t === 'string').join('\n').trim()
}

// The approval worker can mark its machine verdict as a final assistant message.
function isApprovalVerdict(text) {
  if (!text.startsWith('{')) return false
  try {
    const value=JSON.parse(text)
    return ['allow','deny','escalate'].includes(value?.outcome)
      && Object.keys(value).every(key=>['outcome','rationale','reason','risk_level','user_authorization'].includes(key))
  } catch {
    return false
  }
}

function wrappedQuestion(text) {
  if (!/^# Files mentioned by the user:\s/m.test(text.trimStart().split('\n',1)[0]+'\n')) return ''
  const marker = /^## My request:[ \t]*\r?\n/m.exec(text)
  return marker ? text.slice(marker.index+marker[0].length).trim() : ''
}

export function clientEvent(record, session) {
  const p=record.payload, item=p?.item
  if (record.type!=='event_msg' || p?.type!=='item_completed' || p.thread_id!==session || !item?.id) return
  const user=item.type==='UserMessage'
  if (!user && !(item.type==='AgentMessage' && item.phase==='final_answer')) return
  const raw=plain(item.content)
  if (!user && isApprovalVerdict(raw)) return
  const text=user ? wrappedQuestion(raw)||raw : raw
  const timestamp=(user?p.started_at_ms:p.completed_at_ms) ?? record.timestamp
  const date=new Date(timestamp ?? NaN)
  if (text) return {role:user?'user':'assistant',text,id:item.id,...(Number.isFinite(date.getTime())?{time:date.toISOString(),source:'client'}:{})}
}

export function messages(row) {
  const p=row.payload
  if (!p || typeof p!=='object') return []
  const items=row.kind==='request' ? p.input??p.messages : p.output
  if (!Array.isArray(items)) return []
  const result=[]
  for (const m of items) {
    if (!m || (m.type && m.type!=='message')) continue
    const raw=plain(m.content)
    if (!raw) continue
    if (row.kind==='request' && m.role==='user') {
      const wrapped=wrappedQuestion(raw)
      // Bare role:user also carries synthetic prompts. Require client evidence.
      result.push({role:'user',text:wrapped||raw,confirmed:!!wrapped,id:m.id})
    } else if(m.role==='assistant' && m.phase==='final_answer' && !isApprovalVerdict(raw)) {
      result.push({role:'assistant',text:raw,confirmed:true,id:m.id})
    }
  }
  return result
}

export function transcript(rows, events=[]) {
  const key=m=>JSON.stringify([m.role,m.text || m.id])
  rows=rows.map(row=>({...row,messages:row.messages.map(m=>({...m,time:row.time,source:'archive'}))}))
  const firstSeen=new Map()
  for(const row of rows) for(const m of row.messages) {
    if(!firstSeen.has(key(m))) firstSeen.set(key(m),m.time)
  }
  const evidence=firstSeen
  const native=events.filter(m=>evidence.has(key(m))).map(m=>m.time?m:{...m,time:firstSeen.get(key(m)),source:'archive'})
  if (native.length) {
    const replies=rows.flatMap(r=>r.messages).filter(m=>m.attachments?.length)
    return native.map(m=>{
      const matches=replies.filter(r=>r.id===m.id || (m.text && r.text===m.text))
      return matches.length===1 ? {...m,attachments:matches[0].attachments} : m
    }).concat(replies.filter(m=>!m.text && !native.some(n=>n.id===m.id)).filter((m,i,a)=>a.findIndex(n=>n.id===m.id)===i))
  }
  const seenIds=new Set(), counts=new Map(), chat=[]
  for(const row of rows){
    const occurrences=new Map()
    for(const m of row.messages){
      if(!m.confirmed) continue
      const k=key(m), n=(occurrences.get(k)||0)+1
      occurrences.set(k,n)
      if(m.id && seenIds.has(m.id))continue
      if(m.id)seenIds.add(m.id)
      if(n<=(counts.get(k)||0))continue
      counts.set(k,n)
      chat.push(m)
    }
  }
  return chat
}
