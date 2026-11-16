import { Link } from 'react-router-dom'
import { BackHome } from '../components/BackHome'
import { Icon } from '../components/Icon'
import { useEvents } from '../data/events'
import { CONFIDENCE_LABEL } from '../data/upcoming'
import type { CalendarEvent } from '../data/types'
import { upcomingEvents } from '../lib/board'
import { direbornPath } from '../lib/circuit'
import { countdown, parseDay, todayISO } from '../lib/format'
import { startISO } from '../lib/schedule'

const nameOf = (e: CalendarEvent) => (e.type === 'tournament' && e.opponent ? `vs ${e.opponent}` : e.title)
const subOf = (e: CalendarEvent) => (e.type === 'tournament' ? [e.title, e.detail.replace(/^vs [^·]+· /, '')].filter(Boolean).join(' · ') : e.detail || 'Team event')
/** WIB is UTC+7; Singapore time is one hour ahead. */
const sgt = (time: string) => { const [h, m] = time.split(':').map(Number); return `${String((h + 1) % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}` }

/** Upcoming official matches and team events. */
export function Schedule({ now }: { now: Date }) {
  const { events, series, openEvent, openAdd, source } = useEvents()
  const today = todayISO(now)
  const list = upcomingEvents(events, series, now)
  const next = list[0]
  const months = [...new Set(list.map((e) => e.date.slice(0, 7)))]
  const later = direbornPath(today).filter((e) => e.confidence !== 'confirmed' || !e.start).slice(0, 4)

  return (
    <>
      <div className="page-top page-top--row">
        <div className="page-top">
          <BackHome />
          <h1 className="page-h1">Schedule</h1>
          <p className="muted">Upcoming official matches. All times in WIB (UTC+7).</p>
        </div>
        <button type="button" className="btn btn--primary staff-only" onClick={() => openAdd(today, 'tournament')}>
          <Icon name="plus" size={16} strokeWidth={2.4} /><span>Add match</span>
        </button>
      </div>
      {source === 'offline' && <p className="notice">Matches added by the admin can’t load right now. Tournament data still shows.</p>}

      {next ? (
        <button type="button" className="banner" onClick={() => openEvent(next)}>
          <span className="banner__text">
            <span className="banner__eyebrow">Next · {next.type === 'tournament' ? next.title : 'Team event'}</span>
            <span className="banner__title">{next.type === 'tournament' && next.opponent ? `Direborn vs ${next.opponent}` : next.title}</span>
            <span className="banner__meta">
              {parseDay(next.date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}
              {next.time === 'TBD' ? ' · time TBD' : ` · ${next.time} WIB · ${sgt(next.time)} SGT`}
            </span>
          </span>
          {next.time !== 'TBD' && <span className="banner__count">{countdown(startISO(next), now)}</span>}
        </button>
      ) : (
        <div className="banner banner--empty">
          <span className="banner__text">
            <span className="banner__title">No match scheduled yet</span>
            <span className="banner__meta">New matches appear here as soon as they’re confirmed.</span>
          </span>
        </div>
      )}

      {months.map((m) => (
        <section key={m} className="section">
          <h2 className="section__label">{parseDay(`${m}-01`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h2>
          <ul className="rows rows--boxed">
            {list.filter((e) => e.date.startsWith(m)).map((e) => {
              const d = parseDay(e.date)
              return (
                <li key={e.id}>
                  <button type="button" className="row" onClick={() => openEvent(e)}>
                    <span className={`daybox${e.date === today ? ' is-today' : ''}`}>
                      <span className="daybox__dow">{e.date === today ? 'Today' : d.toLocaleDateString('en-GB', { weekday: 'short' })}</span>
                      <span className="daybox__num">{d.getDate()}</span>
                    </span>
                    <span className="row__main">
                      <span className="row__name">{nameOf(e)}</span>
                      <span className="small muted">{subOf(e)}</span>
                    </span>
                    {e.time === 'TBD' ? <span className="badge badge--neutral">Time TBD</span> : <span className="row__score">{e.time}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}

      {later.length > 0 && (
        <section className="section">
          <h2 className="section__label">Coming later</h2>
          <ul className="rows rows--boxed">
            {later.map((e) => (
              <li key={e.id} className="row row--static">
                <span className="daybox daybox--tba">
                  <span className="daybox__dow">{e.month.split(' ')[0]}</span>
                  <span className="daybox__num daybox__num--sm">{e.start ? parseDay(e.start).getDate() : 'TBA'}</span>
                </span>
                <span className="row__main">
                  <span className="row__name">{e.name}</span>
                  <span className="small muted">{e.dates}</span>
                </span>
                <span className="badge badge--est">{CONFIDENCE_LABEL[e.confidence]}</span>
              </li>
            ))}
          </ul>
          <p className="small muted">See the whole season on the <Link to="/circuit" className="text-link">Pro Circuit page</Link>.</p>
        </section>
      )}
    </>
  )
}
