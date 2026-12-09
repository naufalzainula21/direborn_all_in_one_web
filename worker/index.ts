/**
 * Direborn API Worker.
 * - /api/*  → JSON API backed by Cloudflare D1 (binding: DB)
 * - else    → the React app (static assets, binding: ASSETS)
 *
 * Two kinds of people use the app: visitors (anyone with the link, read-only)
 * and the admin, who signs in with an ID and password.
 * Secrets: ADMIN_ID (default "admin") and ADMIN_PASSWORD. If ADMIN_PASSWORD
 * isn't set, the older TEAM_KEY secret is used as the password.
 * POST /api/login returns a signed token; changes need `Authorization: Bearer <token>`.
 *
 * Every event is either 'public' (shown to visitors) or 'team' (only the signed-in
 * admin sees it). GET /api/calendar.ics?k=<feed key> serves every event as a
 * calendar feed that Google Calendar can subscribe to; GET /api/feed gives the
 * signed-in admin that link.
 *
 * Google Calendar two-way sync (google.ts): set GOOGLE_SERVICE_ACCOUNT (secret)
 * and GOOGLE_CALENDAR_ID. GET /api/google shows its status, POST /api/google/sync
 * syncs now, and a cron trigger syncs every 5 minutes.
 */

import { type D1Database, DIREBORN_STATUSES, type Env, type EventRow, minutesOf, PUBLIC_STATUSES, type TournamentRow, visibilityOf } from './shared'
import { googleStatus, pushDelete, pushRow, pushTournament, runSeed, runSync, SYNC_MIGRATIONS, SYNC_SCHEMA } from './google'

import { TYPES } from './shared'
import { handleDraft } from './draft'
const STATUSES = ['confirmed', 'pending', 'played'] as const
const VISIBILITIES = ['public', 'team'] as const

