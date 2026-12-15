// Draft Simulator API (/api/draft/*), used by the static app in public/draft/.
// Open to everyone for now: no login needed to view or edit (Naufal, 9 Dec 2026).
//
//   GET    /api/draft/state           -> { meta, links, draft, drafts, saved }
//   PUT    /api/draft/heroes/{id}     body: Hero  -> 204
//   PUT    /api/draft/links/{id}      body: Link  -> 204
//   DELETE /api/draft/links/{id}                  -> 204
//   PUT    /api/draft/draft           body: Draft -> 204   (board 1)
//   PUT    /api/draft/draft/{2|3}     body: Draft -> 204   (boards 2 and 3; state lists them in `drafts`)
//   PUT    /api/draft/saved/{id}      body: { name, at, draft, ... } -> 204   (named copies; state lists them in `saved`)
//   DELETE /api/draft/saved/{id}                  -> 204
//
// Every page polls /state every few seconds. To keep that cheap on the free plan,
// /state answers with an ETag built from a revision number; the browser sends it
// back and gets a 304 (one tiny database read) until someone changes something.

import type { D1Database } from './shared'

const ID = /^[A-Za-z0-9_.:@+~-]{1,120}$/
const MAX_BODY = 64_000

const TABLE = `CREATE TABLE IF NOT EXISTS draft_data (
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (kind, id)
)`
// kind: 'hero' | 'link' | 'draft' (id '' = board 1, '2' / '3' = other boards) | 'saved' (named draft copies) | 'rev' (id '', data = revision number)

let ready: Promise<unknown> | null = null
function ensureTable(db: D1Database) {
  ready ??= db.prepare(TABLE).run().catch((err) => { ready = null; throw err })
  return ready
}

function reply(status: number, body?: unknown, headers: Record<string, string> = {}): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  })
}

async function readRev(db: D1Database): Promise<string> {
  const row = await db.prepare("SELECT data FROM draft_data WHERE kind = 'rev' AND id = ''").first<{ data: string }>()
  return row?.data ?? '0'
}

async function bumpRev(db: D1Database) {
  await db.prepare(`INSERT INTO draft_data (kind, id, data) VALUES ('rev', '', '1')
    ON CONFLICT(kind, id) DO UPDATE SET data = CAST(CAST(data AS INTEGER) + 1 AS TEXT), updated_at = datetime('now')`).run()
}

async function readObject(request: Request): Promise<Record<string, unknown> | string> {
  const text = await request.text()
  if (text.length > MAX_BODY) return 'Too big.'
  try {
    const v = JSON.parse(text)
    if (!v || typeof v !== 'object' || Array.isArray(v)) return 'A JSON object is expected.'
    return v as Record<string, unknown>
  } catch { return 'Body must be JSON.' }
}

/** parts = ['api', 'draft', ...] */
export async function handleDraft(request: Request, db: D1Database, parts: string[]): Promise<Response> {
  await ensureTable(db)
  const [, , what, rawId] = parts
  const method = request.method

  if (what === 'state' && parts.length === 3 && method === 'GET') {
    const rev = await readRev(db)
    const etag = `"draft-${rev}"`
    const cache = { ETag: etag, 'Cache-Control': 'no-cache' }
    // Cloudflare may weaken the ETag (W/"...") when it compresses the reply.
    const sent = (request.headers.get('If-None-Match') ?? '').split(',').map((t) => t.trim().replace(/^W\//, ''))
    if (sent.includes(etag)) return new Response(null, { status: 304, headers: cache })
    const { results } = await db.prepare("SELECT kind, id, data FROM draft_data WHERE kind IN ('hero', 'link', 'draft', 'saved')").all<{ kind: string; id: string; data: string }>()
    const state: { meta: Record<string, unknown>; links: Record<string, unknown>; draft: unknown; drafts: Record<string, unknown>; saved: Record<string, unknown> } = { meta: {}, links: {}, draft: null, drafts: {}, saved: {} }
    for (const r of results) {
      let v: unknown
      try { v = JSON.parse(r.data) } catch { continue }
      if (r.kind === 'hero') state.meta[r.id] = v
      else if (r.kind === 'link') state.links[r.id] = v
      else if (r.kind === 'saved') state.saved[r.id] = v
      else if (r.id === '') state.draft = v
      else state.drafts[r.id] = v
    }
    return reply(200, state, cache)
  }

  if (what === 'draft' && (parts.length === 3 || parts.length === 4) && method === 'PUT') {
    const board = parts.length === 4 ? decodeURIComponent(rawId) : '1'
    if (!['1', '2', '3'].includes(board)) return reply(400, { error: 'Bad board.' })
    const body = await readObject(request)
    if (typeof body === 'string') return reply(400, { error: body })
    await db.prepare(`INSERT INTO draft_data (kind, id, data) VALUES ('draft', ?, ?)
      ON CONFLICT(kind, id) DO UPDATE SET data = excluded.data, updated_at = datetime('now')`).bind(board === '1' ? '' : board, JSON.stringify(body)).run()
    await bumpRev(db)
    return reply(204)
  }

  if ((what === 'heroes' || what === 'links' || what === 'saved') && parts.length === 4) {
    const id = decodeURIComponent(rawId)
    if (!ID.test(id)) return reply(400, { error: 'Bad id.' })
    const kind = what === 'heroes' ? 'hero' : what === 'links' ? 'link' : 'saved'
    if (method === 'PUT') {
      const body = await readObject(request)
      if (typeof body === 'string') return reply(400, { error: body })
      await db.prepare(`INSERT INTO draft_data (kind, id, data) VALUES (?, ?, ?)
        ON CONFLICT(kind, id) DO UPDATE SET data = excluded.data, updated_at = datetime('now')`).bind(kind, id, JSON.stringify(body)).run()
      await bumpRev(db)
      return reply(204)
    }
    if (method === 'DELETE' && (kind === 'link' || kind === 'saved')) {
      await db.prepare('DELETE FROM draft_data WHERE kind = ? AND id = ?').bind(kind, id).run()
      await bumpRev(db)
      return reply(204)
    }
  }

  return reply(404, { error: 'Not found.' })
}
