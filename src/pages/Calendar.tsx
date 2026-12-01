import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BackHome } from '../components/BackHome'
import { Icon } from '../components/Icon'
import { fetchFeedUrl, fetchGoogleStatus, syncGoogle, type GoogleStatus } from '../data/api'
import { useEvents, visibilityOf } from '../data/events'
import { useTournamentStore } from '../data/tournamentStore'
import type { CalendarEvent, EventType, Tournament } from '../data/types'
import { useAuth } from '../lib/auth'
import { addDays, mondayOf, parseDay, toISODate, todayISO } from '../lib/format'
import { attendingStatus, dateRange, isOurs } from '../lib/tournaments'

type View = 'month' | 'week' | 'list'

const TYPES: { id: EventType; label: string }[] = [
  { id: 'tournament', label: 'Match' },
  { id: 'scrim', label: 'Scrim' },
  { id: 'practice', label: 'Practice' },
  { id: 'other', label: 'Team event' },
]
const TYPE_LABEL = Object.fromEntries(TYPES.map((t) => [t.id, t.label])) as Record<EventType, string>
type TourMap = Map<string, Tournament[]>

/** Tournaments by day: every day of a dated one; TBA ones only on their first day. */
function tournamentsByDay(list: Tournament[]): TourMap {
  const m: TourMap = new Map()
  for (const t of list) {
    const last = t.datesTba ? t.startDate : t.endDate ?? t.startDate
    for (let d = t.startDate, n = 0; d <= last && n < 120; d = addDays(d, 1), n++) m.set(d, [...(m.get(d) ?? []), t])
  }
  return m
}

/** A tournament's piece within one week: columns 0–6, and which row (lane) it sits on. */
interface Segment { t: Tournament; s: number; e: number; lane: number; contL: boolean; contR: boolean }
const MAX_LANES = 3

/**
 * Lay out the tournaments that touch a week as bars, Google Calendar style:
 * each keeps one row for the whole week, Direborn's first, then by start date.
 * TBA tournaments only take their first day.
 */
function weekSegments(weekStart: string, list: Tournament[]): Segment[] {
  const weekEnd = addDays(weekStart, 6)
  const col = (d: string) => Math.round((parseDay(d).getTime() - parseDay(weekStart).getTime()) / 86_400_000)
  const segs = list
    .map((t) => ({ t, last: t.datesTba ? t.startDate : t.endDate ?? t.startDate }))
    .filter(({ t, last }) => t.startDate <= weekEnd && last >= weekStart)
    .sort((a, b) => Number(isOurs(b.t)) - Number(isOurs(a.t)) || a.t.startDate.localeCompare(b.t.startDate) || b.last.localeCompare(a.last))
  const laneEnds: number[] = []
  return segs.map(({ t, last }) => {
    const s = Math.max(0, col(t.startDate))
    const e = Math.min(6, col(last))
    let lane = laneEnds.findIndex((end) => end < s)
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(e) } else laneEnds[lane] = e
    return { t, s, e, lane, contL: t.startDate < weekStart, contR: last > weekEnd }
  })
}

const tourLabel = (t: Tournament) => (t.datesTba ? `${t.name} (dates TBA)` : t.name)