const PUBLIC_SQL = "(visibility = 'public' OR (visibility IS NULL AND type IN ('tournament', 'other')))"

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    time TEXT NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    opponent TEXT,
    status TEXT,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  'CREATE INDEX IF NOT EXISTS events_date ON events (date, time)',
  `CREATE TABLE IF NOT EXISTS tournaments (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT,
    format TEXT,
    prize TEXT,
    location TEXT,
    link TEXT,
    notes TEXT,
    placement TEXT,
    visibility TEXT NOT NULL DEFAULT 'public',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
]

/** Columns added after the first release; ALTER fails harmlessly if they already exist. */
const MIGRATIONS = [
  'ALTER TABLE events ADD COLUMN score_us INTEGER',
  'ALTER TABLE events ADD COLUMN score_them INTEGER',
  'ALTER TABLE events ADD COLUMN match_ids TEXT',
  'ALTER TABLE events ADD COLUMN visibility TEXT',
  'ALTER TABLE events ADD COLUMN duration_min INTEGER',
  'ALTER TABLE events ADD COLUMN tournament_id TEXT',
]

let schemaReady: Promise<unknown> | null = null
/** Create the table on first use, once per Worker instance. */
/**
 * Bump when SCHEMA / MIGRATIONS / one-time data steps change. When the stored
 * version matches, start-up costs one query instead of ~30 (Cloudflare's free
 * plan allows only 50 database calls per request).
 */
const SCHEMA_VERSION = '2026-12-07b'

function ensureSchema(db: D1Database) {
  schemaReady ??= (async () => {
    try {
      const v = await db.prepare("SELECT value FROM sync_state WHERE key = 'schema_version'").first<{ value: string }>()
      if (v?.value === SCHEMA_VERSION) return
    } catch { /* first run: table not there yet */ }
    for (const sql of [...SCHEMA, ...SYNC_SCHEMA]) await db.prepare(sql).run()
    for (const sql of [...MIGRATIONS, ...SYNC_MIGRATIONS]) {
      try { await db.prepare(sql).run() } catch { /* column already exists */ }
    }
    await runSeed(db)
    await db.prepare("INSERT INTO sync_state (key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .bind(SCHEMA_VERSION).run()
  })().catch((err) => {
    schemaReady = null
    throw err
  })
  return schemaReady
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

const error = (status: number, message: string) => json({ error: message }, status)

function toEvent(r: EventRow) {
  return {
    id: r.id,
    date: r.date,
    time: r.time,
    type: r.type,
    title: r.title,
    detail: r.detail === 'Added in Google Calendar' ? '' : r.detail, // internal marker, not for display
    ...(r.opponent ? { opponent: r.opponent } : {}),
    ...(r.status ? { status: r.status } : {}),
    ...(r.notes ? { notes: r.notes } : {}),
    ...(r.score_us != null && r.score_them != null ? { scoreUs: r.score_us, scoreThem: r.score_them } : {}),
    ...(r.match_ids ? { matchIds: r.match_ids.split(',') } : {}),
    visibility: visibilityOf(r),
    ...(r.duration_min ? { durationMin: r.duration_min } : {}),
    ...(r.tournament_id ? { tournamentId: r.tournament_id } : {}),
  }
}

function toTournament(t: TournamentRow) {
  return {
    id: t.id, name: t.name, startDate: t.start_date,
    ...(t.end_date ? { endDate: t.end_date } : {}),
    ...(t.format ? { format: t.format } : {}),
    ...(t.prize ? { prize: t.prize } : {}),
    ...(t.location ? { location: t.location } : {}),
    ...(t.link ? { link: t.link } : {}),
    ...(t.notes ? { notes: t.notes } : {}),
    ...(t.placement ? { placement: t.placement } : {}),
    ...(t.dates_tba ? { datesTba: true } : {}),
    ...(t.tier ? { tier: t.tier } : {}),
    direbornStatus: t.direborn_status ?? 'watching',
    visibility: t.visibility === 'team' ? 'team' : 'public',
  }
}

/** Validate a PATCH body: status, result (scoreUs/scoreThem), matchIds, notes. null clears a field. */
function parsePatch(body: unknown): Record<string, unknown> | string {
  if (!body || typeof body !== 'object') return 'Invalid body.'
  const b = body as Record<string, unknown>
  const out: Record<string, unknown> = {}
  if ('status' in b) {
    if (b.status !== null && !STATUSES.includes(b.status as (typeof STATUSES)[number])) return 'Unknown status.'
    out.status = b.status
  }
  if ('scoreUs' in b || 'scoreThem' in b) {
    const us = b.scoreUs, them = b.scoreThem
    if (us === null && them === null) { out.score_us = null; out.score_them = null }
    else {
      const ok = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 9
      if (!ok(us) || !ok(them)) return 'Scores must be whole numbers from 0 to 9.'
      out.score_us = us; out.score_them = them
    }
  }
  if ('matchIds' in b) {
    if (b.matchIds === null) out.match_ids = null
    else {
      if (!Array.isArray(b.matchIds) || b.matchIds.length > 9) return 'Up to 9 match IDs.'
      const ids = b.matchIds.map((x) => String(x).trim()).filter(Boolean)
      if (!ids.every((x) => /^\d{6,12}$/.test(x))) return 'Match IDs must be numbers (6–12 digits).'
      out.match_ids = ids.length ? ids.join(',') : null
    }
  }
  if ('notes' in b) {
    const notes = b.notes == null ? null : str(b.notes, 500)
    if (b.notes != null && notes === null) return 'Notes are too long (max 500 characters).'
    out.notes = notes || null
  }
  // Editing the event itself (all optional).
  const fields = parseFields(b, true)
  if (typeof fields === 'string') return fields
  Object.assign(out, fields)
  if (Object.keys(out).length === 0) return 'Nothing to update.'
  return out
}

function str(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null
  const s = v.trim()
  return s.length <= max ? s : null
}

/**
 * Validate the event's own fields. With partial=true only the fields present are
 * checked and returned (for PATCH); otherwise the required ones must be there.
 */
function parseFields(b: Record<string, unknown>, partial: boolean): Record<string, unknown> | string {
  const out: Record<string, unknown> = {}
  const has = (k: string) => !partial || k in b
  if (has('type')) {
    if (!TYPES.includes(b.type as (typeof TYPES)[number])) return 'Unknown event type.'
    out.type = b.type
  }
  if (has('date')) {
    const date = str(b.date, 10)
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Date must be YYYY-MM-DD.'
    out.date = date
  }
  if (has('time')) {
    const time = str(b.time, 5)
    if (!time || !(time === 'TBD' || /^([01]\d|2[0-3]):[0-5]\d$/.test(time))) return 'Time must be HH:MM or TBD.'
    out.time = time
  }
  if (has('title')) {
    const title = str(b.title, 100)
    if (!title) return 'Title is required (max 100 characters).'
    out.title = title
  }
  if (has('detail')) {
    const detail = b.detail == null ? '' : str(b.detail, 200)
    if (detail === null) return 'Detail is too long.'
    out.detail = detail
  }
  if ('opponent' in b) {
    const opponent = b.opponent == null ? null : str(b.opponent, 60)
    if (b.opponent != null && opponent === null) return 'Opponent is too long.'
    out.opponent = opponent || null
  }
  if ('visibility' in b) {
    if (!VISIBILITIES.includes(b.visibility as (typeof VISIBILITIES)[number])) return 'Visibility must be public or team.'
    out.visibility = b.visibility
  }
  if ('tournamentId' in b) {
    const t = b.tournamentId == null ? null : str(b.tournamentId, 64)
    if (b.tournamentId != null && !t) return 'Bad tournament id.'
    out.tournament_id = t
  }
  if ('durationMin' in b) {
    const d = b.durationMin
    if (d !== null && !(Number.isInteger(d) && (d as number) >= 15 && (d as number) <= 24 * 60)) return 'Duration must be 15 minutes to 24 hours.'
    out.duration_min = d
  }
  return out
}

type NewRow = Omit<EventRow, 'id'>

/** Validate a POST body; returns the row or an error message. */
function parseEvent(body: unknown): NewRow | string {
  if (!body || typeof body !== 'object') return 'Invalid body.'
  const b = body as Record<string, unknown>
  const fields = parseFields(b, false)
  if (typeof fields === 'string') return fields
  const status = b.status == null ? null : (b.status as string)
  if (status !== null && !STATUSES.includes(status as (typeof STATUSES)[number])) return 'Unknown status.'
  const notes = b.notes == null ? null : str(b.notes, 500)
  if (b.notes != null && notes === null) return 'Notes are too long (max 500 characters).'
  const row = { opponent: null, ...fields, status, notes: notes || null } as NewRow
  row.visibility = visibilityOf(row)
  row.duration_min = (fields.duration_min as number | null | undefined) ?? null
  row.tournament_id = (fields.tournament_id as string | null | undefined) ?? null
  return row
}

const TOKEN_DAYS = 30
const adminPassword = (env: Env) => env.ADMIN_PASSWORD || env.TEAM_KEY || ''
const adminId = (env: Env) => (env.ADMIN_ID || 'admin').trim().toLowerCase()

async function sign(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Compare without leaking where the strings differ. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

async function makeToken(env: Env): Promise<{ token: string; expires: number }> {
  const expires = Date.now() + TOKEN_DAYS * 86_400_000
  return { token: `${expires}.${await sign(adminPassword(env), `direborn-admin|${adminId(env)}|${expires}`)}`, expires }
}

/** True when the request carries a valid, unexpired admin token. */
async function authorized(request: Request, env: Env): Promise<boolean> {
  const secret = adminPassword(env)
  if (!secret) return false
  const m = /^Bearer (\d{10,16})\.([0-9a-f]{64})$/.exec(request.headers.get('Authorization') ?? '')
  if (!m || Number(m[1]) < Date.now()) return false
  return sameText(m[2], await sign(secret, `direborn-admin|${adminId(env)}|${m[1]}`))
}

/** Secret key in the calendar feed link. Changing the admin password changes it. */
const feedKey = async (env: Env) => (await sign(adminPassword(env), `direborn-ics|${adminId(env)}`)).slice(0, 32)

/** Escape text for an iCalendar property value. */
const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

/** Fold a content line at 75 bytes, as RFC 5545 asks. */
function fold(line: string): string {
  const enc = new TextEncoder()
  const out: string[] = []
  let cur = '', bytes = 0
  for (const ch of line) {
    const n = enc.encode(ch).length
    if (bytes + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0 }
    cur += ch; bytes += n
  }
  out.push(cur)
  return out.join('\r\n ')
}

/** 20261128T120000Z */
const icsUtc = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const icsDay = (iso: string) => iso.replace(/-/g, '')

const TYPE_NAME: Record<string, string> = { tournament: 'Match', scrim: 'Scrim', practice: 'Practice', other: 'Team event' }

function toIcs(rows: EventRow[], host: string): string {
  const stamp = icsUtc(new Date())
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Direborn//Team calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:Direborn team', 'X-WR-TIMEZONE:Asia/Jakarta', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H',
  ]
  for (const r of rows) {
    lines.push('BEGIN:VEVENT', `UID:${r.id}@${host}`, `DTSTAMP:${stamp}`)
    if (r.time === 'TBD') {
      const [y, m, d] = r.date.split('-').map(Number)
      const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10)
      lines.push(`DTSTART;VALUE=DATE:${icsDay(r.date)}`, `DTEND;VALUE=DATE:${icsDay(next)}`)
    } else {
      const start = new Date(`${r.date}T${r.time}:00+07:00`)
      lines.push(`DTSTART:${icsUtc(start)}`, `DTEND:${icsUtc(new Date(start.getTime() + minutesOf(r) * 60_000))}`)
    }
    const title = r.type === 'tournament' && r.opponent ? `${r.title}: Direborn vs ${r.opponent}` : r.title
    const desc = [
      `${TYPE_NAME[r.type] ?? 'Event'}${visibilityOf(r) === 'team' ? ' (team only)' : ''}`,
      r.time === 'TBD' ? 'Time not set yet' : '',
      r.detail, r.opponent && r.type !== 'tournament' ? `Opponent: ${r.opponent}` : '',
      r.score_us != null && r.score_them != null ? `Result: ${r.score_us}-${r.score_them}` : '',
      r.notes ?? '', `https://${host}/calendar`,
    ].filter(Boolean).join('\n')
    lines.push(`SUMMARY:${icsText(title)}`, `DESCRIPTION:${icsText(desc)}`, `CATEGORIES:${TYPE_NAME[r.type] ?? 'Event'}`, 'END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}

async function handleFeed(request: Request, env: Env, url: URL): Promise<Response> {
  if (!adminPassword(env)) return error(503, 'Admin login isn’t set up yet.')
  const k = url.searchParams.get('k') ?? ''
  if (!sameText(k, await feedKey(env))) return error(404, 'Not found.')
  if (!env.DB) return error(503, 'Database not connected.')
  await ensureSchema(env.DB)
  const { results } = await env.DB.prepare('SELECT * FROM events ORDER BY date, time LIMIT 3000').all<EventRow>()
  return new Response(toIcs(results, url.host), {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="direborn.ics"',
      'Cache-Control': 'no-store',
    },
  })
}

