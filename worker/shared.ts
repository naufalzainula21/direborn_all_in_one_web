// Types and helpers shared by the API (index.ts) and the Google sync (google.ts).
// Minimal Cloudflare types so the Worker needs no extra packages.
export interface D1Result<T> { results: T[] }
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  all<T = unknown>(): Promise<D1Result<T>>
  first<T = unknown>(): Promise<T | null>
  run(): Promise<{ meta: { changes: number } }>
}
export interface D1Database {
  prepare(query: string): D1PreparedStatement
}
export interface Fetcher { fetch(request: Request): Promise<Response> }

export interface Env {
  DB?: D1Database
  ASSETS: Fetcher
  TEAM_KEY?: string
  ADMIN_ID?: string
  ADMIN_PASSWORD?: string
  /** The service account's JSON key file, pasted whole (secret). */
  GOOGLE_SERVICE_ACCOUNT?: string
  /** The Google calendar to keep in sync, e.g. abc@group.calendar.google.com */
  GOOGLE_CALENDAR_ID?: string
  /** For local testing against a fake Google API. */
  GOOGLE_API_BASE?: string
  GOOGLE_TOKEN_URL?: string
}

export interface EventRow {
  id: string
  date: string
  time: string
  type: string
  title: string
  detail: string
  opponent: string | null
  status: string | null
  notes: string | null
  score_us?: number | null
  score_them?: number | null
  match_ids?: string | null
  visibility?: string | null
  duration_min?: number | null
  /** Id of the matching event in Google Calendar */
  google_id?: string | null
  /** Google's "updated" time when we last wrote or read it; older copies are ignored */
  google_updated?: string | null
  /** 1 = changed in the app but not yet saved to Google */
  sync_pending?: number | null  /** Tournament this match belongs to (set when added from the tournament form) */
  tournament_id?: string | null
}

export interface TournamentRow {
  id: string
  name: string
  start_date: string
  end_date: string | null
  format: string | null
  prize: string | null
  location: string | null
  link: string | null
  notes: string | null
  placement: string | null
  visibility: string
  /** 1 = exact dates not announced; the range covers the expected months */
  dates_tba?: number | null
  /** "Tier 1", "Tier 2", "Tier 3", "Tier 4" or "Qualifier" */
  tier?: string | null
  /** watching | planning | registered | playing | not_attending */
  direborn_status?: string | null
  google_id?: string | null
  google_updated?: string | null
  sync_pending?: number | null
}

export const TYPES = ['tournament', 'scrim', 'practice', 'other'] as const

/** Is Direborn in this tournament? */
export const DIREBORN_STATUSES = ['watching', 'planning', 'registered', 'playing', 'not_attending'] as const
/** Statuses where the tournament is Direborn's (bold on the calendar, red in Google). */
export const OURS = ['planning', 'registered', 'playing']
/** Statuses visitors can see: things Direborn has actually entered. */
export const PUBLIC_STATUSES = ['registered', 'playing']

/** Rows saved before visibility existed: matches and team events were public, scrims and practice weren't. */
export const visibilityOf = (r: Pick<EventRow, 'type' | 'visibility'>) =>
  r.visibility === 'public' || r.visibility === 'team' ? r.visibility : r.type === 'tournament' || r.type === 'other' ? 'public' : 'team'

/** Minutes an event lasts: its own duration, else from the Bo format, else 2 hours. */
export function minutesOf(r: Pick<EventRow, 'duration_min' | 'detail' | 'type'>): number {
  if (r.duration_min) return r.duration_min
  const bo = /\bBo(\d)\b/.exec(r.detail)
  if (bo && (r.type === 'tournament' || r.type === 'scrim')) return Math.max(1, Number(bo[1])) * 60
  return 120
}
