import type { OfficialSeries } from '../data/official'
import type { CalendarEvent, DirebornStatus, Tournament } from '../data/types'
import { addDays, todayISO } from './format'
import { startISO } from './schedule'

/** One Direborn match inside a tournament, from the database or the official data. */
export interface TourMatch {
  key: string
  date: string
  time: string
  opp: string
  stage: string
  format?: string
  /** Games won / lost; null when not played yet */
  w: number | null
  l: number | null
  won: boolean | null
  event: CalendarEvent
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** "Group stage vs Talon · Bo2" → "Group stage" */
export function stageOf(e: CalendarEvent): string {
  const first = e.detail.split(' · ')[0] ?? ''
  if (/^Bo\d$/.test(first) || /^(Won|Lost) /.test(first)) return ''
  return first.replace(/\s*\bvs\b.*$/i, '').trim()
}

/** Matches that belong to the tournament: added under it, or with the same name. */
export function matchesFor(t: Tournament, events: CalendarEvent[], series: OfficialSeries[]): TourMatch[] {
  const name = norm(t.name)
  const bySeries = new Map(series.map((s) => [s.key, s]))
  const out: TourMatch[] = []
  for (const e of events) {
    if (e.type !== 'tournament') continue
    if (e.tournamentId !== t.id && !(e.tournamentId == null && norm(e.title) === name)) continue
    const s = e.seriesKey ? bySeries.get(e.seriesKey) : undefined
    if (s) {
      const played = s.won !== null || s.w + s.l > 0
      out.push({ key: e.id, date: s.date, time: s.time, opp: s.opp, stage: s.stage ?? '', format: s.format, w: played ? s.w : null, l: played ? s.l : null, won: s.won, event: e })
    } else {
      const has = e.scoreUs != null && e.scoreThem != null
      out.push({
        key: e.id, date: e.date, time: e.time, opp: e.opponent ?? 'TBD', stage: stageOf(e), format: /\bBo\d\b/.exec(e.detail)?.[0],
        w: has ? e.scoreUs! : null, l: has ? e.scoreThem! : null, won: has ? (e.scoreUs === e.scoreThem ? null : e.scoreUs! > e.scoreThem!) : null, event: e,
      })
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
}

/** Matches grouped by stage, stages in the order they're first played. */
export function byStage(matches: TourMatch[]): { stage: string; matches: TourMatch[] }[] {
  const groups = new Map<string, TourMatch[]>()
  for (const m of matches) {
    const k = m.stage || 'Matches'
    groups.set(k, [...(groups.get(k) ?? []), m])
  }
  return [...groups].map(([stage, list]) => ({ stage, matches: list }))
}

export type TourStatus = 'upcoming' | 'live' | 'finished'

export function statusOf(t: Tournament, now: Date): TourStatus {
  const today = todayISO(now)
  if (today < t.startDate) return 'upcoming'
  if (today <= (t.endDate ?? t.startDate)) return 'live'
  return 'finished'
}

export const STATUS_LABEL: Record<TourStatus, string> = { upcoming: 'Upcoming', live: 'On now', finished: 'Finished' }

/** "2–14 Dec 2026", "28 Nov – 3 Dec 2026", "5 Jan 2027" */
export function dateRange(t: Pick<Tournament, 'startDate' | 'endDate' | 'datesTba'>): string {
  const p = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d) }
  const a = p(t.startDate)
  if (t.datesTba) {
    const b = p(t.endDate ?? t.startDate)
    const mon = (x: Date) => x.toLocaleDateString('en-GB', { month: 'short' })
    const months = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear() ? mon(a) : `${mon(a)}–${mon(b)}`
    return `${months} ${b.getFullYear()} · dates TBA`
  }
  if (!t.endDate || t.endDate === t.startDate) return a.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  const b = p(t.endDate)
  if (a.getFullYear() !== b.getFullYear()) return `${a.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} – ${b.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
  if (a.getMonth() === b.getMonth()) return `${a.getDate()}–${b.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
  return `${a.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} – ${b.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
}

/** Next match not yet played (started less than 3 hours ago counts as still on). */
export function nextMatch(matches: TourMatch[], now: Date): TourMatch | undefined {
  const cutoff = now.getTime() - 3 * 3600_000
  return matches.find((m) => m.w === null && (m.time === 'TBD' ? m.date >= todayISO(now) : new Date(startISO(m.event)).getTime() >= cutoff))
}

/** Tournament the event belongs to, if any. */
export function tournamentOf(e: CalendarEvent, tournaments: Tournament[]): Tournament | undefined {
  if (e.type !== 'tournament') return undefined
  if (e.tournamentId) return tournaments.find((t) => t.id === e.tournamentId)
  const n = norm(e.title)
  return tournaments.find((t) => norm(t.name) === n)
}

/** Default date for the next match row: the day after the last one. */
export const nextDay = (iso: string) => addDays(iso, 1)

/** Does Direborn attend this tournament? (registered or playing; older "planning" counts too) */
export const isOurs = (t: Tournament) => t.direbornStatus === 'planning' || t.direbornStatus === 'registered' || t.direbornStatus === 'playing'

/** Status to save when the admin switches "Attending" on or off. */
export const attendingStatus = (t: Pick<Tournament, 'direbornStatus'>, on: boolean): DirebornStatus =>
  on ? (t.direbornStatus === 'playing' ? 'playing' : 'registered') : 'watching'

/** Label for Direborn's tournaments; empty for the rest of the circuit. */
export function direbornBadge(t: Tournament, now: Date): string {
  if (t.placement) return `Finished · ${t.placement}`
  if (!isOurs(t)) return ''
  return statusOf(t, now) === 'finished' ? 'Played' : 'Attending'
}

/** Short organiser badge shown in tournament tables (text, not the organiser's logo). */
export function organizerOf(name: string): { short: string; tone: string } {
  const n = name.toLowerCase()
  if (n.startsWith('blast')) return { short: 'BLAST', tone: 'blast' }
  if (n.startsWith('pgl')) return { short: 'PGL', tone: 'pgl' }
  if (n.startsWith('dreamleague')) return { short: 'DL', tone: 'esl' }
  if (n.startsWith('esl')) return { short: 'ESL', tone: 'esl' }
  if (n.startsWith('ept')) return { short: 'EPT', tone: 'esl' }
  if (n.startsWith('fissure')) return { short: 'FIS', tone: 'fissure' }
  if (n.startsWith('esports nations')) return { short: 'ENC', tone: 'enc' }
  if (n.startsWith('epl')) return { short: 'EPL', tone: 'epl' }
  if (n.startsWith('1win')) return { short: '1W', tone: 'other' }
  if (n.startsWith('clavision')) return { short: 'CLV', tone: 'other' }
  return { short: name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase(), tone: 'other' }
}

export const TIERS = ['Tier 1', 'Tier 2', 'Tier 3', 'Tier 4', 'Qualifier']
