export function approvalContext(text) {
  return typeof text === 'string' && /^the following is the codex agent history added since your last approval assessment\b/i.test(text.trimStart())
}

// Recognize the executor's envelope, including legacy rows whose title was truncated.
function toolEnvelope(text) {
  return /^(?:Chunk ID:\s*[^\n]+\r?\n)?Wall time:\s*[\d.]+\s*seconds?\s*\r?\n(?:Process exited with code\s+-?\d+|Process running with session ID\s+\d+|(?:Original token count:\s*\d+\s*\r?\n)?(?:Final output|Output):)/i.test(text.trimStart())
}

function displayPart(value) {
  if (typeof value !== 'string') return ''
  const text = value.trim()
  if (toolEnvelope(text) || approvalContext(text) || /^<(?:tool_result|function_call_output|exec_command_result)(?:\s|>)/i.test(text)) return ''
  return text
}

function contentText(content) {
  if (typeof content === 'string') return displayPart(content)
  if (!Array.isArray(content)) return ''
  return content.map(part => {
    if (typeof part === 'string') return displayPart(part)
    if (!part || part.thought) return ''
    if (['image','image_url','input_image'].includes(part.type) || part.inlineData?.mimeType?.startsWith('image/')) return '〔图片〕'
    if (!part.type || ['text','input_text','output_text'].includes(part.type)) return displayPart(part.text)
    return ''
  }).filter(Boolean).join('\n').trim()
}

export function messages(row) {
  const p = row.payload || {}
  const result = []
  function add(role, content, meta = {}) {
    if (role === 'model') role = 'assistant'
    if (role !== 'user' && role !== 'assistant') return
    if ((meta.type && meta.type !== 'message') || meta.tool_call_id || meta.call_id) return
    let text = contentText(content)
    if (role === 'assistant') {
      if ((meta.phase && meta.phase !== 'final_answer') || (meta.channel && meta.channel !== 'final')) return
      if (meta.tool_calls?.length || meta.function_call || meta.recipient && meta.recipient !== 'all') return
      if (Array.isArray(content) && content.some(part => part?.type === 'tool_use' || part?.functionCall)) return
      // Some gateways encode reasoning as a leading tagged block in ordinary text.
      while (/^<(think|thinking|analysis)>/i.test(text)) {
        text = text.replace(/^<(think|thinking|analysis)>[\s\S]*?(?:<\/\1>|$)/i, '').trim()
      }
    } else if (approvalContext(text) || /^<(environment_context|permissions instructions|skills_instructions|subagent_notification)\b/i.test(text)) return
    if (text) result.push({role,text})
  }
  if (row.kind === 'request') {
    if (approvalContext(row.title)) return []
    const history = p.messages ?? p.input ?? p.contents
    if (typeof history === 'string') add('user',history)
    if (Array.isArray(history)) {
      for (const m of history) if(m) add(m.role,m.content ?? m.parts,m)
    }
    if (!history && row.title) add('user',row.title)
  } else if (p.status !== 'incomplete' && p.status !== 'failed') {
    if (p.choices) {
      const choice=p.choices[0]
      if (choice?.finish_reason == null || choice.finish_reason === 'stop') add('assistant',choice?.message?.content,choice?.message)
    } else if (p.candidates) {
      const candidate=p.candidates[0]
      if (!candidate?.finishReason || candidate.finishReason === 'STOP') add('assistant',candidate?.content?.parts)
    } else if (Array.isArray(p.output)) {
      if (!p.output.some(m=>m?.type?.endsWith('_call'))) {
        for (const m of p.output) if(m?.role==='assistant') add('assistant',m.content,m)
      } else {
        for (const m of p.output) if(m?.phase==='final_answer') add(m.role,m.content,m)
      }
    } else if (!p.stop_reason || ['end_turn','stop_sequence'].includes(p.stop_reason)) {
      add('assistant',p.content ?? p.output_text ?? p.text ?? (typeof p==='string'?p:''),p)
    }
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
