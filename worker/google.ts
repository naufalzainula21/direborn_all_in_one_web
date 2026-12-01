/**
 * Sync from the app to one Google calendar.
 *
 * ONE-WAY since 1 Dec 2026 (Naufal): the app is the source of truth and Google
 * is a copy. Everything added, changed or deleted in the app is written to
 * Google; nothing is read back (PULL_FROM_GOOGLE = false). The pull code below
 * is kept in case two-way is wanted again.
 *
 * The Worker signs in as a Google service account (GOOGLE_SERVICE_ACCOUNT, the
 * JSON key) that the calendar (GOOGLE_CALENDAR_ID) is shared with, with
 * "Make changes to events".
 *
 * - App → Google: every add / edit / delete is written to Google straight away.
 *   If Google can't be reached, the row is marked sync_pending and retried.
 * - Google → app: incremental pulls with Google's sync token, every 5 minutes
 *   (cron) and whenever someone opens the calendar page.
 * - App-only details (type, Bo format, public/team, status, scores) ride along in
 *   the Google event's private extendedProperties, so nothing is lost either way.
 * - Conflicts: an app change that hasn't reached Google yet wins; otherwise the
 *   newest change wins.
 * - Events created in Google Calendar come in as public "Team event"s; the
 *   admin can switch one to team-only in the app.
 */
import { type D1Database, type Env, type EventRow, minutesOf, OURS, type TournamentRow, TYPES, visibilityOf } from './shared'
import { addPictureDetails, resetToPicture } from './seed'

const SCOPE = 'https://www.googleapis.com/auth/calendar'
/** Off: Google is a copy of the app, changes made in Google aren't read back. */
const PULL_FROM_GOOGLE = false
const PULL_FROM_DAYS = 60
/** Marks events that were created in Google, not in the app. */
const FROM_GOOGLE = 'Added in Google Calendar'
const MAX_PULL_ITEMS = 2500

export const googleConfigured = (env: Env) => !!(env.GOOGLE_SERVICE_ACCOUNT?.trim() && env.GOOGLE_CALENDAR_ID?.trim())

interface ServiceAccount { client_email: string; private_key: string; token_uri?: string }

function serviceAccount(env: Env): ServiceAccount {
  let sa: ServiceAccount
  try { sa = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT ?? '') as ServiceAccount } catch {
    throw new Error('GOOGLE_SERVICE_ACCOUNT isn’t valid JSON. Paste the whole key file.')
  }
  if (!sa.client_email || !sa.private_key) throw new Error('GOOGLE_SERVICE_ACCOUNT is missing client_email or private_key.')
  return sa
}

export const serviceEmail = (env: Env) => { try { return serviceAccount(env).client_email } catch { return null } }

// ---------- Auth: signed JWT → access token ----------

const b64url = (data: Uint8Array | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

let cachedToken: { token: string; exp: number; who: string } | null = null

async function accessToken(env: Env): Promise<string> {
  const sa = serviceAccount(env)
  if (cachedToken && cachedToken.who === sa.client_email && cachedToken.exp > Date.now() + 60_000) return cachedToken.token
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0))
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const tokenUrl = env.GOOGLE_TOKEN_URL || sa.token_uri || 'https://oauth2.googleapis.com/token'
  const now = Math.floor(Date.now() / 1000)
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify({
    iss: sa.client_email, scope: SCOPE, aud: tokenUrl, iat: now, exp: now + 3600,
  }))}`
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)))
  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(sig)}` }),
  })
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string; error?: string }
  if (!res.ok || !body.access_token) throw new Error(`Google sign-in failed: ${body.error_description || body.error || res.status}`)
  cachedToken = { token: body.access_token, exp: Date.now() + (body.expires_in ?? 3600) * 1000, who: sa.client_email }
  return body.access_token
}

