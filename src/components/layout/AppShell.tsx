import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { useEvents } from '../../data/events'
import { useAuth } from '../../lib/auth'
import { Icon } from '../Icon'

const NAV = [
  { to: '/results', label: 'Results' },
  { to: '/schedule', label: 'Schedule' },
  { to: '/circuit', label: 'Pro Circuit' },
  { to: '/stats', label: 'Stats' },
]

/** Header shared by every page: brand, the sections (plus the Draft Simulator), and the admin controls. */
export function AppShell({ children }: { children: ReactNode }) {
  const { admin, logout } = useAuth()
  const { openAdd } = useEvents()
  return (
    <div className="site">
      <header className="site-head">
        <div className="site-head__inner">
          <Link to="/" className="site-brand" aria-label="Direborn Esport Division, home">
            <img src="/logo.png" alt="" className="site-brand__logo" />
            <span className="site-brand__text">
              <span className="site-brand__name">Direborn</span>
              <span className="site-brand__sub">Esport Division</span>
            </span>
          </Link>
          <nav className="site-nav" aria-label="Sections">
            {[...NAV, ...(admin ? [{ to: '/calendar', label: 'Calendar' }] : [])].map((n) => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => `site-nav__link${isActive ? ' is-active' : ''}`}>{n.label}</NavLink>
            ))}
            {/* Separate static app in public/draft/, so a full page load, not a router link. */}
            <a href="/draft/" className="site-nav__link">Draft</a>
          </nav>
          <div className="site-head__actions">
            {admin ? (
              <>
                <button type="button" className="btn btn--primary btn--sm" onClick={() => openAdd()}>
                  <Icon name="plus" size={16} strokeWidth={2.4} /><span className="btn__label">Add event</span>
                </button>
                <button type="button" className="site-ghost" onClick={logout}>Sign out</button>
              </>
            ) : (
              <Link to="/login" className="site-ghost"><Icon name="lock" size={16} /><span>Admin login</span></Link>
            )}
          </div>
        </div>
      </header>
      <main className="site-main">{children}</main>
    </div>
  )
}
