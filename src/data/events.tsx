import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useAuth } from '../lib/auth'
import { createEvent, deleteEvent, fetchEvents, updateEvent, type EventPatch, type NewEvent } from './api'
import { buildOfficialSeries, officialEvents, type OfficialSeries } from './official'
import type { Game } from './tournaments'
import type { CalendarEvent, EventType } from './types'

/**
 * Where the team's own events come from:
 * - 'loading': first fetch in progress
 * - 'db': the shared Cloudflare D1 database
 * - 'offline': database not reachable (official matches still show)
 */
export type EventSource = 'loading' | 'db' | 'offline'

interface EventsState {
  /** Public events from the database plus official matches, sorted by date. */
  events: CalendarEvent[]
  /** Every event, team-only ones included (filled only when the admin is signed in). */
  allEvents: CalendarEvent[]
  source: EventSource
  /** Official games with full scoreboards (OpenDota). */
  games: Game[]
  /** Official series, newest first. */
  series: OfficialSeries[]
  /** Fetch events from the database again (after a Google sync). */
  reload: () => Promise<void>
  add: (e: NewEvent) => Promise<CalendarEvent>
  remove: (id: string) => Promise<void>
  update: (id: string, patch: EventPatch) => Promise<CalendarEvent>
  /** preset: add a match to this tournament */
  openAdd: (date?: string, type?: EventType, preset?: AddPreset) => void
  /** Open the add form filled in with an existing event, to change it. */
  openEdit: (e: CalendarEvent) => void
  addDialog: AddDialogState
  /** Record or edit a match result (admin) */
  openResult: (e: CalendarEvent) => void
  resultFor: CalendarEvent | null
  closeResult: () => void
  closeAdd: () => void
  /** Open the match summary popup for a series. */
  openMatch: (seriesKey: string) => void
  matchKey: string | null
  closeMatch: () => void
  /** Open details for any schedule event (official events open the match popup). */
  openEvent: (e: CalendarEvent) => void
  eventDetail: CalendarEvent | null
  closeEvent: () => void
}

export interface AddPreset { tournament: string; tournamentId: string }
interface AddDialogState { open: boolean; date?: string; type?: EventType; editing?: CalendarEvent; preset?: AddPreset }

/** Matches and team events are public unless marked otherwise; scrims and practice aren't. */
// eslint-disable-next-line react-refresh/only-export-components
export const visibilityOf = (e: CalendarEvent) =>
  e.visibility ?? (e.source === 'official' || e.type === 'tournament' || e.type === 'other' ? 'public' : 'team')

const EventsContext = createContext<EventsState | null>(null)

const sortEvents = (list: CalendarEvent[]) =>
  [...list].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))

export function EventsProvider({ children }: { children: ReactNode }) {
  const [teamEvents, setTeamEvents] = useState<CalendarEvent[]>([])
  const [source, setSource] = useState<EventSource>('loading')
  const [games, setGames] = useState<Game[]>([])
  const { admin } = useAuth()
  const [addDialog, setAddDialog] = useState<AddDialogState>({ open: false })
  const [resultFor, setResultFor] = useState<CalendarEvent | null>(null)
  const [matchKey, setMatchKey] = useState<string | null>(null)
  const [eventDetail, setEventDetail] = useState<CalendarEvent | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchEvents()
      .then(({ events }) => { if (!cancelled) { setTeamEvents(events); setSource('db') } })
      .catch(() => { if (!cancelled) setSource('offline') })
    return () => { cancelled = true }
  }, [admin]) // signing in loads the team-only events too

  useEffect(() => {
    let cancelled = false
    fetch('/data/direborn-games.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((g: Game[]) => { if (!cancelled) setGames(g) })
      .catch(() => { /* scoreboards unavailable; series without games still show */ })
    return () => { cancelled = true }
  }, [])

  const series = useMemo(() => buildOfficialSeries(games), [games])
  const official = useMemo(() => officialEvents(series), [series])
  const allEvents = useMemo(() => (admin ? sortEvents([...teamEvents, ...official]) : []), [admin, teamEvents, official])
  // Visitor pages show public events only, even when the admin is signed in.
  const events = useMemo(
    () => sortEvents([...teamEvents.filter((e) => visibilityOf(e) === 'public'), ...official]),
    [teamEvents, official],
  )

  const reload = useCallback(async () => {
    const { events } = await fetchEvents()
    setTeamEvents(events); setSource('db')
  }, [])

  const add = useCallback(async (e: NewEvent) => {
    const { event } = await createEvent(e)
    setTeamEvents((list) => [...list, event])
    return event
  }, [])

  const remove = useCallback(async (id: string) => {
    await deleteEvent(id)
    setTeamEvents((list) => list.filter((e) => e.id !== id))
    setEventDetail(null)
  }, [])

  const update = useCallback(async (id: string, patch: EventPatch) => {
    const { event } = await updateEvent(id, patch)
    setTeamEvents((list) => list.map((e) => (e.id === id ? event : e)))
    setEventDetail((cur) => (cur && cur.id === id ? event : cur))
    return event
  }, [])

  const openAdd = useCallback((date?: string, type?: EventType, preset?: AddPreset) => setAddDialog({ open: true, date, type, preset }), [])
  const openEdit = useCallback((e: CalendarEvent) => { setEventDetail(null); setAddDialog({ open: true, editing: e }) }, [])
  const openResult = useCallback((e: CalendarEvent) => setResultFor(e), [])
  const closeResult = useCallback(() => setResultFor(null), [])
  const closeAdd = useCallback(() => setAddDialog({ open: false }), [])
  const openMatch = useCallback((key: string) => setMatchKey(key), [])
  const closeMatch = useCallback(() => setMatchKey(null), [])
  const openEvent = useCallback((e: CalendarEvent) => {
    if (e.seriesKey) setMatchKey(e.seriesKey)
    else setEventDetail(e)
  }, [])
  const closeEvent = useCallback(() => setEventDetail(null), [])

  const value = useMemo(
    () => ({ events, allEvents, reload, source, games, series, add, remove, update, openResult, resultFor, closeResult, openAdd, openEdit, addDialog, closeAdd, openMatch, matchKey, closeMatch, openEvent, eventDetail, closeEvent }),
    [events, allEvents, reload, source, games, series, add, remove, update, openResult, resultFor, closeResult, openAdd, openEdit, addDialog, closeAdd, openMatch, matchKey, closeMatch, openEvent, eventDetail, closeEvent],
  )
  return <EventsContext.Provider value={value}>{children}</EventsContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useEvents(): EventsState {
  const ctx = useContext(EventsContext)
  if (!ctx) throw new Error('useEvents must be used inside EventsProvider')
  return ctx
}
