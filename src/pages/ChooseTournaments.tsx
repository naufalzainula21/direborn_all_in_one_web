import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { useEvents } from '../data/events'
import { useTournamentStore } from '../data/tournamentStore'
import type { Tournament } from '../data/types'
import { useAuth } from '../lib/auth'
import { parseDay, todayISO } from '../lib/format'
import { attendingStatus, dateRange, isOurs, matchesFor } from '../lib/tournaments'

type Show = 'upcoming' | 'attending' | 'all'

/** Admin: the whole tournament list with an "Attending" switch on each. */
export function ChooseTournaments({ now }: { now: Date }) {
  const { admin } = useAuth()
  const { tournaments, update, openNew, loaded } = useTournamentStore()
  const { allEvents, series } = useEvents()
  const [show, setShow] = useState<Show>('upcoming')
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<Set<string>>(new Set())
  /** Switch positions shown right away, before the save finishes */
  const [pending, setPending] = useState<Record<string, boolean>>({})
  const [error, setError] = useState('')
  const today = todayISO(now)

  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return [...tournaments]
      .filter((t) => (show === 'all' ? true : show === 'attending' ? isOurs(t) : (t.endDate ?? t.startDate) >= today))
      .filter((t) => !q || t.name.toLowerCase().includes(q))
      .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name))
  }, [tournaments, show, query, today])

  const months = useMemo(() => {
    const m = new Map<string, Tournament[]>()
    for (const t of list) { const k = t.startDate.slice(0, 7); m.set(k, [...(m.get(k) ?? []), t]) }
    return [...m]
  }, [list])

  const upcoming = tournaments.filter((t) => (t.endDate ?? t.startDate) >= today)
  const attendingCount = upcoming.filter(isOurs).length

  const toggle = async (t: Tournament, on: boolean) => {
    setError('')
    setBusy((b) => new Set(b).add(t.id))
    setPending((p) => ({ ...p, [t.id]: on }))
    try { await update(t.id, { direbornStatus: attendingStatus(t, on) }) }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not save. Try again.') }
    finally {
      setBusy((b) => { const n = new Set(b); n.delete(t.id); return n })
      setPending((p) => { const n = { ...p }; delete n[t.id]; return n })
    }
  }

  if (!admin) {
    return (
      <>
        <div className="page-top"><Link to="/schedule" className="back-link"><Icon name="chevronLeft" size={16} />Schedule</Link><h1 className="page-h1">Choose tournaments</h1></div>
        <div className="card cal-locked">
          <Icon name="lock" size={22} />
          <div><h2 className="card__title">For the admin and coach</h2><p className="muted small">Sign in to choose which tournaments Direborn attends.</p></div>
          <Link to="/login?next=/tournaments" className="btn btn--primary">Sign in</Link>
        </div>
      </>
    )
  }

  return (
    <>
      <div className="page-top page-top--row">
        <div className="page-top">
          <Link to="/calendar" className="back-link"><Icon name="chevronLeft" size={16} />Team calendar</Link>
          <h1 className="page-h1">Choose tournaments</h1>
          <p className="muted">Switch on the tournaments Direborn attends. They turn red on the team calendar, show on the public site, and appear in Google Calendar as “🏆 Direborn · …”.</p>
        </div>
        <button type="button" className="btn btn--outline" onClick={openNew}><Icon name="plus" size={16} strokeWidth={2.4} /><span>Add tournament</span></button>
      </div>

      <div className="choose-bar">
        <span className="choose-count"><b>{attendingCount}</b> of {upcoming.length} upcoming tournaments attending</span>
        <input type="search" className="choose-search" placeholder="Search tournaments" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search tournaments" />
        <div className="segmented" role="radiogroup" aria-label="Show">
          {([['upcoming', 'Upcoming'], ['attending', 'Attending'], ['all', 'All']] as const).map(([k, label]) => (
            <button key={k} type="button" role="radio" aria-checked={show === k} className={`segmented__btn${show === k ? ' is-active' : ''}`} onClick={() => setShow(k)}>{label}</button>
          ))}
        </div>
      </div>
      {error && <p className="notice" role="alert">{error}</p>}

      {!loaded ? <div className="card"><p className="muted">Loading…</p></div>
        : months.length === 0 ? <div className="card"><p className="muted">{show === 'attending' ? 'No tournaments switched on yet.' : 'No tournaments match.'}</p></div>
          : months.map(([m, ts]) => (
            <section key={m} className="section">
              <h2 className="section__label">{parseDay(`${m}-01`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h2>
              <ul className="rows rows--boxed">
                {ts.map((t) => {
                  const on = pending[t.id] ?? isOurs(t)
                  const n = matchesFor(t, allEvents, series).length
                  const past = (t.endDate ?? t.startDate) < today
                  return (
                    <li key={t.id} className={`choose-row${on ? ' is-on' : ''}${past ? ' is-past' : ''}`}>
                      <label className="choose-switch">
                        <input type="checkbox" role="switch" checked={on} onChange={(e) => void toggle(t, e.target.checked)}
                          aria-label={`Direborn attends ${t.name}`} />
                        <span className="choose-switch__track" aria-hidden="true"><span className="choose-switch__thumb" /></span>
                      </label>
                      <Link to={`/tournaments/${t.id}`} className="choose-row__main">
                        <span className="row__name">{on ? '🏆 ' : ''}{t.name}</span>
                        <span className="small muted">{dateRange(t)}{n ? ` · ${n} Direborn match${n === 1 ? '' : 'es'}` : ''}{past ? ' · finished' : ''}</span>
                      </Link>
                      <span className={`choose-row__state${on ? ' is-on' : ''}`}>{busy.has(t.id) ? 'Saving…' : on ? 'Attending' : ''}</span>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
    </>
  )
}
