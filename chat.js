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

function questionText(raw) {
  const text=wrappedQuestion(raw)||raw
  const clean=text.replace(/^[ \t]*<image\s+name=(?:"\[Image #\d+\]"|\[Image #\d+\])\s+path="[^"\r\n]+">\s*(?:<\/image>)?[ \t]*$/gm,'').trim()
  return clean || (text.trim() ? '〔图片〕' : '')
}

export function clientEvent(record, session) {
  const p=record.payload, item=p?.item
  if (record.type!=='event_msg' || p?.type!=='item_completed' || p.thread_id!==session || !item?.id) return
  const user=item.type==='UserMessage'
  if (!user && !(item.type==='AgentMessage' && item.phase==='final_answer')) return
  const raw=plain(item.content)
  if (!user && isApprovalVerdict(raw)) return
  const text=user ? questionText(raw) : raw
  const timestamp=(user?p.started_at_ms:p.completed_at_ms) ?? record.timestamp
  const date=new Date(timestamp ?? NaN)
  if (text) return {role:user?'user':'assistant',text,id:item.id,...(Number.isFinite(date.getTime())?{time:date.toISOString(),source:'client'}:{})}
}

export function messages(row) {
  const p=row.payload
  if (!p || typeof p!=='object') return []
  const input=row.kind==='request' ? p.input??p.messages : p.output
  const items=typeof input==='string' && row.kind==='request' ? [{role:'user',content:input}] : input
  if (!Array.isArray(items)) return []
  const result=[]
  for (const m of items) {
    if (!m || (m.type && m.type!=='message')) continue
    const raw=plain(m.content)
    if (!raw) continue
    if (row.kind==='request' && m.role==='user') {
      const wrapped=wrappedQuestion(raw)
      // The hook persists the first 100 characters of Magpie's latest user query.
      // Match that field against the original message; never display a truncated title as a question.
      const queryMatch=!!row.title && raw.slice(0,100)===row.title.trim()
      const internal=/^(?:<[^>]*(?:context|instructions|notification)\b|the following is the codex agent history\b|(?:chunk id:[^\n]*\s+)?wall time:\s*[\d.]+ seconds|# AGENTS\.md instructions\b)/i.test(raw)
      const confirmed=!!wrapped || (queryMatch && !internal && !m.tool_call_id && !m.call_id)
      result.push({role:'user',text:questionText(raw),confirmed,id:m.id})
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
  if (!native.length) return chat
  // Align client events with the gateway timeline. A partial client log must not
  // erase confirmed gateway-only questions, nor collapse genuine repeated turns.
  let cursor=0
  for(const event of native){
    const i=chat.findIndex((m,j)=>j>=cursor && key(m)===key(event))
    if(i<0){chat.splice(cursor++,0,event);continue}
    chat[i]={...chat[i],...event}
    cursor=i+1
  }
  return chat
}
