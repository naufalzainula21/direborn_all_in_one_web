import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { useEvents } from '../data/events'
import { useTournamentStore } from '../data/tournamentStore'
import { tournamentOf } from '../lib/tournaments'
import type { CalendarEvent } from '../data/types'
import { DIREBORN_LABEL } from '../data/upcoming'
import { dayMonth, outcomeTone, resultRows, scoreText, upcomingEvents, type ResultRow } from '../lib/board'
import { direbornPath } from '../lib/circuit'
import { parseDay, todayISO } from '../lib/format'
import { startISO } from '../lib/schedule'

const TYPE_LABEL: Record<CalendarEvent['type'], string> = { tournament: 'Match', scrim: 'Scrim', practice: 'Practice', other: 'Team event' }
const shortName = (n: string) => n.replace('World Series SEA · ', '').replace(' · SEA qualifiers', ' qualifier')
const formatOf = (e: CalendarEvent) => /\bBo\d\b/.exec(e.detail)?.[0]
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
/** WIB → SGT is one hour later. */
const sgt = (time: string) => { const [h, m] = time.split(':').map(Number); return `${String((h + 1) % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}` }
const longDate = (iso: string) => parseDay(iso).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })

/** Days / hours / minutes until start; null once it has started. */
function countdownParts(startIso: string, now: Date): [number, number, number] | null {
  const ms = new Date(startIso).getTime() - now.getTime()
  if (ms <= 0) return null
  const mins = Math.floor(ms / 60000)
  return [Math.floor(mins / 1440), Math.floor((mins % 1440) / 60), mins % 60]
}

