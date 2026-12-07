import assert from 'node:assert/strict'
import {test} from 'node:test'
import {messages, transcript} from '../chat.js'

test('executor output never becomes a question or answer when forwarded as text', () => {
  const log = 'Wall time: 0.0000 seconds\nProcess exited with code 0\nOriginal token count: 9866\nOutput:\n---\nname: "Spreadsheets"\n---\n# Spreadsheets skill'
  const question = '帮我更新这个表格'
  const answer = '表格已更新。'
  const input = [
    {role:'user', content:[{type:'input_text',text:question},{type:'input_text',text:log}]},
    {role:'user', content:'Chunk ID: abc123\n'+log},
    {type:'function_call_output',role:'user',content:log},
    {role:'assistant',phase:'commentary',content:'正在检查表格'}
  ]
  const rows = [
    {kind:'request',payload:{input}},
    {kind:'request',title:'The following is the Codex agent history added since your last approval assessment.',payload:{input}},
    {kind:'reply',payload:{text:log}},
    {kind:'reply',payload:{output:[{role:'assistant',phase:'final_answer',content:answer}]}}
  ]
  assert.deepEqual(transcript(rows.map(row=>({messages:messages(row)}))), [{role:'user',text:question},{role:'assistant',text:answer}])
  const quoted = '请解释这段日志：\n'+log
  assert.equal(messages({kind:'request',payload:{input:quoted}})[0].text, quoted)
})
