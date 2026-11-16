import { BackHome } from '../components/BackHome'
import { useEvents } from '../data/events'
import { dayMonth, outcomeLabel, outcomeTone, resultGroups, resultRows, scoreText } from '../lib/board'

/** Every official result, grouped by tournament. Tap a match for its summary. */
export function Results({ now }: { now: Date }) {
  const { events, series, openEvent } = useEvents()
  const rows = resultRows(events, series, now)
  const scored = rows.filter((r) => r.won !== null)
  const groups = resultGroups(rows)
  const wins = scored.filter((r) => r.won).length
  const latest = rows.find((r) => !(r.won === null && r.w === 0 && r.l === 0))
  const titles = groups.filter((g) => g.place === '1st')

  return (
    <>
      <div className="page-top">
        <BackHome />
        <h1 className="page-h1">Results</h1>
        <p className="muted">Official matches, newest first, grouped by tournament. Tap a match for the game-by-game summary.</p>
      </div>

      <div className="stats">
        <div className="stat"><span className="stat__label">Series record</span>
          <span className="stat__value"><span className="t-win">{wins}W</span> <span className="t-loss">{scored.length - wins}L</span></span>
          <span className="stat__detail">{scored.length} series with match data</span></div>
        <div className="stat"><span className="stat__label">Titles</span>
          <span className="stat__value">{titles.length}</span>
          <span className="stat__detail">{titles.map((t) => t.name.split(' · ').pop()).join(' · ') || 'None yet'}</span></div>
        <div className="stat"><span className="stat__label">Last match</span>
          <span className="stat__value stat__value--sm">{latest ? `${scoreText(latest)} vs ${latest.opp}` : '—'}</span>
          <span className="stat__detail">{latest ? `${latest.tournament} · ${dayMonth(latest.date)}` : ''}</span></div>
      </div>

      {groups.map((g) => (
        <section key={g.key} className="group" aria-label={g.name}>
          <div className="group__head">
            <div className="group__text">
              <h2 className="group__title">{g.name}</h2>
              {(g.dates || g.info) && <span className="small muted">{[g.dates, g.info].filter(Boolean).join(' · ')}</span>}
            </div>
            {g.place && <span className={`badge badge--${g.tone ?? 'neutral'}`}>{g.place === 'Out' ? 'Eliminated' : g.place}</span>}
          </div>
          {g.rows.length === 0 ? (
            <p className="group__empty muted small">Match-by-match results aren’t available for this tournament.</p>
          ) : (
            <ul className="rows">
              {g.rows.map((r) => (
                <li key={r.key}>
                  <button type="button" className="row" onClick={() => openEvent(r.event)}>
                    <span className="row__date">{dayMonth(r.date)}</span>
                    <span className="row__main">
                      <span className="row__name">vs {r.opp}</span>
                      {r.stage && <span className="small muted">{r.stage}</span>}
                    </span>
                    <span className="row__score">{scoreText(r)}</span>
                    <span className={`badge badge--${outcomeTone(r.won)} row__tag`}>{outcomeLabel(r)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  )
}
