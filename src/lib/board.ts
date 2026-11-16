// One shared view of results and upcoming matches, used by every page.
import type { OfficialSeries } from '../data/official'
import { pastTournaments } from '../data/tournaments'
import type { CalendarEvent } from '../data/types'
import { hasResult } from './results'
import { startISO } from './schedule'

export interface ResultRow {
  key: string
  date: string
  tournament: string
  /** Groups rows on the Results page */
  group: string
  opp: string
  w: number
  l: number
  /** null = played but the score isn't recorded */
  won: boolean | null
  stage?: string
  /** Schedule event to open for details */
  event: CalendarEvent
}

const GONE_AFTER_MS = 3 * 3600_000

/** Not finished yet: starts in the future, or started under 3 hours ago. */
export const isUpcoming = (e: CalendarEvent, now: Date) => new Date(startISO(e)).getTime() > now.getTime() - GONE_AFTER_MS

/** Matches and team events still to come, soonest first. */
export function upcomingEvents(events: CalendarEvent[], series: OfficialSeries[], now: Date): CalendarEvent[] {
  const played = new Set(series.filter((s) => s.won !== null).map((s) => s.key))
  return events.filter((e) => isUpcoming(e, now) && !hasResult(e) && !(e.seriesKey && played.has(e.seriesKey)))
}

/** Every finished match, newest first: official series plus admin-entered results. */
export function resultRows(events: CalendarEvent[], series: OfficialSeries[], now: Date): ResultRow[] {
  const byKey = new Map(events.filter((e) => e.seriesKey).map((e) => [e.seriesKey!, e]))
  const rows: ResultRow[] = []
  for (const s of series) {
    const event = byKey.get(s.key)
    if (!event) continue
    if (s.won === null && isUpcoming(event, now)) continue
    rows.push({ key: s.key, date: s.date, tournament: s.tournament, group: s.tourKey, opp: s.opp, w: s.w, l: s.l, won: s.won, stage: s.stage, event })
  }
  for (const e of events) {
    if (e.type !== 'tournament' || e.seriesKey || !hasResult(e)) continue
    rows.push({
      key: e.id, date: e.date, tournament: e.title, group: `db:${e.title}`, opp: e.opponent ?? 'Opponent TBD',
      w: e.scoreUs!, l: e.scoreThem!, won: e.scoreUs === e.scoreThem ? null : e.scoreUs! > e.scoreThem!, stage: e.detail, event: e,
    })
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date) || b.key.localeCompare(a.key))
}

export interface ResultGroup {
  key: string
  name: string
  dates: string
  info: string
  place?: string
  tone?: string
  rows: ResultRow[]
}

/** Results grouped by tournament, newest tournament first. Tournaments without match data keep their placement. */
export function resultGroups(rows: ResultRow[]): ResultGroup[] {
  const groups: ResultGroup[] = []
  const dbKeys = [...new Set(rows.filter((r) => r.group.startsWith('db:')).map((r) => r.group))]
  for (const k of dbKeys) {
    const list = rows.filter((r) => r.group === k)
    groups.push({ key: k, name: list[0].tournament, dates: '', info: '', rows: list })
  }
  for (const t of pastTournaments) {
    groups.push({ key: t.key, name: t.name, dates: t.dates, info: t.info, place: t.place, tone: t.tone, rows: rows.filter((r) => r.group === t.key) })
  }
  return groups
}

export const scoreText = (r: { w: number; l: number; won: boolean | null }) => (r.won === null && r.w === 0 && r.l === 0 ? '–' : `${r.w}–${r.l}`)
export const outcomeTone = (won: boolean | null) => (won === null ? 'neutral' : won ? 'win' : 'loss')
export const outcomeLabel = (r: { w: number; l: number; won: boolean | null }) =>
  r.won === null ? (r.w === 0 && r.l === 0 ? 'No score' : 'Draw') : r.won ? 'Win' : 'Loss'

export const dayMonth = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
