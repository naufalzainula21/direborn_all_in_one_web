import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { adminToken, clearAdminToken, login as apiLogin } from '../data/api'

/** Two kinds of people: visitors (read-only, no login) and the admin (signed in). */
interface AuthState {
  admin: boolean
  login: (id: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState(() => !!adminToken())

  // Lets CSS hide editing controls everywhere, including popups.
  useEffect(() => { document.documentElement.dataset.role = admin ? 'admin' : 'visitor' }, [admin])

  const login = useCallback(async (id: string, password: string) => { await apiLogin(id, password); setAdmin(true) }, [])
  const logout = useCallback(() => { clearAdminToken(); setAdmin(false) }, [])
  const value = useMemo(() => ({ admin, login, logout }), [admin, login, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
