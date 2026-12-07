export function approvalContext(text) {
  return typeof text === 'string' && /^the following is the codex agent history added since your last approval assessment\b/i.test(text.trimStart())
}

function contentText(content) {
  if (typeof content === 'string') return content.trim()
  if (!Array.isArray(content)) return ''
  return content.map(part => {
    if (typeof part === 'string') return part
    if (!part || part.thought) return ''
    if (['image','image_url','input_image'].includes(part.type) || part.inlineData?.mimeType?.startsWith('image/')) return '〔图片〕'
    if (!part.type || ['text','input_text','output_text'].includes(part.type)) return part.text || ''
    return ''
  }).filter(Boolean).join('\n').trim()
}

export function messages(row) {
  const p = row.payload || {}
  const result = []
  function add(role, content) {
    if (role === 'model') role = 'assistant'
    if (role !== 'user' && role !== 'assistant') return
    const text = contentText(content)
    if (text && !(role === 'user' && approvalContext(text))) result.push({role,text})
  }
  if (row.kind === 'request') {
    const history = p.messages ?? p.input ?? p.contents
    if (typeof history === 'string') add('user',history)
    if (Array.isArray(history)) {
      for (const m of history) if(m) add(m.role,m.content ?? m.parts)
    }
    if (!history && row.title) add('user',row.title)
  } else if (p.choices) {
    const m=p.choices[0]?.message
    add('assistant',m?.content)
  } else if (p.candidates) {
    add('assistant',p.candidates[0]?.content?.parts)
  } else if (Array.isArray(p.output)) {
    for (const m of p.output) if(m?.role==='assistant') add('assistant',m.content)
  } else {
    add('assistant',p.content ?? p.output_text ?? p.text ?? (typeof p==='string'?p:''))
  }
  return result
}

export function transcript(rows) {
  const chat=[]
  const same=(a,b)=>a.role===b.role && a.text===b.text
  for (const row of rows) {
    const incoming=row.messages
    if (!incoming.length) continue
    let overlap=Math.min(chat.length,incoming.length)
    while(overlap && !incoming.slice(0,overlap).every((m,i)=>same(m,chat[chat.length-overlap+i]))) overlap--
    if (!overlap && incoming.length>1 && incoming.every((m,i)=>chat[i] && same(m,chat[i]))) continue
    for(const m of incoming.slice(overlap)) chat.push(m)
  }
  return chat
}
