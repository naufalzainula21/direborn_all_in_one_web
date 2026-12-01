import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BackHome } from '../components/BackHome'
import { Icon } from '../components/Icon'
import { useEvents } from '../data/events'
import { useTournamentStore } from '../data/tournamentStore'
import { dateRange, direbornBadge, isOurs, matchesFor, nextMatch, STATUS_LABEL, statusOf } from '../lib/tournaments'
import { CONFIDENCE_LABEL } from '../data/upcoming'
import type { CalendarEvent } from '../data/types'
import { upcomingEvents } from '../lib/board'
import { direbornPath } from '../lib/circuit'
import { addDays, countdown, parseDay, todayISO } from '../lib/format'
import { startISO } from '../lib/schedule'

const nameOf = (e: CalendarEvent) => (e.type === 'tournament' ? `vs ${e.opponent || 'TBD'}` : e.title)
/** Tournament · stage · Bo, without repeating the opponent. */
const subOf = (e: CalendarEvent) => (e.type === 'tournament'
  ? [e.title, ...e.detail.split(' · ').map((x) => x.replace(/\s*\bvs\b.*$/i, '').trim())].filter(Boolean).join(' · ')
  : e.detail || 'Team event')
/** WIB is UTC+7; Singapore time is one hour ahead. */
const sgt = (time: string) => { const [h, m] = time.split(':').map(Number); return `${String((h + 1) % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}` }

/** Upcoming official matches and team events. */
export function Schedule({ now }: { now: Date }) {
  const { events, series, openEvent, openAdd, source } = useEvents()
  const { tournaments, openNew } = useTournamentStore()
  const nowISO = todayISO(now)
  const [allLater, setAllLater] = useState(false)
  const byStart = [...tournaments].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name))
  const ours = (t: (typeof tournaments)[number]) => isOurs(t) || !!t.placement || matchesFor(t, events, series).length > 0
  // Cards: Direborn's tournaments that are on now, coming up, or ended in the last 2 weeks.
  const shownTours = byStart.filter((t) => ours(t) && (t.endDate ?? t.startDate) >= addDays(nowISO, -14))
  // The rest of the circuit (only the admin gets these): still to come, not marked "not attending".
  const laterTours = byStart.filter((t) => !ours(t) && t.direbornStatus !== 'not_attending' && (t.endDate ?? t.startDate) >= nowISO)
  const pastTours = byStart.filter((t) => ours(t) && (t.endDate ?? t.startDate) < addDays(nowISO, -14)).reverse().slice(0, 8)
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
        <div className="page-actions staff-only">
          <button type="button" className="btn btn--outline" onClick={() => openAdd(today, 'tournament')}>
            <Icon name="plus" size={16} strokeWidth={2.4} /><span>Add match</span>
          </button>
          <button type="button" className="btn btn--primary" onClick={openNew}>
            <Icon name="plus" size={16} strokeWidth={2.4} /><span>Add tournament</span>
          </button>
        </div>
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

      {shownTours.length > 0 && (
        <section className="section">
          <h2 className="section__label">Our tournaments</h2>
          <div className="tp-cards">
            {shownTours.map((t) => {
              const ms = matchesFor(t, events, series)
              const nm = nextMatch(ms, now)
              const st = statusOf(t, now)
              const played = ms.filter((m) => m.w !== null)
              return (
                <Link key={t.id} to={`/tournaments/${t.id}`} className={`tp-card tp-card--${st}`}>
                  <span className="tp-card__top">
                    <span className={`tp-status tp-status--${st}`}>{STATUS_LABEL[st]}</span>
                    <span className="small muted">{dateRange(t)}</span>
                  </span>
                  <span className={`tp-dire tp-dire--${t.direbornStatus}`}>{direbornBadge(t, now)}</span>
                  <span className="tp-card__name">{t.name}</span>
                  <span className="small muted">
                    {[t.format, t.prize && `${t.prize} prize`].filter(Boolean).join(' · ') || `${ms.length} match${ms.length === 1 ? '' : 'es'}`}
                  </span>
                  <span className="tp-card__foot">
                    {t.placement ? <span><b>{t.placement}</b></span>
                      : nm ? <span>Next: <b>vs {nm.opp}</b> · {parseDay(nm.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}{nm.time !== 'TBD' ? ` ${nm.time}` : ''}</span>
                        : <span className="muted">{played.length ? `${played.filter((m) => m.won).length}W – ${played.filter((m) => m.won === false).length}L` : t.direbornStatus === 'planning' ? 'Not signed up yet' : 'Matches TBA'}</span>}
                    <span className="tp-card__go">Full schedule →</span>
                  </span>
                </Link>
              )
            })}
          </div>
        </section>
      )}

      {laterTours.length > 0 && (
        <section className="section">
          <div className="tp-section-head">
            <h2 className="section__label">Other tournaments on the circuit</h2>
            <span className="small muted">Only you and coach see these. Open one to mark if Direborn is in it.</span>
          </div>
          <ul className="rows rows--boxed">
            {(allLater ? laterTours : laterTours.slice(0, 6)).map((t) => (
              <li key={t.id}>
                <Link to={`/tournaments/${t.id}`} className="row row--tight tp-later">
                  <span className="tp-later__date">{dateRange(t)}</span>
                  <span className="row__name">{t.name}</span>
                  <span className={`tp-dire tp-dire--${t.direbornStatus} tp-later__badge`}>{direbornBadge(t, now)}</span>
                </Link>
              </li>
            ))}
          </ul>
          {laterTours.length > 6 && (
            <button type="button" className="btn btn--outline btn--sm tp-more" onClick={() => setAllLater((v) => !v)}>
              {allLater ? 'Show fewer' : `Show all ${laterTours.length} tournaments`}
            </button>
          )}
        </section>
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

      {pastTours.length > 0 && (
        <section className="section">
          <h2 className="section__label">Earlier Direborn tournaments</h2>
          <ul className="rows rows--boxed">
            {pastTours.map((t) => (
              <li key={t.id}>
                <Link to={`/tournaments/${t.id}`} className="row">
                  <span className="row__main">
                    <span className="row__name">{t.name}</span>
                    <span className="small muted">{dateRange(t)}</span>
                  </span>
                  {t.placement && <span className="badge badge--gold">{t.placement}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