async function handleLogin(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return error(405, 'Method not allowed.')
  if (!adminPassword(env)) return error(503, 'Admin login isn’t set up yet. Add the ADMIN_PASSWORD secret in Cloudflare.')
  let body: Record<string, unknown>
  try { body = (await request.json()) as Record<string, unknown> } catch { return error(400, 'Body must be JSON.') }
  const id = typeof body.id === 'string' ? body.id.trim().toLowerCase() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  const ok = sameText(id, adminId(env)) && sameText(password, adminPassword(env))
  if (!ok) return error(401, 'Wrong ID or password.')
  return json(await makeToken(env))
}

async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
  const parts = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean) // ['api', 'events', id?]
  if (parts[1] === 'login' && parts.length === 2) return handleLogin(request, env)
  if (parts[1] === 'session' && parts.length === 2) return json({ admin: await authorized(request, env) })
  if (parts[1] === 'calendar.ics' && parts.length === 2 && request.method === 'GET') return handleFeed(request, env, url)
  if (parts[1] === 'feed' && parts.length === 2) {
    if (!(await authorized(request, env))) return error(401, 'Sign in as admin to get the calendar link.')
    return json({ url: `https://${url.host}/api/calendar.ics?k=${await feedKey(env)}` })
  }

  if (!env.DB) return error(503, 'Database not connected.')
  // Draft Simulator: its own table, open to everyone (no login for now).
  if (parts[1] === 'draft') return handleDraft(request, env.DB, parts)
  await ensureSchema(env.DB)

  if (parts[1] === 'google' && parts.length <= 3) {
    if (!(await authorized(request, env))) return error(401, 'Sign in as admin.')
    if (parts[2] === 'sync' && request.method === 'POST') {
      const result = await runSync(env, env.DB)
      return json({ ...result, status: await googleStatus(env, env.DB) })
    }
    if (!parts[2] && request.method === 'GET') return json(await googleStatus(env, env.DB))
    return error(404, 'Not found.')
  }

  if (parts[1] === 'tournaments' && parts.length <= 3) return handleTournaments(request, env, env.DB, parts[2])

  if (parts[1] !== 'events' || parts.length > 3) return error(404, 'Not found.')
  const id = parts[2]

  if (request.method === 'GET' && !id) {
    const from = url.searchParams.get('from')
    const to = url.searchParams.get('to')
    const where: string[] = []
    const binds: string[] = []
    // Visitors only get public events; the admin gets everything.
    if (!(await authorized(request, env))) where.push(PUBLIC_SQL)
    if (from && to) { where.push('date BETWEEN ? AND ?'); binds.push(from, to) }
    let sql = 'SELECT * FROM events'
    if (where.length) sql += ` WHERE ${where.join(' AND ')}`
    sql += ' ORDER BY date, time LIMIT 2000'
    const { results } = await env.DB.prepare(sql).bind(...binds).all<EventRow>()
    return json({ events: results.map(toEvent) })
  }

  if (request.method === 'POST' && !id) {
    if (!(await authorized(request, env))) return error(401, 'Sign in as admin to make changes.')
    let body: unknown
    try { body = await request.json() } catch { return error(400, 'Body must be JSON.') }
    const parsed = parseEvent(body)
    if (typeof parsed === 'string') return error(400, parsed)
    const newId = crypto.randomUUID()
    await env.DB.prepare(
      'INSERT INTO events (id, date, time, type, title, detail, opponent, status, notes, visibility, duration_min, tournament_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(newId, parsed.date, parsed.time, parsed.type, parsed.title, parsed.detail, parsed.opponent, parsed.status, parsed.notes, parsed.visibility, parsed.duration_min, parsed.tournament_id ?? null).run()
    await pushRow(env, env.DB, newId) // to Google; on failure it's retried by the next sync
    if (parsed.tournament_id) await markPlaying(env, env.DB, parsed.tournament_id)
    return json({ event: toEvent({ id: newId, ...parsed }) }, 201)
  }

  if (request.method === 'PATCH' && id) {
    if (!(await authorized(request, env))) return error(401, 'Sign in as admin to make changes.')
    let body: unknown
    try { body = await request.json() } catch { return error(400, 'Body must be JSON.') }
    const patch = parsePatch(body)
    if (typeof patch === 'string') return error(400, patch)
    const cols = Object.keys(patch)
    const { meta } = await env.DB.prepare(`UPDATE events SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`)
      .bind(...cols.map((c) => patch[c]), id).run()
    if (!meta.changes) return error(404, 'Event not found.')
    await pushRow(env, env.DB, id)
    const row = await env.DB.prepare('SELECT * FROM events WHERE id = ?').bind(id).first<EventRow>()
    return json({ event: row ? toEvent(row) : null })
  }

  if (request.method === 'DELETE' && id) {
    if (!(await authorized(request, env))) return error(401, 'Sign in as admin to make changes.')
    const gone = await env.DB.prepare('SELECT google_id FROM events WHERE id = ?').bind(id).first<{ google_id: string | null }>()
    const { meta } = await env.DB.prepare('DELETE FROM events WHERE id = ?').bind(id).run()
    if (!meta.changes) return error(404, 'Event not found.')
    await pushDelete(env, env.DB, gone?.google_id)
    return json({ ok: true })
  }

  return error(405, 'Method not allowed.')
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, env, url)
      } catch (err) {
        console.error(err)
        return error(500, 'Something went wrong on the server.')
      }
    }
    return env.ASSETS.fetch(request)
  },

  /** Cron trigger (wrangler.jsonc): pull changes made in Google Calendar. */
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
    if (!env.DB) return
    const db = env.DB
    ctx.waitUntil(ensureSchema(db).then(() => runSync(env, db)).then((r) => { if (!r.ok && r.error) console.warn('Google sync:', r.error) }))
  },
}

