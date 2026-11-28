import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AddEventDialog } from './components/events/AddEventDialog'
import { EventDialog } from './components/events/EventDialog'
import { ResultDialog } from './components/events/ResultDialog'
import { AppShell } from './components/layout/AppShell'
import { MatchDialog } from './components/tournaments/MatchDialog'
import { EventsProvider } from './data/events'
import { AuthProvider } from './lib/auth'
import { Calendar } from './pages/Calendar'
import { Circuit } from './pages/Circuit'
import { Home } from './pages/Home'
import { Login } from './pages/Login'
import { Results } from './pages/Results'
import { Schedule } from './pages/Schedule'

export default function App() {
  const [now, setNow] = useState(() => new Date())

  // Keep countdowns and "today" fresh.
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  const page = (el: React.ReactNode) => <AppShell>{el}</AppShell>
  return (
    <BrowserRouter>
      <AuthProvider>
        <EventsProvider>
          <Routes>
            <Route path="/" element={page(<Home now={now} />)} />
            <Route path="/results" element={page(<Results now={now} />)} />
            <Route path="/schedule" element={page(<Schedule now={now} />)} />
            <Route path="/circuit" element={page(<Circuit now={now} />)} />
            <Route path="/calendar" element={page(<Calendar now={now} />)} />
            <Route path="/login" element={<Login />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <AddEventDialog />
          <MatchDialog />
          <EventDialog />
          <ResultDialog />
        </EventsProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
