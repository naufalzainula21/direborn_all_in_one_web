import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { useEvents } from '../data/events'
import { DIREBORN_LABEL } from '../data/upcoming'
import { dayMonth, outcomeTone, resultRows, scoreText, upcomingEvents } from '../lib/board'
import { circuitAhead, direbornPath } from '../lib/circuit'
import { countdown, parseDay, todayISO } from '../lib/format'
import { startISO } from '../lib/schedule'

const shortName = (n: string) => n.replace('World Series SEA · ', '').replace(' · SEA qualifiers', ' qualifier')
const when = (iso: string, time: string) =>
  `${parseDay(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}${time === 'TBD' ? ' · time TBD' : ` · ${time} WIB`}`

/** Visitor home: three doors into the app, each with a short preview. */
export function Home({ now }: { now: Date }) {
  const { events, series } = useEvents()
  const today = todayISO(now)
  const results = resultRows(events, series, now).filter((r) => !(r.won === null && r.w === 0 && r.l === 0))
  const latest = results[0]
  const next = upcomingEvents(events, series, now)
  const nextMatch = next[0]
  const path = direbornPath(today)
  const ahead = circuitAhead(today)

  return (
    <>
      <div className="intro">
        <span className="eyebrow">Dota 2 · Southeast Asia</span>
        <h1 className="intro__title">Direborn team hub</h1>
        <p className="muted intro__lead">Results, upcoming matches and the pro circuit, in one place. Pick a section to see the details.</p>
      </div>

      <div className="doors">
        <Link to="/results" className="door">
          <span className="door__head">
            <span className="door__icon door__icon--red"><Icon name="trophy" size={22} /></span>
            <span className="door__title">Results</span>
            <Icon name="chevronRight" size={20} className="door__go" />
          </span>
          {latest ? (
            <span className="door__feature">
              <span className="small muted">Latest · {latest.tournament} · {dayMonth(latest.date)}</span>
              <span className="door__feature-row">
                <span className="door__feature-name">vs {latest.opp}</span>
                <span className={`door__score is-${outcomeTone(latest.won)}`}>{scoreText(latest)}</span>
              </span>
              {latest.stage && <span className="small muted">{latest.stage}</span>}
            </span>
          ) : <span className="door__feature"><span className="muted">No results yet.</span></span>}
          <span className="door__list">
            {results.slice(1, 4).map((r) => (
              <span key={r.key} className="door__line">
                <span>vs {r.opp} <span className="muted">· {dayMonth(r.date)}</span></span>
                <span className={`door__mini is-${outcomeTone(r.won)}`}>{scoreText(r)}</span>
              </span>
            ))}
          </span>
          <span className="door__more">All results by tournament</span>
        </Link>

        <Link to="/schedule" className="door">
          <span className="door__head">
            <span className="door__icon door__icon--dark"><Icon name="calendar" size={22} /></span>
            <span className="door__title">Schedule</span>
            <Icon name="chevronRight" size={20} className="door__go" />
          </span>
          {nextMatch ? (
            <span className="door__feature door__feature--maroon">
              <span className="small">Next · {nextMatch.type === 'tournament' ? nextMatch.title : 'Team event'}</span>
              <span className="door__feature-big">{nextMatch.type === 'tournament' && nextMatch.opponent ? `vs ${nextMatch.opponent}` : nextMatch.title}</span>
              <span className="small">{when(nextMatch.date, nextMatch.time)}{nextMatch.time !== 'TBD' ? ` · ${countdown(startISO(nextMatch), now)}` : ''}</span>
            </span>
          ) : (
            <span className="door__feature">
              <span className="door__feature-name">No match scheduled yet</span>
              <span className="small muted">New matches appear here as soon as they’re confirmed.</span>
            </span>
          )}
          <span className="door__list">
            {next.slice(1, 4).map((e) => (
              <span key={e.id} className="door__line">
                <span>{e.type === 'tournament' && e.opponent ? `vs ${e.opponent}` : e.title}</span>
                <span className="muted">{dayMonth(e.date)}</span>
              </span>
            ))}
            {next.length <= 1 && path.slice(0, 2).map((e) => (
              <span key={e.id} className="door__line">
                <span>{shortName(e.name)} <span className="muted">· expected</span></span>
                <span className="muted">{e.month}</span>
              </span>
            ))}
          </span>
          <span className="door__more">Full match schedule</span>
        </Link>

        <Link to="/circuit" className="door">
          <span className="door__head">
            <span className="door__icon door__icon--gold"><Icon name="globe" size={22} /></span>
            <span className="door__title">Dota 2 Pro Circuit</span>
            <Icon name="chevronRight" size={20} className="door__go" />
          </span>
          {path[0] ? (
            <span className="door__feature door__feature--gold">
              <span className="small">Direborn’s path · {DIREBORN_LABEL[path[0].direborn]}</span>
              <span className="door__feature-big">{shortName(path[0].name)}</span>
              <span className="small">{path[0].dates}{path[0].prize !== 'TBA' ? ` · ${path[0].prize}` : ''}</span>
            </span>
          ) : <span className="door__feature"><span className="muted">Nothing on the path right now.</span></span>}
          <span className="door__list">
            {ahead.filter((e) => e.start).slice(0, 3).map((e) => (
              <span key={e.id} className="door__line">
                <span>{shortName(e.name)}</span>
                <span className="muted">{dayMonth(e.start!)}</span>
              </span>
            ))}
          </span>
          <span className="door__more">2026–27 season calendar</span>
        </Link>
      </div>
    </>
  )
}
