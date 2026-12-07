import assert from 'node:assert/strict'
import {test} from 'node:test'
import {clientEvent,messages,transcript} from '../chat.js'
test('replayed history, attachment envelope and untyped approval reply',()=>{
  const q='更新表格', a='已更新', follow='再核实'
  const u={role:'user',content:'# Files mentioned by the user:\n附件\n## My request:\n'+q}
  const f={role:'assistant',phase:'final_answer',content:a}
  const rows=[['request',{input:[u]}],['reply',{output:[f]}],['request',{input:[u,f,{role:'user',content:follow}]}],['reply',{choices:[{message:{content:'{"outcome":"allow"}'}}]}],['request',{input:[u,f,{role:'user',content:follow},{role:'user',content:'unknown process text'}]}]].map(([kind,payload])=>({messages:messages({kind,payload})}))
  assert.deepEqual(transcript(rows).map(m=>m.text),[q,a])
  const events=[['UserMessage',q],['AgentMessage','checking','commentary'],['AgentMessage',a,'final_answer'],['UserMessage',follow],['UserMessage',follow]].map(([type,text,phase],id)=>clientEvent({type:'event_msg',payload:{thread_id:'s',type:'item_completed',item:{id:String(id),type,phase,content:[{type:'text',text}]}}},'s')).filter(Boolean)
  assert.deepEqual(transcript(rows,events).map(m=>m.text),[q,a,follow,follow])
})

test('approval worker final answers are excluded in replies, replay and client events',()=>{
  const verdict='{ "outcome": "allow" }'
  const item={type:'message',role:'assistant',phase:'final_answer',content:verdict}
  assert.deepEqual(messages({kind:'reply',payload:{output:[item]}}),[])
  assert.deepEqual(messages({kind:'request',payload:{input:[item,item]}}),[])
  assert.equal(clientEvent({type:'event_msg',payload:{type:'item_completed',thread_id:'s',item:{type:'AgentMessage',id:'1',phase:'final_answer',content:verdict}}},'s'),undefined)
  assert.equal(messages({kind:'reply',payload:{output:[{...item,content:'例如 '+verdict}]}}).length,1)
})
