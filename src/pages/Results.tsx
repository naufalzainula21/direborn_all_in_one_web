import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BackHome } from '../components/BackHome'
import { useEvents } from '../data/events'
import { dayMonth, outcomeLabel, outcomeTone, resultGroups, resultRows, scoreText } from '../lib/board'

/** Official results by tournament: pick a tournament at the top, tap a match for its games. */
export function Results({ now }: { now: Date }) {
  const { events, series, openEvent } = useEvents()
  const rows = resultRows(events, series, now)
  const scored = rows.filter((r) => r.won !== null)
  const groups = resultGroups(rows)
  const wins = scored.filter((r) => r.won).length
  const latest = rows.find((r) => !(r.won === null && r.w === 0 && r.l === 0))
  const titles = groups.filter((g) => g.place === '1st')
  // Selected tournament lives in the URL (?t=...), so a link opens the same one.
  const [params, setParams] = useSearchParams()
  const withRows = groups.filter((g) => g.rows.length > 0)
  const picked = groups.find((g) => g.key === params.get('t')) ?? withRows[0] ?? groups[0]
  const pick = (key: string) => setParams((p) => { p.set('t', key); return p }, { replace: true })
  const record = (g: (typeof groups)[number]) => {
    const done = g.rows.filter((r) => r.won !== null)
    const w = done.filter((r) => r.won).length
    return done.length ? `${w}–${done.length - w} in series` : 'No match data'
  }
  const shown = picked ? [picked] : []
  // On phones the picker is one swipeable row: keep the chosen tournament in view.
  const pickRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = pickRef.current
    const el = row?.querySelector<HTMLElement>('.is-active')
    if (row && el && row.scrollWidth > row.clientWidth) row.scrollLeft = el.offsetLeft - row.offsetLeft - (row.clientWidth - el.clientWidth) / 2
  }, [picked?.key])

  return (
    <>
      <div className="page-top">
        <BackHome />
        <h1 className="page-h1">Results</h1>
        <p className="muted">Pick a tournament, then tap a match for its games: draft, scoreboard and gold graph.</p>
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

      <section className="tour-pick" aria-label="Tournaments">
        <h2 className="tour-pick__title">Tournaments</h2>
        <div className="tour-pick__grid" ref={pickRef}>
          {groups.map((g) => (
            <button key={g.key} type="button" aria-pressed={g.key === picked?.key}
              className={`tour-pick__btn${g.key === picked?.key ? ' is-active' : ''}${g.rows.length === 0 ? ' is-empty' : ''}`}
              onClick={() => pick(g.key)}>
              <span className="tour-pick__name">{g.name}</span>
              <span className="tour-pick__meta">
                <span className="small muted">{[g.dates, record(g)].filter(Boolean).join(' · ')}</span>
                {g.place && <span className={`badge badge--${g.tone ?? 'neutral'}`}>{g.place === 'Out' ? 'Eliminated' : g.place}</span>}
              </span>
            </button>
          ))}
        </div>
      </section>

      {shown.map((g) => (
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