async function gfetch(env: Env, path: string, init: RequestInit = {}): Promise<Response> {
  const base = env.GOOGLE_API_BASE || 'https://www.googleapis.com/calendar/v3'
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${await accessToken(env)}`)
  if (init.body) headers.set('Content-Type', 'application/json')
  return fetch(`${base}/calendars/${encodeURIComponent(env.GOOGLE_CALENDAR_ID!.trim())}/events${path}`, { ...init, headers })
}

async function googleError(res: Response): Promise<Error> {
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } }
  const msg = body.error?.message || `HTTP ${res.status}`
  if (res.status === 404) return new Error(`Google can’t find the calendar, or it isn’t shared with the service account (${msg}).`)
  if (res.status === 403) return new Error(`Google refused: share the calendar with the service account with “Make changes to events” (${msg}).`)
  return new Error(`Google Calendar error: ${msg}`)
}

// ---------- Mapping between a row and a Google event ----------

const COLOR: Record<string, string> = { tournament: '11', scrim: '9', practice: '5', other: '8' }

interface GoogleEvent {
  id: string
  status?: string
  updated?: string
  summary?: string
  description?: string
  start?: { date?: string; dateTime?: string }
  end?: { date?: string; dateTime?: string }
  extendedProperties?: { private?: Record<string, string> }
}

const addDay = (iso: string, n = 1) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

/** Google event title: matches read "DreamLeague S31 | vs Talon" so the opponent shows in Google. */
const summaryOf = (r: EventRow) => (r.type === 'tournament' && r.opponent ? `${r.title} | vs ${r.opponent}` : r.title)

function toGoogle(r: EventRow) {
  const priv: Record<string, string> = {
    direbornId: r.id, type: r.type, detail: r.detail, visibility: visibilityOf(r),
    ...(r.status ? { status: r.status } : {}),
    ...(r.opponent ? { opponent: r.opponent } : {}),
    ...(r.score_us != null && r.score_them != null ? { scoreUs: String(r.score_us), scoreThem: String(r.score_them) } : {}),
    ...(r.match_ids ? { matchIds: r.match_ids } : {}),
  }
  let start, end
  if (r.time === 'TBD') {
    start = { date: r.date, dateTime: null }
    end = { date: addDay(r.date), dateTime: null }
  } else {
    const s = new Date(`${r.date}T${r.time}:00+07:00`)
    const e = new Date(s.getTime() + minutesOf(r) * 60_000)
    start = { dateTime: s.toISOString(), timeZone: 'Asia/Jakarta', date: null }
    end = { dateTime: e.toISOString(), timeZone: 'Asia/Jakarta', date: null }
  }
  return { summary: summaryOf(r), description: r.notes ?? '', start, end, colorId: COLOR[r.type] ?? '8', extendedProperties: { private: priv } }
}

/** Guess the app's event type from a title typed in Google Calendar. */
export function guessType(title: string): string {
  if (/^scrims?\b/i.test(title)) return 'scrim'
  if (/\b(practice|vod|review|draft prep|pubs?|drills?|training|bootcamp practice)\b/i.test(title)) return 'practice'
  if (/\bvs\.?\s|\b(epl|dreamleague|qualifiers?|finals?|playoffs?|group stage|league|cup|major|esl|pgl|blast|fissure|tournament|bo[1235])\b/i.test(title)) return 'tournament'
  return 'other'
}

/** Type, title and opponent for an event that was created in Google ("EPL vs YG", "Scrim vs XG"). */
function readGoogleTitle(summary: string): { type: string; title: string; opponent: string | null } {
  const type = guessType(summary)
  const vs = /^(.*?)\s*\bvs\.?\s+(.+)$/i.exec(summary)
  if (type === 'tournament' && vs) return { type, title: vs[1].trim() || 'Match', opponent: vs[2].trim() }
  if (type === 'scrim' && vs) return { type, title: summary, opponent: vs[2].trim() }
  return { type, title: summary, opponent: null }
}

/** Google's web editor saves descriptions as light HTML. */
function plainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n').trim()
}

/** WIB date and HH:mm for an instant. */
function wib(dateTime: string): { date: string; time: string } {
  const t = new Date(new Date(dateTime).getTime() + 7 * 3600_000).toISOString()
  return { date: t.slice(0, 10), time: t.slice(11, 16) }
}

type RowFields = Omit<EventRow, 'id' | 'google_id' | 'google_updated' | 'sync_pending'>

/** Build row fields from a Google event, keeping app-only details from the existing row. */
function fromGoogle(g: GoogleEvent, old: EventRow | null): RowFields | null {
  if (!g.start) return null
  const p = g.extendedProperties?.private ?? {}
  const appMade = (TYPES as readonly string[]).includes(p.type)
  const googleMade = !appMade && (!old || old.detail === FROM_GOOGLE)
  const summaryText = (g.summary ?? '').trim() || '(No title)'
  const guessed = googleMade ? readGoogleTitle(summaryText) : null
  const type = appMade ? p.type : guessed ? guessed.type : old?.type ?? 'other'
  let date: string, time: string, minutes: number | null = null
  if (g.start.dateTime) {
    ;({ date, time } = wib(g.start.dateTime))
    if (g.end?.dateTime) minutes = Math.round((new Date(g.end.dateTime).getTime() - new Date(g.start.dateTime).getTime()) / 60_000)
  } else if (g.start.date) {
    date = g.start.date; time = 'TBD'
  } else return null

  const summary = summaryText
  let title = summary
  let opponent: string | null = p.opponent ?? old?.opponent ?? null
  if (guessed) {
    title = guessed.title; opponent = guessed.opponent
  } else if (type === 'tournament') {
    const m = /^(.*?)\s*\|\s*vs\s+(.+)$/.exec(summary)
    if (m) { title = m[1]; opponent = m[2] } else opponent = null
  } else if (type === 'scrim') {
    const m = /^Scrim vs\s+(.+)$/i.exec(summary)
    if (m) opponent = m[1]
  }
  const detail = p.detail ?? old?.detail ?? (old ? '' : FROM_GOOGLE)
  const base = { type, detail, duration_min: null as number | null }
  const auto = minutesOf(base)
  const duration_min = minutes && minutes !== auto && minutes >= 15 && minutes <= 1440 ? minutes : null
  const num = (v: string | undefined, fallback: number | null | undefined) => (v != null && /^\d$/.test(v) ? Number(v) : fallback ?? null)
  return {
    date, time, type, detail, duration_min,
    title: title.slice(0, 100),
    opponent: opponent ? opponent.slice(0, 60) : null,
    status: p.status ?? old?.status ?? null,
    notes: g.description ? plainText(g.description).slice(0, 500) || null : null,
    // Google-made events are public until the admin hides one (which writes visibility to Google).
    visibility: p.visibility === 'public' || p.visibility === 'team' ? p.visibility : 'public',
    score_us: num(p.scoreUs, old?.score_us),
    score_them: num(p.scoreThem, old?.score_them),
    match_ids: p.matchIds ?? old?.match_ids ?? null,
  }
}

// ---------- Sync state ----------

export const SYNC_SCHEMA = [
  'CREATE TABLE IF NOT EXISTS sync_state (key TEXT PRIMARY KEY, value TEXT)',
  'CREATE TABLE IF NOT EXISTS google_deletes (google_id TEXT PRIMARY KEY)',
]
export const SYNC_MIGRATIONS = [
  'ALTER TABLE events ADD COLUMN google_id TEXT',
  'ALTER TABLE events ADD COLUMN google_updated TEXT',
  'ALTER TABLE events ADD COLUMN sync_pending INTEGER',
  'ALTER TABLE tournaments ADD COLUMN dates_tba INTEGER',
  'ALTER TABLE tournaments ADD COLUMN google_id TEXT',
  'ALTER TABLE tournaments ADD COLUMN google_updated TEXT',
  'ALTER TABLE tournaments ADD COLUMN sync_pending INTEGER',
  'ALTER TABLE tournaments ADD COLUMN direborn_status TEXT',
  'ALTER TABLE tournaments ADD COLUMN tier TEXT',
]

/** Load the 2026–2028 tournament list once (see seed.ts). */
export async function runSeed(db: D1Database) {
  // Once (1 Dec 2026): give every tournament a Direborn status, and resend them to Google with the new titles.
  if (!(await getState(db, 'migrated_direborn_status'))) {
    await db.prepare(`UPDATE tournaments SET direborn_status = CASE
      WHEN EXISTS (SELECT 1 FROM events e WHERE e.tournament_id = tournaments.id) OR placement IS NOT NULL THEN 'playing'
      ELSE 'watching' END WHERE direborn_status IS NULL`).run()
    await db.prepare('UPDATE tournaments SET sync_pending = 1').run()
    await setState(db, 'migrated_direborn_status', '1')
  }
  // Once (1 Dec 2026, Naufal: "start from the beginning"): the admin now simply picks the tournaments
  // Direborn attends. Undo the bulk "not attending" marking and fold "planning" into attending.
  if (!(await getState(db, 'reset_attending_2026_12_01'))) {
    await db.prepare("UPDATE tournaments SET direborn_status = 'watching', sync_pending = 1 WHERE direborn_status = 'not_attending'").run()
    await db.prepare("UPDATE tournaments SET direborn_status = 'registered', sync_pending = 1 WHERE direborn_status = 'planning'").run()
    await setState(db, 'reset_attending_2026_12_01', '1')
  }
  // Once (1 Dec 2026): titles no longer have emoji; resend every tournament to Google.
  if (!(await getState(db, 'no_emoji_titles_2026_12_01'))) {
    await db.prepare('UPDATE tournaments SET sync_pending = 1').run()
    await setState(db, 'no_emoji_titles_2026_12_01', '1')
  }
  // Once (1 Dec 2026, switch to one-way): remove events that were copied in FROM Google.
  // They stay in Google Calendar; only the app's copies go. Nothing is deleted in Google.
  if (!(await getState(db, 'one_way_cleanup_2026_12_01'))) {
    await db.prepare('DELETE FROM events WHERE detail = ? AND tournament_id IS NULL').bind(FROM_GOOGLE).run()
    await setState(db, 'one_way_cleanup_2026_12_01', '1')
  }
  // Once (1 Dec 2026): empty the schedule and start over from the picture (see seed.ts).
  await resetToPicture(db, (k) => getState(db, k), (k, v) => setState(db, k, v))
  await addPictureDetails(db, (k) => getState(db, k), (k, v) => setState(db, k, v))
}

async function getState(db: D1Database, key: string): Promise<string | null> {
  const r = await db.prepare('SELECT value FROM sync_state WHERE key = ?').bind(key).first<{ value: string }>()
  return r?.value ?? null
}
async function setState(db: D1Database, key: string, value: string | null) {
  if (value === null) await db.prepare('DELETE FROM sync_state WHERE key = ?').bind(key).run()
  else await db.prepare('INSERT INTO sync_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, value).run()
}
/** The sync token belongs to one calendar; switching calendars starts over. */
const tokenKey = (env: Env) => `google_sync_token:${env.GOOGLE_CALENDAR_ID?.trim()}`

// ---------- App → Google ----------

/** Save one row to Google. Never throws: on failure the row stays pending for the next sync. */
export async function pushRow(env: Env, db: D1Database, id: string): Promise<string | null> {
  if (!googleConfigured(env)) return null
  const row = await db.prepare('SELECT * FROM events WHERE id = ?').bind(id).first<EventRow>()
  if (!row) return null
  try {
    const body = JSON.stringify(toGoogle(row))
    let res: Response | null = null
    if (row.google_id) {
      res = await gfetch(env, `/${encodeURIComponent(row.google_id)}`, { method: 'PATCH', body })
      if (res.status === 404 || res.status === 410) res = null // deleted in Google meanwhile: recreate
    }
    res ??= await gfetch(env, '', { method: 'POST', body })
    if (!res.ok) throw await googleError(res)
    const g = (await res.json()) as GoogleEvent
    await db.prepare('UPDATE events SET google_id = ?, google_updated = ?, sync_pending = 0 WHERE id = ?').bind(g.id, g.updated ?? null, id).run()
    return null
  } catch (err) {
    await db.prepare('UPDATE events SET sync_pending = 1 WHERE id = ?').bind(id).run()
    const msg = err instanceof Error ? err.message : String(err)
    await setState(db, 'google_last_error', msg)
    return msg
  }
}

// ---------- Tournaments ↔ Google: one all-day event spanning the tournament ----------

const TBA_SUFFIX = ' (dates TBA)'
/** Older titles carried this; it's stripped when reading Google back. */
const SKIP_SUFFIX = ' (not attending)'
const OURS_PREFIX = 'Direborn · '
const OTHER_PREFIX = ''

/** Google title: tournaments Direborn attends stand out, the rest of the circuit is muted. */
function tournamentSummary(t: TournamentRow): string {
  const ours = OURS.includes(t.direborn_status ?? 'watching')
  return `${ours ? OURS_PREFIX : OTHER_PREFIX}${t.name}${t.dates_tba ? TBA_SUFFIX : ''}`
}

/** Name back from a Google title, without our prefixes and suffixes. */
const nameFromSummary = (s: string) =>
  // Older titles started with an emoji; strip those too.
  s.replace(/^(🏆|👀)\s*/u, '').replace(/^Direborn\s*·\s*/, '').replace(SKIP_SUFFIX, '').replace(TBA_SUFFIX, '').trim()

function tournamentToGoogle(t: TournamentRow) {
  const tba = !!t.dates_tba
  const lastDay = tba ? t.start_date : t.end_date ?? t.start_date
  const ours = OURS.includes(t.direborn_status ?? 'watching')
  return {
    summary: tournamentSummary(t),
    description: [t.tier, t.format, t.prize && `Prize pool: ${t.prize}`, t.location, t.link, t.notes].filter(Boolean).join('\n'),
    start: { date: t.start_date, dateTime: null },
    end: { date: addDay(lastDay), dateTime: null },
    colorId: ours ? '11' : '8', // tomato for Direborn's, graphite for the rest
    transparency: 'transparent', // shows as "free", so it doesn't block the day
    extendedProperties: { private: { kind: 'tournament', direbornTournamentId: t.id, direbornStatus: t.direborn_status ?? 'watching' } },
  }
}

/** Save one tournament to Google. Never throws; failures stay pending. */
export async function pushTournament(env: Env, db: D1Database, id: string): Promise<string | null> {
  if (!googleConfigured(env)) return null
  const t = await db.prepare('SELECT * FROM tournaments WHERE id = ?').bind(id).first<TournamentRow>()
  if (!t) return null
  try {
    const body = JSON.stringify(tournamentToGoogle(t))
    let res: Response | null = null
    if (t.google_id) {
      res = await gfetch(env, `/${encodeURIComponent(t.google_id)}`, { method: 'PATCH', body })
      if (res.status === 404 || res.status === 410) res = null
    }
    res ??= await gfetch(env, '', { method: 'POST', body })
    if (!res.ok) throw await googleError(res)
    const g = (await res.json()) as GoogleEvent
    await db.prepare('UPDATE tournaments SET google_id = ?, google_updated = ?, sync_pending = 0 WHERE id = ?').bind(g.id, g.updated ?? null, id).run()
    return null
  } catch (err) {
    await db.prepare('UPDATE tournaments SET sync_pending = 1 WHERE id = ?').bind(id).run()
    const msg = err instanceof Error ? err.message : String(err)
    await setState(db, 'google_last_error', msg)
    return msg
  }
}

/** A tournament edited or deleted in Google. */
async function applyGoogleTournament(db: D1Database, g: GoogleEvent, id: string): Promise<boolean> {
  const old = await db.prepare('SELECT * FROM tournaments WHERE id = ? OR google_id = ?').bind(id, g.id).first<TournamentRow>()
  if (!old || old.sync_pending) return false
  if (g.status === 'cancelled') {
    await db.prepare('UPDATE events SET tournament_id = NULL WHERE tournament_id = ?').bind(old.id).run()
    await db.prepare('DELETE FROM tournaments WHERE id = ?').bind(old.id).run()
    return true
  }
  if (old.google_updated && g.updated && g.updated <= old.google_updated) return false
  if (!g.start?.date) return false
  const tba = (g.summary ?? '').replace(SKIP_SUFFIX, '').endsWith(TBA_SUFFIX)
  const name = nameFromSummary(g.summary ?? '').slice(0, 100) || old.name
  const start = g.start.date
  const end = g.end?.date ? addDay(g.end.date, -1) : start
  // A TBA tournament is pushed as one day; keep its month range unless it was given real dates.
  const keepRange = tba && !!old.dates_tba && start === old.start_date && end === start
  await db.prepare('UPDATE tournaments SET name = ?, start_date = ?, end_date = ?, dates_tba = ?, google_id = ?, google_updated = ? WHERE id = ?')
    .bind(name, start, keepRange ? old.end_date : end, tba ? 1 : 0, g.id, g.updated ?? null, old.id).run()
  if (name !== old.name) await db.prepare('UPDATE events SET title = ?, sync_pending = 1 WHERE tournament_id = ?').bind(name, old.id).run()
  return true
}

/** Remove an event from Google. On failure it's queued and retried. */
export async function pushDelete(env: Env, db: D1Database, googleId: string | null | undefined): Promise<void> {
  if (!googleId || !googleConfigured(env)) return
  try {
    const res = await gfetch(env, `/${encodeURIComponent(googleId)}`, { method: 'DELETE' })
    if (!res.ok && res.status !== 404 && res.status !== 410) throw await googleError(res)
    await db.prepare('DELETE FROM google_deletes WHERE google_id = ?').bind(googleId).run()
  } catch (err) {
    await db.prepare('INSERT OR IGNORE INTO google_deletes (google_id) VALUES (?)').bind(googleId).run()
    await setState(db, 'google_last_error', err instanceof Error ? err.message : String(err))
  }
}

// ---------- Google → app ----------

async function applyGoogle(db: D1Database, g: GoogleEvent): Promise<boolean> {
  const priv = g.extendedProperties?.private
  if (priv?.kind === 'tournament' && priv.direbornTournamentId) return applyGoogleTournament(db, g, priv.direbornTournamentId)
  if (!priv) {
    // Cancelled copies carry no properties: it may be one of our tournaments.
    const t = await db.prepare('SELECT id FROM tournaments WHERE google_id = ?').bind(g.id).first<{ id: string }>()
    if (t) return applyGoogleTournament(db, g, t.id)
  }
  const appId = g.extendedProperties?.private?.direbornId
  let old = await db.prepare('SELECT * FROM events WHERE google_id = ?').bind(g.id).first<EventRow>()
  if (!old && appId) {
    old = await db.prepare('SELECT * FROM events WHERE id = ? AND (google_id IS NULL OR google_id = ?)').bind(appId, g.id).first<EventRow>()
  }

  if (g.status === 'cancelled') {
    if (!old || old.sync_pending) return false
    await db.prepare('DELETE FROM events WHERE id = ?').bind(old.id).run()
    return true
  }
  if (old?.sync_pending) return false // the app's newer change goes to Google next
  if (old?.google_updated && g.updated && g.updated <= old.google_updated) return false // our own write coming back

  const f = fromGoogle(g, old)
  if (!f) return false
  if (old) {
    await db.prepare(`UPDATE events SET date = ?, time = ?, type = ?, title = ?, detail = ?, opponent = ?, status = ?, notes = ?,
      visibility = ?, duration_min = ?, score_us = ?, score_them = ?, match_ids = ?, google_id = ?, google_updated = ? WHERE id = ?`)
      .bind(f.date, f.time, f.type, f.title, f.detail, f.opponent, f.status, f.notes, f.visibility, f.duration_min,
        f.score_us, f.score_them, f.match_ids, g.id, g.updated ?? null, old.id).run()
  } else {
    await db.prepare(`INSERT INTO events (id, date, time, type, title, detail, opponent, status, notes, visibility, duration_min,
      score_us, score_them, match_ids, google_id, google_updated, sync_pending) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`)
      .bind(crypto.randomUUID(), f.date, f.time, f.type, f.title, f.detail, f.opponent, f.status, f.notes, f.visibility, f.duration_min,
        f.score_us, f.score_them, f.match_ids, g.id, g.updated ?? null).run()
  }
  return true
}

async function pull(env: Env, db: D1Database): Promise<number> {
  let syncToken = await getState(db, tokenKey(env))
  let changed = 0, seen = 0, pageToken: string | undefined, restarted = false
  for (;;) {
    const q = new URLSearchParams({ singleEvents: 'true', showDeleted: 'true', maxResults: '250' })
    if (pageToken) q.set('pageToken', pageToken)
    if (syncToken) q.set('syncToken', syncToken)
    else q.set('timeMin', new Date(Date.now() - PULL_FROM_DAYS * 86_400_000).toISOString())
    const res = await gfetch(env, `?${q}`)
    if (res.status === 410 && !restarted) { // token expired: full sync again
      restarted = true; syncToken = null; pageToken = undefined
      await setState(db, tokenKey(env), null)
      continue
    }
    if (!res.ok) throw await googleError(res)
    const page = (await res.json()) as { items?: GoogleEvent[]; nextPageToken?: string; nextSyncToken?: string }
    for (const g of page.items ?? []) {
      if (await applyGoogle(db, g)) changed++
      seen++
    }
    if (page.nextPageToken && seen < MAX_PULL_ITEMS) { pageToken = page.nextPageToken; continue }
    if (page.nextSyncToken) await setState(db, tokenKey(env), page.nextSyncToken)
    return changed
  }
}

// ---------- Whole sync ----------

export interface SyncResult { ok: boolean; pushed: number; pulled: number; error?: string }

/** Retry queued deletes, push pending app changes, then pull Google's changes. */
export async function runSync(env: Env, db: D1Database): Promise<SyncResult> {
  if (!googleConfigured(env)) return { ok: false, pushed: 0, pulled: 0, error: 'Google Calendar isn’t connected yet.' }
  let pushed = 0
  try {
    // Once: events pulled from Google before 28 Nov 2026 came in team-only; make them public.
    if (!(await getState(db, 'migrated_google_public'))) {
      await db.prepare('UPDATE events SET visibility = ? WHERE google_id IS NOT NULL AND detail = ? AND sync_pending = 0').bind('public', FROM_GOOGLE).run()
      await setState(db, 'migrated_google_public', '1')
    }
    // Once: give events made in Google a type from their title (they all came in as "Team event").
    if (!(await getState(db, 'migrated_google_types'))) {
      const { results } = await db.prepare('SELECT id, title, opponent FROM events WHERE detail = ? AND sync_pending = 0').bind(FROM_GOOGLE).all<{ id: string; title: string; opponent: string | null }>()
      for (const r of results) {
        const t = readGoogleTitle(r.title)
        await db.prepare('UPDATE events SET type = ?, title = ?, opponent = ? WHERE id = ?').bind(t.type, t.title.slice(0, 100), t.opponent?.slice(0, 60) ?? null, r.id).run()
      }
      await setState(db, 'migrated_google_types', '1')
    }
    const { results: dels } = await db.prepare('SELECT google_id FROM google_deletes LIMIT 300').all<{ google_id: string }>()
    for (const d of dels) await pushDelete(env, db, d.google_id)
    await runSeed(db)
    const { results: tours } = await db.prepare('SELECT id FROM tournaments WHERE google_id IS NULL OR sync_pending = 1 ORDER BY start_date LIMIT 60').all<{ id: string }>()
    for (const t of tours) {
      const err = await pushTournament(env, db, t.id)
      if (err) throw new Error(err)
      pushed++
    }
    const { results: pending } = await db.prepare('SELECT id FROM events WHERE google_id IS NULL OR sync_pending = 1 ORDER BY date LIMIT 100').all<{ id: string }>()
    for (const r of pending) {
      const err = await pushRow(env, db, r.id)
      if (err) throw new Error(err)
      pushed++
    }
    const pulled = PULL_FROM_GOOGLE ? await pull(env, db) : 0
    await setState(db, 'google_last_sync', new Date().toISOString())
    await setState(db, 'google_last_error', null)
    return { ok: true, pushed, pulled }
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err)
    await setState(db, 'google_last_error', error)
    return { ok: false, pushed, pulled: 0, error }
  }
}

export async function googleStatus(env: Env, db: D1Database) {
  const pending = await db.prepare('SELECT COUNT(*) AS n FROM events WHERE google_id IS NULL OR sync_pending = 1').first<{ n: number }>()
  const linked = await db.prepare('SELECT COUNT(*) AS n FROM events WHERE google_id IS NOT NULL').first<{ n: number }>()
  return {
    configured: googleConfigured(env),
    calendarId: env.GOOGLE_CALENDAR_ID?.trim() || null,
    serviceEmail: serviceEmail(env),
    lastSync: await getState(db, 'google_last_sync'),
    lastError: await getState(db, 'google_last_error'),
    pending: googleConfigured(env) ? pending?.n ?? 0 : 0,
    linked: linked?.n ?? 0,
  }
}