/** Tournaments on a day, each with a quick "Attending" switch. */
function TourRows({ list }: { list: Tournament[] }) {
  const { update } = useTournamentStore()
  const [pending, setPending] = useState<Record<string, boolean>>({})
  if (!list.length) return null
  const set = async (t: Tournament, on: boolean) => {
    setPending((p) => ({ ...p, [t.id]: on }))
    try { await update(t.id, { direbornStatus: attendingStatus(t, on) }) }
    finally { setPending((p) => { const n = { ...p }; delete n[t.id]; return n }) }
  }
  return (
    <ul className="cal-tours">
      {list.map((t) => {
        const on = pending[t.id] ?? isOurs(t)
        return (
          <li key={t.id} className={`cal-tour-row${on ? ' is-ours' : ''}${t.datesTba ? ' is-tba' : ''}`}>
            <Link to={`/tournaments/${t.id}`} className="cal-tour-row__name">{t.name}</Link>
            <span className="cal-tour-row__foot">
              <span className="small muted">{t.datesTba ? 'Dates not announced' : dateRange(t)}</span>
              <label className="mini-switch">
                <input type="checkbox" role="switch" checked={on} onChange={(e) => void set(t, e.target.checked)} aria-label={`Direborn attends ${t.name}`} />
                <span className="mini-switch__track" aria-hidden="true"><span className="mini-switch__thumb" /></span>
                <span className="mini-switch__label">{on ? 'Attending' : 'Attend'}</span>
              </label>
            </span>
          </li>
        )
      })}
    </ul>
  )
}

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** Minutes an event lasts, the same rule the Google feed uses. */
function minutesOf(e: CalendarEvent): number {
  if (e.durationMin) return e.durationMin
  const bo = /\bBo(\d)\b/.exec(e.detail)
  if (bo && (e.type === 'tournament' || e.type === 'scrim')) return Math.max(1, Number(bo[1])) * 60
  return 120
}

function timeRange(e: CalendarEvent): string {
  if (e.time === 'TBD') return 'Time TBD'
  const [h, m] = e.time.split(':').map(Number)
  const end = h * 60 + m + minutesOf(e)
  const fmt = (x: number) => `${String(Math.floor(x / 60) % 24).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`
  return `${e.time}–${fmt(end)}`
}

const nameOf = (e: CalendarEvent) => (e.type === 'tournament' && e.opponent ? `vs ${e.opponent}` : e.title)

const monthLabel = (iso: string) => parseDay(iso).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
const longDay = (iso: string) => parseDay(iso).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })

function addMonths(iso: string, n: number): string {
  const d = parseDay(iso)
  return toISODate(new Date(d.getFullYear(), d.getMonth() + n, 1))
}

/** Private calendar for the admin and coach: every date, every kind of event. */
export function Calendar({ now }: { now: Date }) {
  const { admin } = useAuth()
  if (!admin) {
    return (
      <>
        <div className="page-top">
          <BackHome />
          <h1 className="page-h1">Team calendar</h1>
        </div>
        <div className="card cal-locked">
          <Icon name="lock" size={22} />
          <div>
            <h2 className="card__title">This calendar is private</h2>
            <p className="muted small">Scrims, practice and meetings are only for the admin and coach. Sign in to see them.</p>
          </div>
          <Link to="/login?next=/calendar" className="btn btn--primary">Sign in</Link>
        </div>
      </>
    )
  }
  return <TeamCalendar now={now} />
}

