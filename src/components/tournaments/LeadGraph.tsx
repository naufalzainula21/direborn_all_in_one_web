import { useEffect, useId, useRef, useState, type PointerEvent } from 'react'
import type { Game } from '../../data/tournaments'

const PAD = { l: 44, r: 10, t: 10, b: 22 }

const k = (n: number) => (Math.abs(n) >= 1000 ? `${(n / 1000).toFixed(Math.abs(n) >= 10000 ? 0 : 1)}k` : String(Math.round(n)))

/** Gold or XP lead per minute, from Direborn's side: red above the line = Direborn ahead. */
export function LeadGraph({ game }: { game: Game }) {
  const [kind, setKind] = useState<'gold' | 'xp'>('gold')
  const [hover, setHover] = useState<number | null>(null)
  const clip = useId().replace(/:/g, '')
  // Drawn at the real width, so labels stay 11 px on any screen; height is fixed.
  const box = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(640)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const H = W >= 900 ? 280 : W >= 560 ? 220 : 180
  const data = (kind === 'gold' ? game.gl : game.xl) ?? []
  if (!game.gl?.length) return null

  const n = data.length
  const peak = Math.max(1000, ...data.map(Math.abs))
  const step = peak > 20000 ? 10000 : peak > 8000 ? 5000 : peak > 4000 ? 2000 : 1000
  const top = Math.ceil(peak / step) * step
  const iw = W - PAD.l - PAD.r
  const ih = H - PAD.t - PAD.b
  const x = (i: number) => PAD.l + (n > 1 ? (i / (n - 1)) * iw : 0)
  const y = (v: number) => PAD.t + ih / 2 - (v / top) * (ih / 2)
  const zero = y(0)
  const line = data.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
  const area = `${line}L${x(n - 1).toFixed(1)},${zero}L${x(0)},${zero}Z`
  const ticks = [top, top / 2, 0, -top / 2, -top]
  const every = W >= 900 ? 5 : 10
  const mins = Array.from({ length: Math.floor((n - 1) / every) + 1 }, (_, i) => i * every)

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * W
    const i = Math.round(((px - PAD.l) / iw) * (n - 1))
    setHover(i >= 0 && i < n ? i : null)
  }
  const hv = hover !== null ? data[hover] : null
  const label = kind === 'gold' ? 'Gold' : 'XP'

  return (
    <div className="lead">
      <div className="lead__head">
        <span className="lead__title">{label} lead</span>
        <div className="seg" role="group" aria-label="Graph">
          <button type="button" aria-pressed={kind === 'gold'} className={kind === 'gold' ? 'is-on' : ''} onClick={() => setKind('gold')}>Gold</button>
          <button type="button" aria-pressed={kind === 'xp'} className={kind === 'xp' ? 'is-on' : ''} onClick={() => setKind('xp')} disabled={!game.xl?.length}>XP</button>
        </div>
      </div>
      <div className="lead__plot" ref={box}>
        <svg viewBox={`0 0 ${W} ${H}`} className="lead__svg" role="img"
          aria-label={`${label} lead by minute. Final: ${data[n - 1] >= 0 ? 'Direborn' : game.opp} ahead by ${k(Math.abs(data[n - 1]))}.`}
          onPointerMove={move} onPointerLeave={() => setHover(null)}>
          <defs>
            <clipPath id={`${clip}a`}><rect x="0" y="0" width={W} height={zero} /></clipPath>
            <clipPath id={`${clip}b`}><rect x="0" y={zero} width={W} height={H - zero} /></clipPath>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} className={t === 0 ? 'lead__zero' : 'lead__grid'} />
              <text x={PAD.l - 6} y={y(t) + 4} className="lead__tick" textAnchor="end">{t > 0 ? '+' : ''}{k(t)}</text>
            </g>
          ))}
          {mins.map((m) => (
            <text key={m} x={x(m)} y={H - 6} className="lead__tick" textAnchor="middle">{m}′</text>
          ))}
          <path d={area} className="lead__area lead__area--us" clipPath={`url(#${clip}a)`} />
          <path d={area} className="lead__area lead__area--them" clipPath={`url(#${clip}b)`} />
          <path d={line} className="lead__line lead__line--us" clipPath={`url(#${clip}a)`} />
          <path d={line} className="lead__line lead__line--them" clipPath={`url(#${clip}b)`} />
          {hover !== null && hv !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={H - PAD.b} className="lead__cross" />
              <circle cx={x(hover)} cy={y(hv)} r={4.5} className={`lead__dot ${hv >= 0 ? 'is-us' : 'is-them'}`} />
            </g>
          )}
        </svg>
        {hover !== null && hv !== null && (
          <div className="lead__tip" style={{ left: `${(x(hover) / W) * 100}%` }}>
            <strong>{hover}′</strong> {hv === 0 ? 'Even' : `${hv > 0 ? 'Direborn' : game.opp} +${k(Math.abs(hv))}`}
          </div>
        )}
      </div>
      <div className="lead__legend small">
        <span><i className="lead__key is-us" />Direborn ahead</span>
        <span><i className="lead__key is-them" />{game.opp} ahead</span>
      </div>
    </div>
  )
}
