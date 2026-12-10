import { Fragment, useEffect, useMemo, useState } from 'react'
import { BackHome } from '../components/BackHome'

// Test page (10 Dec 2026): hero and team stats for one tournament, from OpenDota match data.
// The data file is built offline (python scripts) and served from public/data/stats/.

interface PosRow { pos: number; games: number; wins: number }
interface HeroRow {
  id: number; name: string; attr: string; sheet: number | null
  picks: number; wins: number; bans: number
  radPicks?: number; radWins?: number; direPicks?: number; direWins?: number
  firstPicks?: number; firstBans?: number; pos?: PosRow[]
  kda?: [number, number, number]; gpm?: number; xpm?: number; teams?: [string, number][]
}
interface TeamRow {
  name: string; games: number; wins: number; radGames: number; radWins: number; avgDur: number
  heroes: { id: number; games: number; wins: number }[]; bans: [number, number][]
}
interface PairRow { a: number; b: number; games: number; wins: number }
interface MatchRow { id: number; t: number; dur: number; r: string; d: string; rw: boolean; rs: number; ds: number; rh: number[]; dh: number[] }
interface StatsFile {
  league: { id: number; name: string; tier: string }
  source: string; builtAt: string; patch: number
  games: number; first: number; last: number; radiantWins: number; avgDur: number
  heroes: HeroRow[]; teams: TeamRow[]; pairs: PairRow[]; matchups: PairRow[]; matches: MatchRow[]
}

const DATA_URL = '/data/stats/dreamleague-s30.json'
const SHEET = { url: '/draft/assets/portraits.webp', cols: 12, rows: 11 }
const ATTRS: Record<string, string> = { str: 'Strength', agi: 'Agility', int: 'Intelligence', all: 'Universal' }
const POS = ['', 'Pos 1', 'Pos 2', 'Pos 3', 'Pos 4', 'Pos 5']
const LOW = 5 // fewer games than this: win rate shown greyed out

const pct = (w: number, g: number) => (g ? Math.round((100 * w) / g) : 0)
const mins = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const day = (t: number) => new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' })

function Portrait({ hero, w = 56 }: { hero?: HeroRow; w?: number }) {
  const h = Math.round((w * 9) / 16)
  if (!hero) return <span className="hp" style={{ width: w, height: h }} />
  if (hero.sheet == null) {
    return <span className="hp hp--letter" style={{ width: w, height: h }} title={hero.name}>{hero.name.slice(0, 2)}</span>
  }
  const col = hero.sheet % SHEET.cols
  const row = Math.floor(hero.sheet / SHEET.cols)
  return (
    <span className="hp" title={hero.name} style={{
      width: w, height: h,
      backgroundImage: `url(${SHEET.url})`,
      backgroundSize: `${SHEET.cols * 100}% ${SHEET.rows * 100}%`,
      backgroundPosition: `${(col / (SHEET.cols - 1)) * 100}% ${(row / (SHEET.rows - 1)) * 100}%`,
    }} />
  )
}

function WinRate({ wins, games }: { wins: number; games: number }) {
  if (!games) return <span className="muted">–</span>
  const v = pct(wins, games)
  const tone = games < LOW ? 'low' : v >= 55 ? 'up' : v <= 45 ? 'down' : 'mid'
  return (
    <span className={`wr wr--${tone}`} title={`${wins} wins in ${games} games`}>
      <span className="wr__num">{v}%</span>
      <span className="wr__bar"><span style={{ width: `${v}%` }} /></span>
    </span>
  )
}

type SortKey = 'name' | 'picks' | 'wr' | 'bans' | 'contest' | 'first' | 'gpm'
type Tab = 'heroes' | 'teams' | 'matches'

