import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { useEvents } from '../data/events'
import { useTournamentStore } from '../data/tournamentStore'
import { useAuth } from '../lib/auth'
import { countdown, parseDay, todayISO } from '../lib/format'
import { startISO } from '../lib/schedule'
import type { DirebornStatus } from '../data/types'
import { byStage, dateRange, DIREBORN, direbornBadge, matchesFor, nextMatch, STATUS_LABEL, statusOf, type TourMatch } from '../lib/tournaments'

const sgt = (time: string) => { const [h, m] = time.split(':').map(Number); return `${String((h + 1) % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}` }
const tone = (m: TourMatch) => (m.w === null ? 'neutral' : m.won === null ? 'neutral' : m.won ? 'win' : 'loss')

/** One tournament: its info and Direborn's whole run, stage by stage. */
export function TournamentPage({ now }: { now: Date }) {
  const { id } = useParams()
  const { tournaments, loaded, openEdit, remove, update } = useTournamentStore()
  const { events, allEvents, series, openEvent, openAdd } = useEvents()
  const { admin } = useAuth()
  const navigate = useNavigate()
  const [deleting, setDeleting] = useState(false)
  const [savingStatus, setSavingStatus] = useState(false)
  const t = tournaments.find((x) => x.id === id)

  if (!t) {
    return (
      <>
        <div className="page-top"><Link to="/schedule" className="back-link"><Icon name="chevronLeft" size={16} />Schedule</Link></div>
        <div className="card"><p className="muted">{loaded ? 'This tournament doesn’t exist, or it isn’t public.' : 'Loading…'}</p></div>
      </>
    )
  }

  const matches = matchesFor(t, admin ? allEvents : events, series)
  const stages = byStage(matches)
  const played = matches.filter((m) => m.w !== null)
  const wins = played.filter((m) => m.won === true).length
  const losses = played.filter((m) => m.won === false).length
  const next = nextMatch(matches, now)
  const status = statusOf(t, now)
  const today = todayISO(now)

  const setStatus = async (direbornStatus: DirebornStatus) => {
    setSavingStatus(true)
    try { await update(t.id, { direbornStatus }) } finally { setSavingStatus(false) }
  }

  const onDelete = async () => {
    const withMatches = matches.some((m) => !m.event.source)
      ? window.confirm(`Delete “${t.name}”?\n\nOK = also delete its ${matches.filter((m) => !m.event.source).length} matches.\nCancel = keep the matches, only remove the tournament page.`)
      : true
    if (!window.confirm(withMatches ? 'Delete the tournament and its matches? This can’t be undone.' : 'Remove the tournament page and keep its matches?')) return
    setDeleting(true)
    try { await remove(t.id, withMatches); navigate('/schedule') } catch { setDeleting(false) }
  }

  return (
    <>
      <div className="page-top"><Link to="/schedule" className="back-link"><Icon name="chevronLeft" size={16} />Schedule</Link></div>

      <section className="tp-head">
        <div className="tp-head__main">
          <span className="tp-head__eyebrow">
            <span className={`tp-status tp-status--${status}`}>{STATUS_LABEL[status]}</span>
            {dateRange(t)}
            <span className={`tp-dire tp-dire--${t.direbornStatus}`}>Direborn: {direbornBadge(t, now)}</span>
            {t.visibility === 'team' && <span className="badge badge--neutral">Team only</span>}
          </span>
          <h1 className="tp-head__title">{t.name}</h1>
          <div className="tp-facts">
            {t.format && <span className="tp-fact"><Icon name="trophy" size={15} />{t.format}</span>}
            {t.prize && <span className="tp-fact"><span aria-hidden="true">$</span>{t.prize.replace(/^\$/, '')} prize pool</span>}
            {t.location && <span className="tp-fact"><Icon name="globe" size={15} />{t.location}</span>}
            {t.link && <a className="tp-fact tp-fact--link" href={t.link} target="_blank" rel="noreferrer">Tournament page ↗</a>}
          </div>
        </div>
        <div className="tp-head__side">
          {!t.placement && matches.length === 0 ? (
            <span className="tp-record">
              <span className="small">Direborn</span>
              <b>{direbornBadge(t, now)}</b>
              <span className="small">{t.direbornStatus === 'watching' ? 'Not decided yet' : t.direbornStatus === 'not_attending' ? 'Not taking part' : 'Matches not out yet'}</span>
            </span>
          ) : t.placement ? (
            <span className="tp-place"><span className="small">Direborn finished</span><b>{t.placement}</b></span>
          ) : (
            <span className="tp-record">
              <span className="small">Direborn so far</span>
              <b>{wins}W – {losses}L</b>
              <span className="small">{played.length} of {matches.length} match{matches.length === 1 ? '' : 'es'} played</span>
            </span>
          )}
        </div>
        {admin && (
          <div className="tp-head__admin">
            <label className="tp-status-pick">
              <span>Direborn</span>
              <select value={t.direbornStatus} disabled={savingStatus} onChange={(e) => void setStatus(e.target.value as DirebornStatus)}>
                {DIREBORN.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
            </label>
            <button type="button" className="btn btn--light btn--sm" onClick={() => openAdd(next?.date ?? t.startDate, 'tournament', { tournament: t.name, tournamentId: t.id })}>
              <Icon name="plus" size={14} strokeWidth={2.4} /><span>Add match</span>
            </button>
            <button type="button" className="btn btn--ghost-light btn--sm" onClick={() => openEdit(t)}>Edit tournament</button>
            <button type="button" className="btn btn--ghost-light btn--sm" disabled={deleting} onClick={onDelete}>{deleting ? 'Deleting…' : 'Delete'}</button>
          </div>
        )}
      </section>

      {next && (
        <button type="button" className="tp-next" onClick={() => openEvent(next.event)}>
          <span className="tp-next__label">Next match{next.stage ? ` · ${next.stage}` : ''}</span>
          <span className="tp-next__name">Direborn vs {next.opp}</span>
          <span className="tp-next__meta">
            {parseDay(next.date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
            {next.time === 'TBD' ? ' · time TBD' : ` · ${next.time} WIB · ${sgt(next.time)} SGT`}{next.format ? ` · ${next.format}` : ''}
          </span>
          {next.time !== 'TBD' && <span className="tp-next__count">{countdown(startISO(next.event), now)}</span>}
        </button>
      )}

      {stages.length ? (
        <div className="tp-stages">
          {stages.map((g) => (
            <section key={g.stage} className="tp-stage">
              <h2 className="tp-stage__title">
                {g.stage}
                <span className="tp-stage__count">{g.matches.filter((m) => m.w !== null).length}/{g.matches.length}</span>
              </h2>
              <ul className="rows rows--boxed">
                {g.matches.map((m) => {
                  const d = parseDay(m.date)
                  const isNext = m === next
                  return (
                    <li key={m.key}>
                      <button type="button" className={`row tp-match${isNext ? ' is-next' : ''}`} onClick={() => openEvent(m.event)}>
                        <span className={`daybox${m.date === today ? ' is-today' : ''}`}>
                          <span className="daybox__dow">{m.date === today ? 'Today' : d.toLocaleDateString('en-GB', { weekday: 'short' })}</span>
                          <span className="daybox__num">{d.getDate()}</span>
                          <span className="daybox__dow">{d.toLocaleDateString('en-GB', { month: 'short' })}</span>
                        </span>
                        <span className="row__main">
                          <span className="row__name">vs {m.opp}</span>
                          <span className="small muted">
                            {[m.time === 'TBD' ? 'Time TBD' : `${m.time} WIB · ${sgt(m.time)} SGT`, m.format].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                        {m.w !== null ? (
                          <span className={`tp-score is-${tone(m)}`}>
                            <span className="tp-score__wl">{m.won === null ? 'Draw' : m.won ? 'Win' : 'Loss'}</span>
                            <b>{m.w}–{m.l}</b>
                          </span>
                        ) : isNext ? (
                          <span className="badge badge--type-tournament">Next</span>
                        ) : (
                          <span className="small muted">Not played</span>
                        )}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <div className="card">
          <p className="muted">No Direborn matches added yet.{admin ? ' Use “Add match” above to add them.' : ' They’ll appear here once the schedule is out.'}</p>
        </div>
      )}

      {t.notes && (
        <section className="card">
          <h2 className="section__label">Notes</h2>
          <p className="tp-notes">{t.notes}</p>
        </section>
      )}
    </>
  )
}
