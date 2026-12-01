import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Tournament } from '../../data/types'
import { dateRange, isOurs, organizerOf } from '../../lib/tournaments'

/**
 * Tournaments as a table: Tier | Tournament | Date | Prize pool | Location.
 * `lead` renders an extra first column (e.g. the Attending switch).
 */
export function TournamentTable({ list, lead, leadLabel, isOn = isOurs }: {
  list: Tournament[]
  lead?: (t: Tournament) => ReactNode
  leadLabel?: string
  /** Whether a row shows as attended (lets a switch show its new state before saving finishes) */
  isOn?: (t: Tournament) => boolean
}) {
  return (
    <div className="ttable-wrap">
      <table className={`ttable${lead ? ' ttable--lead' : ''}`}>
        <thead>
          <tr>
            {lead && <th scope="col" className="ttable__lead">{leadLabel}</th>}
            <th scope="col" className="ttable__tier">Tier</th>
            <th scope="col">Tournament</th>
            <th scope="col" className="ttable__date">Date</th>
            <th scope="col" className="ttable__prize">Prize pool</th>
            <th scope="col" className="ttable__loc">Location</th>
          </tr>
        </thead>
        <tbody>
          {list.map((t) => {
            const org = organizerOf(t.name)
            return (
              <tr key={t.id} className={isOn(t) ? 'is-ours' : undefined}>
                {lead && <td className="ttable__lead">{lead(t)}</td>}
                <td className={`ttable__tier${t.tier ? '' : ' is-empty'}`}>{t.tier ? <span className={`tier-tag tier-tag--${t.tier.replace(/\s+/g, '').toLowerCase()}`}>{t.tier}</span> : <span className="muted">–</span>}</td>
                <td className="ttable__name">
                  <span className="ttable__namewrap">
                    <span className={`org-badge org-badge--${org.tone}`} aria-hidden="true">{org.short}</span>
                    <Link to={`/tournaments/${t.id}`}>{t.name}</Link>
                    {isOn(t) && <span className="ttable__ours">Attending</span>}
                  </span>
                </td>
                <td className="ttable__date">{dateRange(t)}</td>
                <td className={`ttable__prize${t.prize ? '' : ' is-empty'}`}>{t.prize || <span className="muted">–</span>}</td>
                <td className={`ttable__loc${t.location ? '' : ' is-empty'}`}>{t.location || <span className="muted">–</span>}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