/** Visitor home: the next match up front, then what's coming, recent results and the road ahead. */
export function Home({ now }: { now: Date }) {
  const { events, series, openEvent } = useEvents()
  const today = todayISO(now)
  const results = resultRows(events, series, now).filter((r) => !(r.won === null && r.w === 0 && r.l === 0))
  const upcoming = upcomingEvents(events, series, now)
  const nextMatch = upcoming.find((e) => e.type === 'tournament')
  const later = upcoming.filter((e) => e !== nextMatch).slice(0, 5)
  const path = direbornPath(today).slice(0, 3)
  const form = results.slice(0, 5)
  const decided = results.slice(0, 10).filter((r) => r.won !== null)
  const wins = decided.filter((r) => r.won).length

  return (
    <>
      {nextMatch ? <NextMatchHero e={nextMatch} now={now} onOpen={openEvent} /> : results[0] ? <ResultHero r={results[0]} onOpen={openEvent} /> : <EmptyHero />}

      <div className="home-stats">
        <div className="home-stat">
          <span className="home-stat__label">Form · last 5</span>
          <span className="form-pills">
            {form.length ? form.map((r) => (
              <span key={r.key} className={`form-pill is-${outcomeTone(r.won)}`} title={`vs ${r.opp} · ${scoreText(r)}`}>
                {r.won === null ? 'D' : r.won ? 'W' : 'L'}
              </span>
            )) : <span className="muted small">No results yet</span>}
          </span>
        </div>
        <div className="home-stat">
          <span className="home-stat__label">Last 10 series</span>
          <span className="home-stat__value">{wins}<span className="muted">W</span> – {decided.length - wins}<span className="muted">L</span></span>
        </div>
        <div className="home-stat">
          <span className="home-stat__label">Latest title</span>
          <span className="home-stat__value home-stat__value--sm">EPL SEA S19 <span className="badge badge--gold-fill">Champions</span></span>
        </div>
      </div>

      <div className="home-grid">
        <section className="card home-card">
          <header className="home-card__head">
            <h2 className="home-card__title"><Icon name="calendar" size={18} />Coming up</h2>
            <Link to="/schedule" className="text-link small">Full schedule →</Link>
          </header>
          {later.length ? (
            <ul className="rows">
              {later.map((e) => {
                const d = parseDay(e.date)
                return (
                  <li key={e.id}>
                    <button type="button" className="row row--tight" onClick={() => openEvent(e)}>
                      <span className={`daybox daybox--sm${e.date === today ? ' is-today' : ''}`}>
                        <span className="daybox__dow">{e.date === today ? 'Today' : d.toLocaleDateString('en-GB', { weekday: 'short' })}</span>
                        <span className="daybox__num">{d.getDate()}</span>
                      </span>
                      <span className="row__main">
                        <span className="row__name">{e.type === 'tournament' && e.opponent ? `vs ${e.opponent}` : e.title}</span>
                        <span className="small muted">
                          {[e.type === 'tournament' && e.opponent ? e.title : null, dayMonth(e.date), e.time === 'TBD' ? 'time TBD' : `${e.time} WIB`].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <span className={`badge badge--type-${e.type}`}>{TYPE_LABEL[e.type]}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : <p className="muted small home-card__empty">Nothing else scheduled yet.</p>}
        </section>

        <section className="card home-card">
          <header className="home-card__head">
            <h2 className="home-card__title"><Icon name="trophy" size={18} />Latest results</h2>
            <Link to="/results" className="text-link small">All results →</Link>
          </header>
          {results.length ? (
            <ul className="rows">
              {results.slice(0, 5).map((r) => (
                <li key={r.key}>
                  <button type="button" className="row row--tight" onClick={() => openEvent(r.event)}>
                    <span className={`result-dot is-${outcomeTone(r.won)}`}>{r.won === null ? 'D' : r.won ? 'W' : 'L'}</span>
                    <span className="row__main">
                      <span className="row__name">vs {r.opp}</span>
                      <span className="small muted">{[r.tournament, r.stage, dayMonth(r.date)].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className={`home-score is-${outcomeTone(r.won)}`}>{scoreText(r)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="muted small home-card__empty">No results yet.</p>}
        </section>
      </div>

      {path.length > 0 && (
        <section className="section">
          <div className="home-card__head">
            <h2 className="section__label">Road ahead · Dota 2 Pro Circuit</h2>
            <Link to="/circuit" className="text-link small">2026–27 season →</Link>
          </div>
          <ol className="road">
            {path.map((e, i) => (
              <li key={e.id} className={`road__step${i === 0 ? ' is-next' : ''}`}>
                <span className="road__num">{i + 1}</span>
                <span className="road__body">
                  <span className="small road__status">{DIREBORN_LABEL[e.direborn]}</span>
                  <span className="road__name">{shortName(e.name)}</span>
                  <span className="small muted">{e.dates}{e.prize && !['TBA', '—', '-'].includes(e.prize) ? ` · ${e.prize}` : ''}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  )
}

function Matchup({ opp, oppScore, ourScore }: { opp: string; ourScore?: string; oppScore?: string }) {
  return (
    <div className="matchup">
      <span className="matchup__team">
        <img src="/logo.png" alt="" className="matchup__logo" />
        <span className="matchup__name">Direborn</span>
      </span>
      {ourScore != null ? (
        <span className="matchup__score">{ourScore}<span className="matchup__dash">–</span>{oppScore}</span>
      ) : (
        <span className="matchup__vs">VS</span>
      )}
      <span className="matchup__team matchup__team--opp">
        <span className="matchup__badge" aria-hidden="true">{opp === 'TBD' ? '?' : initials(opp)}</span>
        <span className="matchup__name">{opp}</span>
      </span>
    </div>
  )
}

function NextMatchHero({ e, now, onOpen }: { e: CalendarEvent; now: Date; onOpen: (e: CalendarEvent) => void }) {
  const timed = e.time !== 'TBD'
  const parts = timed ? countdownParts(startISO(e), now) : null
  const live = timed && !parts
  const fmt = formatOf(e)
  const { tournaments } = useTournamentStore()
  const tour = tournamentOf(e, tournaments)
  const stage = e.detail.split(' · ').filter((x) => x !== fmt && !/^vs /i.test(x)).map((x) => x.replace(/\s*vs .*$/i, '')).filter(Boolean)[0]
  return (
    <section className="hero-match">
      <img src="/logo.png" alt="" className="hero-match__mark" aria-hidden="true" />
      <div className="hero-match__main">
        <span className="hero-match__eyebrow">
          {live ? <span className="live-dot">Live now</span> : 'Next match'} · {e.title}{stage ? ` · ${stage}` : ''}
        </span>
        <Matchup opp={e.opponent ?? 'TBD'} />
        <span className="hero-match__meta">
          {longDate(e.date)}{timed ? ` · ${e.time} WIB · ${sgt(e.time)} SGT` : ' · time to be confirmed'}{fmt ? ` · ${fmt}` : ''}
        </span>
        <div className="hero-match__actions">
          <button type="button" className="btn btn--light" onClick={() => onOpen(e)}>Match details</button>
          {tour
            ? <Link to={`/tournaments/${tour.id}`} className="btn btn--ghost-light">Tournament schedule</Link>
            : <Link to="/schedule" className="btn btn--ghost-light">Full schedule</Link>}
        </div>
      </div>
      <div className="hero-match__count" aria-label={parts ? `Starts in ${parts[0]} days ${parts[1]} hours ${parts[2]} minutes` : undefined}>
        {parts ? (
          <>
            <span className="hero-match__count-label">Starts in</span>
            <span className="countdown">
              {(['Days', 'Hrs', 'Min'] as const).map((u, i) => (
                <span key={u} className="countdown__cell"><b>{String(parts[i]).padStart(2, '0')}</b><span>{u}</span></span>
              ))}
            </span>
          </>
        ) : live ? (
          <span className="countdown__live">Match in progress</span>
        ) : (
          <span className="countdown__live">Time TBD</span>
        )}
      </div>
    </section>
  )
}

function ResultHero({ r, onOpen }: { r: ResultRow; onOpen: (e: CalendarEvent) => void }) {
  return (
    <section className="hero-match">
      <img src="/logo.png" alt="" className="hero-match__mark" aria-hidden="true" />
      <div className="hero-match__main">
        <span className="hero-match__eyebrow">Latest result · {r.tournament}{r.stage ? ` · ${r.stage}` : ''}</span>
        <Matchup opp={r.opp} ourScore={String(r.w)} oppScore={String(r.l)} />
        <span className="hero-match__meta">{longDate(r.date)} · {r.won === null ? 'Draw' : r.won ? 'Direborn win' : 'Direborn loss'}</span>
        <div className="hero-match__actions">
          <button type="button" className="btn btn--light" onClick={() => onOpen(r.event)}>Match summary</button>
          <Link to="/results" className="btn btn--ghost-light">All results</Link>
        </div>
      </div>
    </section>
  )
}

function EmptyHero() {
  return (
    <section className="hero-match">
      <img src="/logo.png" alt="" className="hero-match__mark" aria-hidden="true" />
      <div className="hero-match__main">
        <span className="hero-match__eyebrow">Dota 2 · Southeast Asia</span>
        <h1 className="hero-match__title">Direborn Esport Division</h1>
        <span className="hero-match__meta">The next match appears here as soon as it’s confirmed.</span>
      </div>
    </section>
  )
}
