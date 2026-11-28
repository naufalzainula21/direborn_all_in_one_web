import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { useAuth } from '../lib/auth'

/** Admin sign-in. Visitors never need this page. */
export function Login() {
  const { admin, login, logout } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = params.get('next')?.startsWith('/') ? params.get('next')! : '/calendar'
  const [id, setId] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (ev: FormEvent) => {
    ev.preventDefault()
    if (!id.trim() || !password) { setError('Enter your admin ID and password.'); return }
    setBusy(true); setError('')
    try { await login(id, password); navigate(next) }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not sign in. Try again.') }
    finally { setBusy(false) }
  }

  return (
    <div className="login">
      <div className="login__inner">
        <div className="login__brand">
          <img src="/logo.png" alt="" className="login__logo" />
          <span className="site-brand__name login__name">Direborn</span>
          <span className="site-brand__sub">Esport Division</span>
        </div>
        {admin ? (
          <div className="login__card">
            <h1 className="login__title">You’re signed in</h1>
            <p className="muted small">You can use the team calendar, add matches and enter results.</p>
            <Link to="/calendar" className="btn btn--primary login__submit">Open the team calendar</Link>
            <button type="button" className="site-ghost login__out" onClick={logout}>Sign out</button>
          </div>
        ) : (
          <form className="login__card" onSubmit={submit} noValidate>
            <div>
              <h1 className="login__title">Admin login</h1>
              <p className="muted small">Sign in for the team calendar, or to add matches and results.</p>
            </div>
            <div className="field">
              <label className="field__label" htmlFor="admin-id">Admin ID</label>
              <input id="admin-id" type="text" autoComplete="username" autoCapitalize="none" value={id} onChange={(e) => setId(e.target.value)} />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="admin-pw">Password</label>
              <input id="admin-pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            {error && <p className="field__error" role="alert">{error}</p>}
            <button type="submit" className="btn btn--primary login__submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          </form>
        )}
        <Link to="/" className="back-link login__back"><Icon name="chevronLeft" size={16} />Back to the team hub (no login needed)</Link>
      </div>
    </div>
  )
}
