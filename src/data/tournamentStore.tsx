import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useAuth } from '../lib/auth'
import { createTournament, deleteTournament, fetchTournaments, updateTournament, type TournamentInput, type TournamentPatch } from './api'
import { useEvents } from './events'
import type { Tournament } from './types'

interface TournamentsState {
  tournaments: Tournament[]
  loaded: boolean
  add: (t: TournamentInput) => Promise<Tournament>
  update: (id: string, t: TournamentPatch) => Promise<Tournament>
  remove: (id: string, withMatches: boolean) => Promise<void>
  /** The add / edit tournament form */
  dialog: { open: boolean; editing?: Tournament }
  openNew: () => void
  openEdit: (t: Tournament) => void
  close: () => void
}

const TournamentsContext = createContext<TournamentsState | null>(null)

export function TournamentsProvider({ children }: { children: ReactNode }) {
  const { admin } = useAuth()
  const { reload } = useEvents()
  const [tournaments, setTournaments] = useState<Tournament[]>([])
  const [loaded, setLoaded] = useState(false)
  const [dialog, setDialog] = useState<{ open: boolean; editing?: Tournament }>({ open: false })

  const load = useCallback(async () => {
    try { setTournaments((await fetchTournaments()).tournaments) } catch { /* offline: keep what we have */ }
    setLoaded(true)
  }, [])
  useEffect(() => { void load() }, [load, admin]) // signing in also loads team-only tournaments

  const add = useCallback(async (t: TournamentInput) => {
    const { tournament } = await createTournament(t)
    await Promise.all([load(), reload()])
    return tournament
  }, [load, reload])
  const update = useCallback(async (id: string, t: TournamentPatch) => {
    const { tournament } = await updateTournament(id, t)
    await Promise.all([load(), reload()])
    return tournament
  }, [load, reload])
  const remove = useCallback(async (id: string, withMatches: boolean) => {
    await deleteTournament(id, withMatches)
    await Promise.all([load(), reload()])
  }, [load, reload])

  const openNew = useCallback(() => setDialog({ open: true }), [])
  const openEdit = useCallback((t: Tournament) => setDialog({ open: true, editing: t }), [])
  const close = useCallback(() => setDialog({ open: false }), [])

  const value = useMemo(
    () => ({ tournaments, loaded, add, update, remove, dialog, openNew, openEdit, close }),
    [tournaments, loaded, add, update, remove, dialog, openNew, openEdit, close],
  )
  return <TournamentsContext.Provider value={value}>{children}</TournamentsContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTournamentStore(): TournamentsState {
  const ctx = useContext(TournamentsContext)
  if (!ctx) throw new Error('useTournamentStore must be used inside TournamentsProvider')
  return ctx
}
