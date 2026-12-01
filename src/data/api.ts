import type { CalendarEvent, Tournament } from './types'

/** Fields the app sends when creating an event. */
export type NewEvent = Omit<CalendarEvent, 'id'>

const TOKEN_STORAGE = 'direborn.adminToken'

/** Admin token from the last sign-in on this device, if it hasn't expired. */
export function adminToken(): string | null {
  try {
    const t = localStorage.getItem(TOKEN_STORAGE)
    if (!t) return null
    if (Number(t.split('.')[0]) < Date.now()) { localStorage.removeItem(TOKEN_STORAGE); return null }
    return t
  } catch { return null }
}

export function clearAdminToken() {
  try { localStorage.removeItem(TOKEN_STORAGE) } catch { /* storage unavailable */ }
}

export async function login(id: string, password: string): Promise<void> {
  const { token } = await request<{ token: string }>('/api/login', { method: 'POST', body: JSON.stringify({ id, password }) })
  try { localStorage.setItem(TOKEN_STORAGE, token) } catch { /* storage unavailable */ }
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body) headers.set('Content-Type', 'application/json')
  const token = adminToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const res = await fetch(path, { ...init, headers })
  const isJson = res.headers.get('Content-Type')?.includes('application/json')
  const body = isJson ? await res.json() : null
  if (!res.ok || !isJson) {
    throw new ApiError(res.status, (body && body.error) || `Request failed (${res.status})`)
  }
  return body as T
}

export function fetchEvents(): Promise<{ events: CalendarEvent[] }> {
  return request('/api/events')
}

export function createEvent(event: NewEvent): Promise<{ event: CalendarEvent }> {
  return request('/api/events', { method: 'POST', body: JSON.stringify(event) })
}

export interface EventPatch {
  status?: 'confirmed' | 'pending' | 'played' | null
  scoreUs?: number | null
  scoreThem?: number | null
  matchIds?: string[] | null
  notes?: string | null
  date?: string
  time?: string
  type?: CalendarEvent['type']
  title?: string
  detail?: string
  opponent?: string | null
  visibility?: 'public' | 'team'
  durationMin?: number | null
}

export function updateEvent(id: string, patch: EventPatch): Promise<{ event: CalendarEvent }> {
  return request(`/api/events/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) })
}

/** Secret Google Calendar subscribe link (admin only). */
export function fetchFeedUrl(): Promise<{ url: string }> {
  return request('/api/feed')
}

export interface GoogleStatus {
  configured: boolean
  calendarId: string | null
  serviceEmail: string | null
  lastSync: string | null
  lastError: string | null
  pending: number
  /** Events linked to a Google event */
  linked: number
}

export function fetchGoogleStatus(): Promise<GoogleStatus> {
  return request('/api/google')
}

/** Sync with Google Calendar now (both directions). */
export function syncGoogle(): Promise<{ ok: boolean; pushed: number; pulled: number; error?: string; status: GoogleStatus }> {
  return request('/api/google/sync', { method: 'POST' })
}

export function deleteEvent(id: string): Promise<{ ok: true }> {
  return request(`/api/events/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

// ---------- Tournaments ----------

export interface MatchInput { date: string; time: string; stage: string; opponent: string; format: string }
export type TournamentInput = Omit<Tournament, 'id'> & { matches?: MatchInput[] }
/** For edits: null clears the last day. */
export type TournamentPatch = Partial<Omit<TournamentInput, 'endDate'>> & { endDate?: string | null }

export function fetchTournaments(): Promise<{ tournaments: Tournament[] }> {
  return request('/api/tournaments')
}

export function createTournament(t: TournamentInput): Promise<{ tournament: Tournament }> {
  return request('/api/tournaments', { method: 'POST', body: JSON.stringify(t) })
}

/** Change the tournament's info; `matches` are new matches to add to it. */
export function updateTournament(id: string, t: TournamentPatch): Promise<{ tournament: Tournament }> {
  return request(`/api/tournaments/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(t) })
}

export function deleteTournament(id: string, withMatches: boolean): Promise<{ ok: boolean }> {
  return request(`/api/tournaments/${encodeURIComponent(id)}${withMatches ? '?matches=1' : ''}`, { method: 'DELETE' })
}
