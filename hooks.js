import {mkdir, writeFile, rename} from 'node:fs/promises'
import {randomUUID, createHash} from 'node:crypto'
import {homedir} from 'node:os'
import {join} from 'node:path'

function folder(value) {
  const raw = String(value)
  const label = raw.replace(/[^\p{L}\p{N}_-]/gu, '_').slice(0, 40)
  return label + '-' + createHash('sha256').update(raw).digest('hex').slice(0, 16)
}

async function record(kind, payload, ctx) {
  const id = ctx.key?.id
  const allowed = ctx.options?.keyIds
  if (!id || !Array.isArray(allowed) || !allowed.includes(id)) return
  const now = new Date().toISOString()
  const eventId = randomUUID()
  const root = join(homedir(), '.magpie-device-archive')
  const dir = join(root, folder(id), ctx.session ? folder(ctx.session) : 'unknown-session')
  await mkdir(dir, {recursive:true, mode:0o700})
  const file = join(dir, now.replace(/:/g, '-') + '-' + kind + '-' + eventId + '.json')
  const data = {time:now, kind, keyId:id, device:ctx.key.name, session:ctx.session, agent:ctx.agent, model:ctx.model, protocol:ctx.protocol, stream:ctx.stream, payload}
  await writeFile(file + '.tmp', JSON.stringify(data, null, 2), {mode:0o600, flag:'wx'})
  await rename(file + '.tmp', file)
}

export async function onRequest(body, ctx) { await record('request', body, ctx) }
export async function onResponse(reply, ctx) { await record('reply', reply, ctx) }