export function Stats() {
  const [data, setData] = useState<StatsFile | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<Tab>('heroes')
  const [q, setQ] = useState('')
  const [attr, setAttr] = useState('')
  const [pos, setPos] = useState(0)
  const [minGames, setMinGames] = useState(0)
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'contest', desc: true })
  const [open, setOpen] = useState<number | null>(null)

  useEffect(() => {
    fetch(DATA_URL).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setData).catch(() => setError('Couldn’t load the stats file.'))
  }, [])

  const byId = useMemo(() => new Map((data?.heroes ?? []).map((h) => [h.id, h])), [data])

  const rows = useMemo(() => {
    if (!data) return []
    const n = data.games
    const val = (h: HeroRow): number | string => {
      switch (sort.key) {
        case 'name': return h.name
        case 'picks': return h.picks
        case 'wr': return h.picks >= Math.max(LOW, minGames) ? h.wins / h.picks : -1
        case 'bans': return h.bans
        case 'contest': return (h.picks + h.bans) / n
        case 'first': return (h.firstPicks ?? 0) + (h.firstBans ?? 0) / 100
        case 'gpm': return h.gpm ?? 0
      }
    }
    const needle = q.trim().toLowerCase()
    return data.heroes
      .filter((h) => (!needle || h.name.toLowerCase().includes(needle)) && (!attr || h.attr === attr))
      .filter((h) => h.picks >= minGames && (minGames > 0 || h.picks + h.bans > 0))
      .filter((h) => !pos || (h.pos ?? []).some((p) => p.pos === pos && p.games >= Math.max(1, h.picks * 0.25)))
      .sort((a, b) => {
        const x = val(a), y = val(b)
        const c = typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number)
        return (sort.desc ? -c : c) || b.picks - a.picks
      })
  }, [data, q, attr, pos, minGames, sort])

  if (error) return <div className="page-top"><BackHome /><h1 className="page-h1">Hero stats</h1><p className="muted">{error}</p></div>
  if (!data) return <div className="page-top"><BackHome /><h1 className="page-h1">Hero stats</h1><p className="muted">Loading…</p></div>

  const n = data.games
  const contested = data.heroes.filter((h) => h.picks + h.bans > 0).length
  const th = (key: SortKey, label: string, title?: string) => (
    <th aria-sort={sort.key === key ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
      <button type="button" className={`th-sort${sort.key === key ? ' is-on' : ''}`} title={title}
        onClick={() => setSort((s) => ({ key, desc: s.key === key ? !s.desc : key !== 'name' }))}>
        {label}{sort.key === key ? (sort.desc ? ' ▾' : ' ▴') : ''}
      </button>
    </th>
  )

  return (
    <>
      <div className="page-top">
        <BackHome />
        <span className="eyebrow">Test · data from {data.source}</span>
        <h1 className="page-h1">{data.league.name}</h1>
        <p className="muted">
          Every game of the tournament so far ({day(data.first)} – {day(data.last)}), all picks, bans and results.
          Win rates from fewer than {LOW} games are greyed out.
        </p>
      </div>

      <div className="stats">
        <div className="stat"><span className="stat__label">Games</span><span className="stat__value">{n}</span>
          <span className="stat__detail">{data.teams.length} teams</span></div>
        <div className="stat"><span className="stat__label">Radiant win rate</span><span className="stat__value">{pct(data.radiantWins, n)}%</span>
          <span className="stat__detail">{data.radiantWins} Radiant · {n - data.radiantWins} Dire</span></div>
        <div className="stat"><span className="stat__label">Average game</span><span className="stat__value">{mins(data.avgDur)}</span>
          <span className="stat__detail">minutes</span></div>
        <div className="stat"><span className="stat__label">Heroes picked or banned</span><span className="stat__value">{contested}</span>
          <span className="stat__detail">of {data.heroes.length} · {data.heroes.length - contested} never touched</span></div>
      </div>

      <div className="segmented stats-tabs" role="tablist">
        {(['heroes', 'teams', 'matches'] as Tab[]).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t}
            className={`segmented__btn${tab === t ? ' is-active' : ''}`} onClick={() => setTab(t)}>
            {t === 'heroes' ? 'Heroes' : t === 'teams' ? 'Teams' : 'Matches'}
          </button>
        ))}
      </div>

      {tab === 'heroes' && (
        <section className="sbox">
          <div className="sfilters">
            <input type="search" placeholder="Search heroes" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search heroes" />
            <select value={attr} onChange={(e) => setAttr(e.target.value)} aria-label="Attribute">
              <option value="">All attributes</option>
              {Object.entries(ATTRS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select value={pos} onChange={(e) => setPos(Number(e.target.value))} aria-label="Position">
              <option value={0}>Any position</option>
              {[1, 2, 3, 4, 5].map((p) => <option key={p} value={p}>{POS[p]}</option>)}
            </select>
            <div className="segmented" aria-label="Minimum games">
              {[0, 5, 15].map((m) => (
                <button key={m} type="button" className={`segmented__btn${minGames === m ? ' is-active' : ''}`} onClick={() => setMinGames(m)}>
                  {m ? `${m}+ games` : 'All'}
                </button>
              ))}
            </div>
          </div>

          <div className="ttable-wrap scroll-x">
            <table className="ttable stable">
              <thead>
                <tr>
                  {th('name', 'Hero')}
                  {th('picks', 'Picks')}
                  {th('wr', 'Win rate')}
                  {th('bans', 'Bans')}
                  {th('contest', 'Contest', 'Picked or banned, share of all games')}
                  <th>Radiant / Dire</th>
                  <th>Main role</th>
                  {th('first', 'First pick', 'Times it was the first pick of the draft')}
                  <th>KDA</th>
                  {th('gpm', 'GPM')}
                </tr>
              </thead>
              <tbody>
                {rows.map((h) => {
                  const main = h.pos?.[0]
                  const isOpen = open === h.id
                  return (
                    <Fragment key={h.id}>
                      <tr className={`srow${isOpen ? ' is-open' : ''}`} onClick={() => setOpen(isOpen ? null : h.id)}>
                        <td><span className="shero"><Portrait hero={h} /><span>{h.name}</span></span></td>
                        <td className="num">{h.picks}</td>
                        <td><WinRate wins={h.wins} games={h.picks} /></td>
                        <td className="num">{h.bans}</td>
                        <td className="num">{pct(h.picks + h.bans, n)}%</td>
                        <td className="num small">
                          {h.radPicks ? `${pct(h.radWins ?? 0, h.radPicks)}%` : '–'} <span className="muted">/</span> {h.direPicks ? `${pct(h.direWins ?? 0, h.direPicks)}%` : '–'}
                        </td>
                        <td className="small">{main ? <>{POS[main.pos]} <span className="muted">({pct(main.games, h.picks)}%)</span></> : '–'}</td>
                        <td className="num">{h.firstPicks || '–'}</td>
                        <td className="num small">{h.kda ? h.kda.join(' / ') : '–'}</td>
                        <td className="num">{h.gpm ?? '–'}</td>
                      </tr>
                      {isOpen && (
                        <tr className="sdetail"><td colSpan={10}><HeroDetail hero={h} data={data} byId={byId} /></td></tr>
                      )}
                    </Fragment>
                  )
                })}
                {rows.length === 0 && <tr><td colSpan={10} className="muted">No heroes match these filters.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="small muted">Tap a hero for roles, best partners, matchups and the teams that played it.</p>
        </section>
      )}

      {tab === 'teams' && (
        <section className="sbox">
          <div className="ttable-wrap scroll-x">
            <table className="ttable stable">
              <thead><tr><th>Team</th><th>Games</th><th>W – L</th><th>Win rate</th><th>Radiant</th><th>Avg game</th><th>Most played heroes</th><th>They ban most</th></tr></thead>
              <tbody>
                {data.teams.map((t) => (
                  <tr key={t.name}>
                    <td><strong>{t.name}</strong></td>
                    <td className="num">{t.games}</td>
                    <td className="num">{t.wins} – {t.games - t.wins}</td>
                    <td><WinRate wins={t.wins} games={t.games} /></td>
                    <td className="num small">{t.radGames ? `${t.radWins}–${t.radGames - t.radWins}` : '–'}</td>
                    <td className="num small">{mins(t.avgDur)}</td>
                    <td>
                      <span className="hrow hrow--nowrap">
                        {t.heroes.slice(0, 5).map((x) => (
                          <span key={x.id} className="hchip" title={`${byId.get(x.id)?.name}: ${x.wins}–${x.games - x.wins}`}>
                            <Portrait hero={byId.get(x.id)} w={44} /><span className="small">{x.games}×</span>
                          </span>
                        ))}
                      </span>
                    </td>
                    <td>
                      <span className="hrow hrow--nowrap">
                        {t.bans.slice(0, 3).map(([id, c]) => (
                          <span key={id} className="hchip" title={`${byId.get(id)?.name}: banned ${c}×`}>
                            <Portrait hero={byId.get(id)} w={44} /><span className="small">{c}×</span>
                          </span>
                        ))}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'matches' && (
        <section className="sbox">
          <ul className="mlist">
            {[...data.matches].reverse().map((m) => (
              <li key={m.id} className="mrow">
                <span className="mrow__meta small muted">{day(m.t)}<br />{mins(m.dur)}</span>
                <span className={`mrow__side${m.rw ? ' is-win' : ''}`}>
                  <span className="mrow__team">{m.r}<span className="small muted"> Radiant</span></span>
                  <span className="hrow">{m.rh.map((id) => <Portrait key={id} hero={byId.get(id)} w={44} />)}</span>
                </span>
                <span className="mrow__score">{m.rs} – {m.ds}</span>
                <span className={`mrow__side mrow__side--r${!m.rw ? ' is-win' : ''}`}>
                  <span className="mrow__team">{m.d}<span className="small muted"> Dire</span></span>
                  <span className="hrow">{m.dh.map((id) => <Portrait key={id} hero={byId.get(id)} w={44} />)}</span>
                </span>
                <a className="small mrow__link" href={`https://www.opendota.com/matches/${m.id}`} target="_blank" rel="noreferrer">Details</a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="small muted">
        Source: OpenDota (league {data.league.id}, patch id {data.patch}). Built {new Date(data.builtAt).toLocaleString('en-GB', { timeZone: 'Asia/Jakarta' })} WIB.
        Positions are OpenDota’s estimates.
      </p>
    </>
  )
}

function HeroDetail({ hero, data, byId }: { hero: HeroRow; data: StatsFile; byId: Map<number, HeroRow> }) {
  const partners = data.pairs
    .filter((p) => p.a === hero.id || p.b === hero.id)
    .map((p) => ({ id: p.a === hero.id ? p.b : p.a, games: p.games, wins: p.wins }))
    .sort((x, y) => y.games - x.games || y.wins - x.wins).slice(0, 6)
  const vs = data.matchups.filter((m) => m.a === hero.id)
  const edge = (m: PairRow) => 2 * m.wins - m.games // wins minus losses
  const good = [...vs].sort((x, y) => edge(y) - edge(x) || y.games - x.games).filter((m) => m.wins / m.games > 0.5).slice(0, 5)
  const bad = [...vs].sort((x, y) => edge(x) - edge(y) || y.games - x.games).filter((m) => m.wins / m.games < 0.5).slice(0, 5)
  const list = (items: { id: number; games: number; wins: number }[], empty: string) => (
    items.length === 0 ? <p className="small muted">{empty}</p> : (
      <ul className="dlist">
        {items.map((x) => (
          <li key={x.id}><Portrait hero={byId.get(x.id)} w={44} /><span className="dlist__name">{byId.get(x.id)?.name}</span><WinRate wins={x.wins} games={x.games} /><span className="small muted">{x.games} g</span></li>
        ))}
      </ul>
    ))
  const vsItems = (m: PairRow[]) => m.map((x) => ({ id: x.b, games: x.games, wins: x.wins }))
  return (
    <div className="hdetail">
      <div className="hdetail__col">
        <h3 className="hdetail__h">Roles</h3>
        {hero.pos?.length ? (
          <ul className="dlist">
            {hero.pos.map((p) => <li key={p.pos}><span className="dlist__name">{POS[p.pos]}</span><WinRate wins={p.wins} games={p.games} /><span className="small muted">{p.games} g</span></li>)}
          </ul>
        ) : <p className="small muted">Not picked.</p>}
        <h3 className="hdetail__h">Teams that played it</h3>
        <p className="small">{hero.teams?.length ? hero.teams.map(([t, c]) => `${t} (${c})`).join(' · ') : '–'}</p>
        <p className="small muted">First pick {hero.firstPicks ?? 0}× · first ban {hero.firstBans ?? 0}× · XPM {hero.xpm ?? '–'}</p>
      </div>
      <div className="hdetail__col">
        <h3 className="hdetail__h">Played most with</h3>
        {list(partners, 'No pair with 3+ games.')}
      </div>
      <div className="hdetail__col">
        <h3 className="hdetail__h">Did well against</h3>
        {list(vsItems(good), 'Nothing with 3+ games.')}
        <h3 className="hdetail__h">Struggled against</h3>
        {list(vsItems(bad), 'Nothing with 3+ games.')}
      </div>
    </div>
  )
}