function TeamCalendar({ now }: { now: Date }) {
  const { allEvents, openAdd, openEvent, source, retry, loadError } = useEvents()
  const { openNew, tournaments } = useTournamentStore()
  const [tourFilter, setTourFilter] = useState({ ours: true, others: true })
  const shownTours = useMemo(() => tournaments
    .filter((t) => (isOurs(t) ? tourFilter.ours : tourFilter.others))
    // Direborn's first, so they're never hidden behind "+n more".
    .sort((a, b) => Number(isOurs(b)) - Number(isOurs(a))), [tournaments, tourFilter])
  /** Draw tournament bars inside the calendar (off: the calendar is only Direborn's matches, scrims and practice). */
  const [barsOn, setBarsOn] = useState(() => { try { return localStorage.getItem('cal-tournament-bars') === '1' } catch { return false } })
  const flipBars = (on: boolean) => { setBarsOn(on); try { localStorage.setItem('cal-tournament-bars', on ? '1' : '0') } catch { /* private mode */ } }
  const allTours = useMemo(() => tournamentsByDay(shownTours), [shownTours])
  const tours = barsOn ? allTours : new Map<string, Tournament[]>()
  const flip = (k: keyof typeof tourFilter) => setTourFilter((f) => ({ ...f, [k]: !f[k] }))
  const today = todayISO(now)
  const [view, setView] = useState<View>('month')
  const [cursor, setCursor] = useState(today) // any day inside the shown month / week
  const [selected, setSelected] = useState(today)
  const [hidden, setHidden] = useState<Set<EventType>>(new Set())

  const shown = useMemo(() => allEvents.filter((e) => !hidden.has(e.type)), [allEvents, hidden])
  const byDay = useMemo(() => {
    const m = new Map<string, CalendarEvent[]>()
    for (const e of shown) m.set(e.date, [...(m.get(e.date) ?? []), e])
    return m
  }, [shown])

  const toggle = (t: EventType) => setHidden((h) => { const n = new Set(h); if (n.has(t)) n.delete(t); else n.add(t); return n })

  const step = (dir: 1 | -1) => {
    if (view === 'month') setCursor((c) => addMonths(c, dir))
    else if (view === 'week') setCursor((c) => addDays(c, 7 * dir))
    else setCursor((c) => addDays(c, 30 * dir))
  }
  const goToday = () => { setCursor(today); setSelected(today) }
  const pick = (iso: string) => { setSelected(iso); setCursor(iso) }

  const weekStart = mondayOf(cursor)
  // Tournaments overlapping the shown month, Direborn's first.
  const monthStart = `${cursor.slice(0, 7)}-01`
  const monthEnd = addDays(addMonths(monthStart, 1), -1)
  const monthTours = shownTours
    .filter((t) => t.startDate <= monthEnd && (t.datesTba ? t.startDate : t.endDate ?? t.startDate) >= monthStart)
    .sort((a, b) => Number(isOurs(b)) - Number(isOurs(a)) || a.startDate.localeCompare(b.startDate))
  const title =
    view === 'month' ? monthLabel(cursor)
      : view === 'week' ? `${parseDay(weekStart).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} – ${parseDay(addDays(weekStart, 6)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
        : `From ${parseDay(cursor).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`

  return (
    <>
      <div className="page-top page-top--row">
        <div className="page-top">
          <BackHome />
          <h1 className="page-h1">Team calendar</h1>
          <p className="muted">Only you and coach can see this. All times in WIB (UTC+7).</p>
        </div>
        <div className="page-actions">
          <Link to="/tournaments" className="btn btn--outline">Choose tournaments</Link>
          <button type="button" className="btn btn--outline" onClick={openNew}>
            <Icon name="plus" size={16} strokeWidth={2.4} /><span>Add tournament</span>
          </button>
          <button type="button" className="btn btn--primary" onClick={() => openAdd(selected, 'scrim')}>
            <Icon name="plus" size={16} strokeWidth={2.4} /><span>Add event</span>
          </button>
        </div>
      </div>
      {source === 'offline' && (
        <p className="notice notice--action">
          <span>Team events couldn’t load. Retrying by itself every 20 seconds.{loadError && <><br /><span className="small">Error: {loadError}</span></>}</span>
          <button type="button" className="btn btn--outline btn--sm" onClick={retry}>Try again</button>
        </p>
      )}

      <div className="cal-toolbar">
        <div className="cal-nav">
          <button type="button" className="icon-btn" aria-label="Previous" onClick={() => step(-1)}><Icon name="chevronLeft" size={18} /></button>
          <h2 className="cal-nav__title">{title}</h2>
          <button type="button" className="icon-btn" aria-label="Next" onClick={() => step(1)}><Icon name="chevronLeft" size={18} className="flip" /></button>
          <button type="button" className="btn btn--outline btn--sm" onClick={goToday}>Today</button>
        </div>
        <div className="segmented" role="radiogroup" aria-label="View">
          {(['month', 'week', 'list'] as const).map((v) => (
            <button key={v} type="button" role="radio" aria-checked={view === v}
              className={`segmented__btn${view === v ? ' is-active' : ''}`} onClick={() => setView(v)}>
              {v === 'month' ? 'Month' : v === 'week' ? 'Week' : 'List'}
            </button>
          ))}
        </div>
      </div>

      <div className="cal-filters" role="group" aria-label="Show event types">
        {TYPES.map((t) => (
          <button key={t.id} type="button" aria-pressed={!hidden.has(t.id)}
            className={`cal-filter cal-filter--${t.id}${hidden.has(t.id) ? ' is-off' : ''}`} onClick={() => toggle(t.id)}>
            <span className="cal-dot" aria-hidden="true" />{t.label}
          </button>
        ))}
        {([['ours', 'Our tournaments'], ['others', 'Other tournaments']] as const).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={tourFilter[k]} className={`cal-filter cal-filter--tour-${k}${tourFilter[k] ? '' : ' is-off'}`} onClick={() => flip(k)}>
            <span className="cal-dot" aria-hidden="true" />{label}
          </button>
        ))}
        <label className="mini-switch cal-bars-toggle">
          <input type="checkbox" role="switch" checked={barsOn} onChange={(e) => flipBars(e.target.checked)} />
          <span className="mini-switch__track" aria-hidden="true"><span className="mini-switch__thumb" /></span>
          <span className="mini-switch__label">Show tournaments on calendar</span>
        </label>
      </div>

      <div className={`cal-layout${view === 'month' ? '' : ' cal-layout--single'}`}>
        <div className="cal-main">
          {view === 'month' && !barsOn && <TourBand title={`Tournaments in ${monthLabel(cursor)}`} list={monthTours} />}
          {view === 'month' && <MonthGrid cursor={cursor} today={today} selected={selected} byDay={byDay} tourList={barsOn ? shownTours : []} dotTours={barsOn ? undefined : allTours} onPick={pick} />}
          {view === 'week' && <WeekView start={weekStart} today={today} byDay={byDay} tourList={shownTours} onOpen={openEvent} onAdd={(d) => openAdd(d, 'scrim')} />}
          {view === 'list' && <ListView from={cursor} today={today} byDay={byDay} tours={tours} onOpen={openEvent} />}
        </div>
        {view === 'month' && (
          <aside className="cal-side card">
            <DayPanel day={selected} today={today} events={byDay.get(selected) ?? []} tours={allTours.get(selected) ?? []} onOpen={openEvent} onAdd={() => openAdd(selected, 'scrim')} />
          </aside>
        )}
      </div>

      <GoogleCard now={now} />
    </>
  )
}

function MonthGrid({ cursor, today, selected, byDay, tourList, dotTours, onPick }: {
  cursor: string; today: string; selected: string; byDay: Map<string, CalendarEvent[]>; tourList: Tournament[]
  /** When tournament bars are off: tournaments per day, shown as dots in the corner */
  dotTours?: TourMap
  onPick: (iso: string) => void
}) {
  const first = `${cursor.slice(0, 7)}-01`
  const last = addDays(addMonths(first, 1), -1)
  const start = mondayOf(first)
  const end = addDays(mondayOf(last), 6)
  const weeks: string[] = []
  for (let w = start; w <= end; w = addDays(w, 7)) weeks.push(w)
  const month = cursor.slice(0, 7)

  return (
    <div className="cal-month card">
      <div className="cal-month__dow" aria-hidden="true">{DOW.map((d) => <span key={d}>{d}</span>)}</div>
      <div className="cal-month__grid">
        {weeks.map((w) => {
          const segs = weekSegments(w, tourList)
          const shown = segs.filter((g) => g.lane < MAX_LANES)
          const lanes = Math.min(MAX_LANES, segs.reduce((m, g) => Math.max(m, g.lane + 1), 0))
          return (
            <div key={w} className="cal-wk" style={{ ['--lanes' as string]: lanes }}>
              {Array.from({ length: 7 }, (_, i) => addDays(w, i)).map((d, i) => {
                const list = byDay.get(d) ?? []
                const hidden = segs.filter((g) => g.lane >= MAX_LANES && g.s <= i && g.e >= i).length
                const dots = dotTours?.get(d) ?? []
                const dayTours = dotTours ? dots.length : segs.filter((g) => g.s <= i && g.e >= i).length
                const out = !d.startsWith(month)
                const cls = ['cal-cell', out && 'is-out', d === today && 'is-today', d === selected && 'is-selected'].filter(Boolean).join(' ')
                return (
                  <button key={d} type="button" className={cls} onClick={() => onPick(d)} aria-pressed={d === selected}
                    aria-label={`${longDay(d)}${dayTours ? `, ${dayTours} tournament${dayTours > 1 ? 's' : ''}` : ''}${list.length ? `, ${list.length} event${list.length > 1 ? 's' : ''}` : ''}`}>
                    <span className="cal-cell__num">{parseDay(d).getDate()}</span>
                    <span className="cal-cell__chips">
                      {hidden > 0 && <span className="cal-chip cal-chip--more">+{hidden} more tournament{hidden > 1 ? 's' : ''}</span>}
                      {list.slice(0, 3).map((e) => (
                        <span key={e.id} className={`cal-chip cal-chip--${e.type}`}>
                          {e.time !== 'TBD' && <b>{e.time}</b>} {nameOf(e)}
                        </span>
                      ))}
                      {list.length > 3 && <span className="cal-chip cal-chip--more">+{list.length - 3} more</span>}
                    </span>
                    {dots.length > 0 && (
                      <span className="cal-cell__tourdots" aria-hidden="true">
                        {dots.slice(0, 4).map((t) => <span key={t.id} className={`tour-dot${isOurs(t) ? ' is-ours' : ''}`} />)}
                        {dots.length > 4 && <span className="tour-dot__more">+{dots.length - 4}</span>}
                      </span>
                    )}
                    {list.length > 0 && (
                      <span className="cal-cell__dots" aria-hidden="true">
                        {list.slice(0, 3).map((e) => <span key={e.id} className={`cal-dot cal-dot--${e.type}`} />)}
                      </span>
                    )}
                  </button>
                )
              })}
              {shown.length > 0 && (
                <div className="cal-wk__bars">
                  {shown.map((g) => (
                    <Link key={g.t.id} to={`/tournaments/${g.t.id}`} title={`${tourLabel(g.t)} · ${dateRange(g.t)}`}
                      className={`cal-span${isOurs(g.t) ? ' cal-span--ours' : ''}${g.t.datesTba ? ' is-tba' : ''}${g.contL ? ' cont-l' : ''}${g.contR ? ' cont-r' : ''}`}
                      style={{ gridColumn: `${g.s + 1} / ${g.e + 2}`, gridRow: g.lane + 1 }}>
                      <span className="cal-span__text">{tourLabel(g.t)}</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function EventRow({ e, onOpen }: { e: CalendarEvent; onOpen: (e: CalendarEvent) => void }) {
  const team = visibilityOf(e) === 'team'
  return (
    <li>
      <button type="button" className={`cal-event cal-event--${e.type}`} onClick={() => onOpen(e)}>
        <span className="cal-event__time">{timeRange(e)}</span>
        <span className="cal-event__main">
          <span className="cal-event__name">{nameOf(e)}</span>
          <span className="small muted">{e.type === 'tournament' ? [e.title, e.detail].filter(Boolean).join(' · ') : e.detail}</span>
        </span>
        <span className="cal-event__tags">
          <span className={`badge badge--type-${e.type}`}>{TYPE_LABEL[e.type]}</span>
          {team ? <span className="badge badge--neutral" title="Only you and coach see this">Team only</span> : <span className="badge badge--est">Public</span>}
        </span>
      </button>
    </li>
  )
}

function DayPanel({ day, today, events, tours, onOpen, onAdd }: {
  day: string; today: string; events: CalendarEvent[]; tours: Tournament[]; onOpen: (e: CalendarEvent) => void; onAdd: () => void
}) {
  return (
    <div className="cal-day">
      <div className="cal-day__head">
        <div>
          <span className="cal-day__eyebrow">{day === today ? 'Today' : parseDay(day).toLocaleDateString('en-GB', { year: 'numeric' })}</span>
          <h3 className="cal-day__title">{longDay(day)}</h3>
        </div>
        <button type="button" className="btn btn--outline btn--sm" onClick={onAdd}><Icon name="plus" size={14} strokeWidth={2.4} /><span>Add</span></button>
      </div>
      <TourRows list={tours} />
      {events.length ? (
        <ul className="cal-events">{events.map((e) => <EventRow key={e.id} e={e} onOpen={onOpen} />)}</ul>
      ) : (
        <p className="muted small cal-empty">{tours.length ? 'No team events on this day.' : 'Nothing on this day.'}</p>
      )}
    </div>
  )
}

/** Tournaments as readable cards above the calendar (week and month). */
function TourBand({ title, list }: { title: string; list: Tournament[] }) {
  if (!list.length) return null
  return (
    <section className="cal-weektours card" aria-label={title}>
      <h3 className="cal-weektours__title">{title}</h3>
      <ul className="cal-weektours__list">
        {list.map((t) => (
          <li key={t.id}>
            <Link to={`/tournaments/${t.id}`} className={`cal-weektour${isOurs(t) ? ' is-ours' : ''}${t.datesTba ? ' is-tba' : ''}`}>
              <span className="cal-weektour__name">{t.name}</span>
              <span className="cal-weektour__date">{dateRange(t)}{isOurs(t) ? ' · Attending' : ''}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function WeekView({ start, today, byDay, tourList, onOpen, onAdd }: {
  start: string; today: string; byDay: Map<string, CalendarEvent[]>; tourList: Tournament[]; onOpen: (e: CalendarEvent) => void; onAdd: (d: string) => void
}) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const segs = weekSegments(start, tourList)
  return (
    <>
      <TourBand title="Tournaments this week" list={segs.map((g) => g.t)} />
      <div className="cal-week">
        {days.map((d) => {
          const list = byDay.get(d) ?? []
          return (
            <section key={d} className={`cal-week__day card${d === today ? ' is-today' : ''}`}>
              <header className="cal-week__head">
                <span><span className="cal-week__dow">{d === today ? 'Today' : parseDay(d).toLocaleDateString('en-GB', { weekday: 'short' })}</span>
                  <span className="cal-week__num">{parseDay(d).getDate()}</span></span>
                <button type="button" className="icon-btn" aria-label={`Add on ${longDay(d)}`} onClick={() => onAdd(d)}><Icon name="plus" size={16} /></button>
              </header>
              {list.length ? <ul className="cal-events">{list.map((e) => <EventRow key={e.id} e={e} onOpen={onOpen} />)}</ul>
                : <p className="muted small cal-empty">No matches or practice</p>}
            </section>
          )
        })}
      </div>
    </>
  )
}

function ListView({ from, today, byDay, tours, onOpen }: {
  from: string; today: string; byDay: Map<string, CalendarEvent[]>; tours: TourMap; onOpen: (e: CalendarEvent) => void
}) {
  // A tournament is listed on the day it starts (or on the first day shown, if already running).
  const startsOn = (d: string) => (tours.get(d) ?? []).filter((t) => t.startDate === d || d === from)
  const days: string[] = []
  for (let i = 0; i < 60; i++) { const d = addDays(from, i); if (byDay.has(d) || startsOn(d).length) days.push(d) }
  if (!days.length) return <div className="card"><p className="muted">Nothing scheduled in the next 60 days.</p></div>
  return (
    <div className="cal-list">
      {days.map((d) => (
        <section key={d} className="cal-list__day">
          <h3 className={`cal-list__label${d === today ? ' is-today' : ''}`}>{d === today ? `Today · ${longDay(d)}` : longDay(d)}</h3>
          <TourRows list={startsOn(d)} />
          {byDay.has(d) && <ul className="cal-events card">{byDay.get(d)!.map((e) => <EventRow key={e.id} e={e} onOpen={onOpen} />)}</ul>}
        </section>
      ))}
    </div>
  )
}

const GOOGLE_LINK = 'https://calendar.google.com/calendar/u/0?cid=ZmFmOGJhNzg5YjEzMjAwOWYyOTZjYTI0OWVmN2ZmYmRhNDBlN2M4MmUxNWU4NjBkODVkMzVhMGJmZWUzYTg0Y0Bncm91cC5jYWxlbmRhci5nb29nbGUuY29t'

function ago(iso: string, now: Date): string {
  const mins = Math.round((now.getTime() - new Date(iso).getTime()) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const h = Math.round(mins / 60)
  return h < 24 ? `${h} h ago` : new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })
}

/** Two-way Google Calendar sync: status, Sync now, and setup steps until it's connected. */
function GoogleCard({ now }: { now: Date }) {
  const { reload } = useEvents()
  const [status, setStatus] = useState<GoogleStatus | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState('')

  const sync = useCallback(async () => {
    setSyncing(true); setError('')
    try {
      const r = await syncGoogle()
      setStatus(r.status)
      if (!r.ok) setError(r.error ?? 'Sync failed.')
      try { await reload() } catch { /* the events loader retries by itself */ } // always refresh the list
    } catch (err) { setError(err instanceof Error ? err.message : 'Sync failed.') }
    finally { setSyncing(false) }
  }, [reload])

  // Opening the calendar brings in changes made in Google since the last sync.
  useEffect(() => {
    let cancelled = false
    let timer = 0
    fetchGoogleStatus()
      .then((st) => {
        if (cancelled) return
        setStatus(st)
        if (!st.configured) return
        void sync()
        // Keep checking Google while the page is open and visible.
        timer = window.setInterval(() => { if (document.visibilityState === 'visible') void sync() }, 2 * 60_000)
      })
      .catch(() => { /* status unavailable */ })
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [sync])

  const problem = error || status?.lastError

  return (
    <section className="card gcal">
      <div className="gcal__head">
        <Icon name="calendar" size={22} />
        <div>
          <h2 className="card__title">Google Calendar</h2>
          {status?.configured ? (
            <p className="muted small">
              The app is the main calendar and Google is a copy: everything you add, change or delete here reaches Google in seconds. Changes made directly in Google aren’t copied back, so edit here.
            </p>
          ) : (
            <p className="muted small">Not connected yet. Once it is, everything here is copied to your Google calendar.</p>
          )}
        </div>
      </div>

      {status?.configured && (
        <div className="gcal__status">
          <span className={`badge ${problem ? 'badge--loss' : 'badge--win'}`}>{syncing ? 'Syncing…' : problem ? 'Sync problem' : 'Connected'}</span>
          <span className="small muted">
            {status.lastSync ? `Last synced ${ago(status.lastSync, now)}` : 'Not synced yet'}
            {` · ${status.linked} event${status.linked === 1 ? '' : 's'} linked with Google`}
            {status.pending > 0 && ` · ${status.pending} waiting to send`}
          </span>
          <button type="button" className="btn btn--outline btn--sm" disabled={syncing} onClick={() => void sync()}>Sync now</button>
          <a className="btn btn--outline btn--sm" href={GOOGLE_LINK} target="_blank" rel="noreferrer">Open Google Calendar ↗</a>
        </div>
      )}
      {status?.configured && problem && <p className="notice">{problem}</p>}

      {status && !status.configured && (
        <ol className="gcal__steps small">
          <li>Create a Google service account and download its JSON key (steps are in the chat with Claude).</li>
          <li>In Google Calendar, share the Direborn calendar with the service account’s email and choose <b>Make changes to events</b>.</li>
          <li>In Cloudflare, add a secret named <code>GOOGLE_SERVICE_ACCOUNT</code> and paste the whole JSON key file as its value.</li>
          <li>Come back here and refresh. Everything already in this calendar is copied to Google on the first sync.</li>
        </ol>
      )}

      <FeedLink />
    </section>
  )
}

/** Read-only subscribe link for Apple Calendar or Outlook. */
function FeedLink() {
  const [url, setUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const load = async () => { try { setUrl((await fetchFeedUrl()).url) } catch { /* ignore */ } }
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 2000) } catch { /* select instead */ }
  }
  return (
    <details className="gcal__feed" onToggle={(e) => { if (e.currentTarget.open && !url) void load() }}>
      <summary className="small">Link for Apple Calendar or Outlook (view only)</summary>
      {url && (
        <div className="gcal__link">
          <input readOnly value={url} aria-label="Calendar link" onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="btn btn--outline btn--sm" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
        </div>
      )}
      <p className="small muted">Don’t add this to Google as well, or every event shows twice. Anyone with the link can see the calendar.</p>
    </details>
  )
}