// ---------- Tournaments ----------
// A tournament holds its info (dates, format, prize...). Its matches are ordinary
// 'tournament' events with tournament_id set and title = the tournament's name,
// so they show everywhere else and sync to Google like any event.

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/
const TIME_RX = /^([01]\d|2[0-3]):[0-5]\d$/
const BO = ['Bo1', 'Bo2', 'Bo3', 'Bo5']

/** Validate tournament fields; partial=true for PATCH. */
function parseTournament(b: Record<string, unknown>, partial: boolean): Partial<TournamentRow> | string {
  const out: Partial<TournamentRow> = {}
  const has = (k: string) => !partial || k in b
  if (has('name')) {
    const name = str(b.name, 100)
    if (!name) return 'Tournament name is required (max 100 characters).'
    out.name = name
  }
  if (has('startDate')) {
    const d = str(b.startDate, 10)
    if (!d || !ISO_DAY.test(d)) return 'Start date must be YYYY-MM-DD.'
    out.start_date = d
  }
  if ('endDate' in b) {
    const d = b.endDate == null || b.endDate === '' ? null : str(b.endDate, 10)
    if (d !== null && !ISO_DAY.test(d)) return 'End date must be YYYY-MM-DD.'
    out.end_date = d
  }
  const text: [keyof TournamentRow, string, number][] = [
    ['format', 'format', 120], ['prize', 'prize', 60], ['location', 'location', 80],
    ['link', 'link', 300], ['notes', 'notes', 1000], ['placement', 'placement', 40],
  ]
  for (const [col, key, max] of text) {
    if (!(key in b)) continue
    const v = b[key] == null ? '' : str(b[key], max)
    if (v === null) return `${key[0].toUpperCase()}${key.slice(1)} is too long (max ${max}).`
    ;(out as Record<string, unknown>)[col] = v || null
  }
  if (out.link && !/^https?:\/\//i.test(out.link)) return 'Link must start with http:// or https://'
  if ('visibility' in b) {
    if (b.visibility !== 'public' && b.visibility !== 'team') return 'Visibility must be public or team.'
    out.visibility = b.visibility
  }
  if ('datesTba' in b) out.dates_tba = b.datesTba ? 1 : 0
  if ('tier' in b) {
    const tier = b.tier == null || b.tier === '' ? null : str(b.tier, 20)
    if (b.tier != null && b.tier !== '' && !tier) return 'Tier is too long.'
    out.tier = tier
  }
  if ('direbornStatus' in b) {
    if (!DIREBORN_STATUSES.includes(b.direbornStatus as (typeof DIREBORN_STATUSES)[number])) return 'Unknown Direborn status.'
    out.direborn_status = b.direbornStatus as string
  }
  if (out.start_date && out.end_date && out.end_date < out.start_date) return 'End date is before the start date.'
  return out
}

interface MatchInput { date: string; time: string; stage: string; opponent: string | null; format: string | null }

/** Validate the list of matches sent with a tournament. */
function parseMatches(v: unknown): MatchInput[] | string {
  if (v == null) return []
  if (!Array.isArray(v) || v.length > 60) return 'Matches must be a list (max 60).'
  const out: MatchInput[] = []
  for (const [i, m] of v.entries()) {
    if (!m || typeof m !== 'object') return `Match ${i + 1} is invalid.`
    const r = m as Record<string, unknown>
    const date = str(r.date, 10)
    if (!date || !ISO_DAY.test(date)) return `Match ${i + 1}: date must be YYYY-MM-DD.`
    const time = str(r.time, 5) || 'TBD'
    if (time !== 'TBD' && !TIME_RX.test(time)) return `Match ${i + 1}: time must be HH:MM or TBD.`
    const stage = r.stage == null ? '' : str(r.stage, 60)
    if (stage === null) return `Match ${i + 1}: stage is too long.`
    const opponent = r.opponent == null ? '' : str(r.opponent, 60)
    if (opponent === null) return `Match ${i + 1}: opponent is too long.`
    const format = r.format == null || r.format === '' ? null : String(r.format)
    if (format && !BO.includes(format)) return `Match ${i + 1}: format must be Bo1, Bo2, Bo3 or Bo5.`
    out.push({ date, time, stage, opponent: opponent || null, format })
  }
  return out
}

/** Same detail text the single-match form writes: "Group stage vs Talon · Bo2". */
const matchDetail = (m: MatchInput) => [[m.stage, m.opponent && `vs ${m.opponent}`].filter(Boolean).join(' '), m.format].filter(Boolean).join(' · ')

async function insertMatches(env: Env, db: D1Database, t: TournamentRow, matches: MatchInput[]): Promise<string[]> {
  const ids: string[] = []
  for (const m of matches) {
    const id = crypto.randomUUID()
    await db.prepare(
      'INSERT INTO events (id, date, time, type, title, detail, opponent, visibility, tournament_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(id, m.date, m.time, 'tournament', t.name, matchDetail(m), m.opponent, t.visibility, t.id).run()
    ids.push(id)
  }
  for (const id of ids) await pushRow(env, db, id) // to Google; failures retry on the next sync
  if (ids.length) await markPlaying(env, db, t.id)
  return ids
}

/** A tournament with Direborn matches is one Direborn plays in. */
async function markPlaying(env: Env, db: D1Database, tournamentId: string) {
  const { meta } = await db.prepare(
    "UPDATE tournaments SET direborn_status = 'playing' WHERE id = ? AND COALESCE(direborn_status, 'watching') != 'playing'",
  ).bind(tournamentId).run()
  if (meta.changes) await pushTournament(env, db, tournamentId)
}

async function handleTournaments(request: Request, env: Env, db: D1Database, id: string | undefined): Promise<Response> {
  await ensureSchema(db)
  const admin = await authorized(request, env)

  if (request.method === 'GET' && !id) {
    const { results } = await db.prepare(
      // Visitors only see tournaments Direborn has entered; the admin sees the whole circuit.
      `SELECT * FROM tournaments ${admin ? '' : `WHERE visibility = 'public' AND (direborn_status IN (${PUBLIC_STATUSES.map((s) => `'${s}'`).join(', ')})
        OR placement IS NOT NULL OR EXISTS (SELECT 1 FROM events e WHERE e.tournament_id = tournaments.id))`} ORDER BY start_date DESC LIMIT 300`,
    ).all<TournamentRow>()
    return json({ tournaments: results.map(toTournament) })
  }
  if (!admin) return error(401, 'Sign in as admin to change tournaments.')

  let body: Record<string, unknown> = {}
  if (request.method === 'POST' || request.method === 'PATCH') {
    try { body = (await request.json()) as Record<string, unknown> } catch { return error(400, 'Invalid JSON.') }
    if (!body || typeof body !== 'object') return error(400, 'Invalid body.')
  }

  if (request.method === 'POST' && !id) {
    const fields = parseTournament(body, false)
    if (typeof fields === 'string') return error(400, fields)
    const matches = parseMatches(body.matches)
    if (typeof matches === 'string') return error(400, matches)
    const t = {
      id: crypto.randomUUID(), end_date: null, format: null, prize: null, location: null, link: null, notes: null, placement: null,
      visibility: 'public', direborn_status: 'registered', ...fields,
    } as TournamentRow
    await db.prepare(
      'INSERT INTO tournaments (id, name, start_date, end_date, format, prize, location, link, notes, placement, visibility, dates_tba, direborn_status, tier) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(t.id, t.name, t.start_date, t.end_date, t.format, t.prize, t.location, t.link, t.notes, t.placement, t.visibility, t.dates_tba ?? 0, t.direborn_status, t.tier ?? null).run()
    await insertMatches(env, db, t, matches)
    await pushTournament(env, db, t.id)
    return json({ tournament: toTournament(t) }, 201)
  }

  if (!id) return error(405, 'Method not allowed.')
  const old = await db.prepare('SELECT * FROM tournaments WHERE id = ?').bind(id).first<TournamentRow>()
  if (!old) return error(404, 'Tournament not found.')

  if (request.method === 'PATCH') {
    const fields = parseTournament(body, true)
    if (typeof fields === 'string') return error(400, fields)
    const matches = parseMatches(body.matches)
    if (typeof matches === 'string') return error(400, matches)
    const t = { ...old, ...fields } as TournamentRow
    if (t.end_date && t.end_date < t.start_date) return error(400, 'End date is before the start date.')
    await db.prepare(
      'UPDATE tournaments SET name = ?, start_date = ?, end_date = ?, format = ?, prize = ?, location = ?, link = ?, notes = ?, placement = ?, visibility = ?, dates_tba = ?, direborn_status = ?, tier = ? WHERE id = ?',
    ).bind(t.name, t.start_date, t.end_date, t.format, t.prize, t.location, t.link, t.notes, t.placement, t.visibility, t.dates_tba ?? 0, t.direborn_status ?? 'watching', t.tier ?? null, id).run()
    await pushTournament(env, db, id)
    // Renaming or hiding the tournament carries over to its matches.
    if (t.name !== old.name || t.visibility !== old.visibility) {
      const { results } = await db.prepare('SELECT id FROM events WHERE tournament_id = ?').bind(id).all<{ id: string }>()
      await db.prepare('UPDATE events SET title = ?, visibility = ? WHERE tournament_id = ?').bind(t.name, t.visibility, id).run()
      for (const r of results) await pushRow(env, db, r.id)
    }
    await insertMatches(env, db, t, matches)
    return json({ tournament: toTournament(t) })
  }

  if (request.method === 'DELETE') {
    const withMatches = new URL(request.url).searchParams.get('matches') === '1'
    if (withMatches) {
      const { results } = await db.prepare('SELECT id, google_id FROM events WHERE tournament_id = ?').bind(id).all<{ id: string; google_id: string | null }>()
      await db.prepare('DELETE FROM events WHERE tournament_id = ?').bind(id).run()
      for (const r of results) await pushDelete(env, db, r.google_id)
    } else {
      await db.prepare('UPDATE events SET tournament_id = NULL WHERE tournament_id = ?').bind(id).run()
    }
    await db.prepare('DELETE FROM tournaments WHERE id = ?').bind(id).run()
    await pushDelete(env, db, old.google_id)
    return json({ ok: true })
  }
  return error(405, 'Method not allowed.')
}
