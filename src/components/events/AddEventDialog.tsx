import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { ApiError, type NewEvent } from '../../data/api'
import { useEvents } from '../../data/events'
import type { BookingStatus, CalendarEvent, EventType, Visibility } from '../../data/types'
import { todayISO } from '../../lib/format'

const TYPES: { id: EventType; label: string; hint: string }[] = [
  { id: 'tournament', label: 'Match', hint: 'Official tournament match' },
  { id: 'scrim', label: 'Scrim', hint: 'Practice match vs another team' },
  { id: 'practice', label: 'Practice', hint: 'Team practice, VOD review, draft prep' },
  { id: 'other', label: 'Team event', hint: 'Meeting, bootcamp, shoot, travel' },
]

/** New events: official matches are public, everything else is team-only. */
const defaultVisibility = (t: EventType): Visibility => (t === 'tournament' ? 'public' : 'team')

const FORMATS = ['Bo1', 'Bo2', 'Bo3', 'Bo5']
const PRACTICE_FOCUS = ['Team practice', 'VOD review', 'Draft prep', 'Pub games', 'Custom']
const DURATIONS: { label: string; min: number | null }[] = [
  { label: 'Auto', min: null }, { label: '30m', min: 30 }, { label: '1h', min: 60 }, { label: '2h', min: 120 },
  { label: '3h', min: 180 }, { label: '4h', min: 240 }, { label: 'All day', min: 600 },
]

interface FormState {
  /** Set when adding a match from a tournament page */
  tournamentId?: string
  type: EventType
  date: string
  time: string
  tbd: boolean
  tournament: string
  stage: string
  opponent: string
  format: string
  status: BookingStatus
  focus: string
  customFocus: string
  sessionName: string
  duration: number | null
  visibility: Visibility
  /** The admin chose visibility by hand, so changing type won't reset it. */
  visTouched: boolean
  notes: string
}

const initial = (date: string): FormState => ({
  type: 'tournament',
  date,
  time: '19:00',
  tbd: false,
  tournament: '',
  stage: '',
  opponent: '',
  format: 'Bo3',
  status: 'confirmed',
  focus: 'Team practice',
  customFocus: '',
  sessionName: '',
  duration: null,
  visibility: 'public',
  visTouched: false,
  notes: '',
})

/** Fill the form from a saved event, to edit it. */
function fromEvent(e: CalendarEvent): FormState {
  const f = { ...initial(e.date), type: e.type, date: e.date, notes: e.notes ?? '', duration: e.durationMin ?? null }
  f.tbd = e.time === 'TBD'
  if (!f.tbd) f.time = e.time
  f.visibility = e.visibility ?? (e.type === 'tournament' || e.type === 'other' ? 'public' : 'team')
  f.visTouched = true
  const parts = e.detail.split(' · ')
  const format = parts.find((x) => /^Bo\d$/.test(x))
  if (format) f.format = format
  switch (e.type) {
    case 'tournament':
      f.tournament = e.title
      f.opponent = e.opponent ?? ''
      f.stage = (parts[0] && parts[0] !== format ? parts[0] : '').replace(/\s*vs .*$/, '')
      break
    case 'scrim':
      f.opponent = e.opponent ?? e.title.replace(/^Scrim vs /, '')
      f.status = e.status === 'pending' ? 'pending' : 'confirmed'
      break
    case 'practice':
      if (PRACTICE_FOCUS.includes(e.title) && e.title !== 'Custom') f.focus = e.title
      else { f.focus = 'Custom'; f.customFocus = e.title }
      break
    case 'other':
      f.sessionName = e.title
      break
  }
  return f
}

const durLabel = (min: number | null) => DURATIONS.find((d) => d.min === min)?.label

type Errors = Partial<Record<'tournament' | 'opponent' | 'customFocus' | 'sessionName' | 'date' | 'time', string>>

function validate(f: FormState): Errors {
  const e: Errors = {}
  if (!f.date) e.date = 'Pick a date.'
  if (!f.tbd && !f.time) e.time = 'Pick a time, or tick "Time not set".'
  if (f.type === 'tournament' && !f.tournament.trim()) e.tournament = 'Enter the tournament name.'
  if (f.type === 'scrim' && !f.opponent.trim()) e.opponent = 'Enter the opponent team.'
  if (f.type === 'practice' && f.focus === 'Custom' && !f.customFocus.trim()) e.customFocus = 'Name this practice.'
  if (f.type === 'other' && !f.sessionName.trim()) e.sessionName = 'Give the session a name.'
  return e
}

function toEvent(f: FormState): NewEvent {
  const time = f.tbd ? 'TBD' : f.time
  const notes = f.notes.trim() || undefined
  const base = { date: f.date, time, type: f.type, notes, visibility: f.visibility, durationMin: f.duration ?? undefined }
  const len = f.duration ? durLabel(f.duration) : ''
  switch (f.type) {
    case 'tournament': {
      const opp = f.opponent.trim()
      const lead = [f.stage.trim(), opp && `vs ${opp}`].filter(Boolean).join(' ')
      return { ...base, title: f.tournament.trim(), detail: [lead, f.format].filter(Boolean).join(' · '), opponent: opp || undefined, ...(f.tournamentId ? { tournamentId: f.tournamentId } : {}) }
    }
    case 'scrim': {
      const opp = f.opponent.trim()
      return { ...base, title: `Scrim vs ${opp}`, detail: f.format, opponent: opp, status: f.status }
    }
    case 'practice': {
      const title = f.focus === 'Custom' ? f.customFocus.trim() : f.focus
      return { ...base, title, detail: len ? `${len} session` : 'Practice' }
    }
    case 'other':
      return { ...base, title: f.sessionName.trim(), detail: len ? `${len} session` : 'Session' }
  }
}

export function AddEventDialog() {
  const { addDialog, closeAdd, add, update, source } = useEvents()
  const editing = addDialog.editing
  const ref = useRef<HTMLDialogElement>(null)
  const uid = useId()
  const [form, setForm] = useState<FormState>(() => initial(todayISO(new Date())))
  const [errors, setErrors] = useState<Errors>({})
  const [saving, setSaving] = useState(false)
  const [serverError, setServerError] = useState('')

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (addDialog.open && !el.open) {
      if (addDialog.editing) setForm(fromEvent(addDialog.editing))
      else {
        const type = addDialog.type ?? 'tournament'
        const p = addDialog.preset
        setForm({ ...initial(addDialog.date ?? todayISO(new Date())), type, visibility: defaultVisibility(type), ...(p ? { tournament: p.tournament, tournamentId: p.tournamentId } : {}) })
      }
      setErrors({})
      setServerError('')
      el.showModal()
    } else if (!addDialog.open && el.open) {
      el.close()
    }
  }, [addDialog])

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => {
      const next = { ...f, [key]: value }
      if (key === 'type' && !f.visTouched) next.visibility = defaultVisibility(value as EventType)
      if (key === 'visibility') next.visTouched = true
      return next
    })
    if (key in errors) setErrors((e) => ({ ...e, [key]: undefined }))
  }

  const submit = async (ev: FormEvent) => {
    ev.preventDefault()
    const errs = validate(form)
    setErrors(errs)
    if (Object.values(errs).some(Boolean)) return
    setSaving(true)
    setServerError('')
    try {
      const ev = toEvent(form)
      if (editing) {
        await update(editing.id, {
          ...ev, opponent: ev.opponent ?? null, notes: ev.notes ?? null, durationMin: form.duration,
          ...(ev.type === 'scrim' ? { status: ev.status } : {}),
        })
      } else {
        await add(ev)
      }
      closeAdd()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setServerError('Your admin session has ended. Sign in again to save.')
      } else {
        setServerError(err instanceof Error ? err.message : 'Could not save. Try again.')
      }
    } finally {
      setSaving(false)
    }
  }

  const id = (name: string) => `${uid}-${name}`
  const err = (name: keyof Errors) =>
    errors[name] ? <span className="field__error" id={id(`${name}-err`)}>{errors[name]}</span> : null
  const readOnly = source === 'offline'

  return (
    <dialog ref={ref} className="sheet" aria-labelledby={id('title')} onClose={closeAdd} onCancel={closeAdd}>
      <form className="sheet__form" onSubmit={submit} noValidate>
        <header className="sheet__head">
          <h2 id={id('title')} className="sheet__title">{editing ? 'Edit event' : 'Add to calendar'}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={closeAdd}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>

        <div className="sheet__body">
          {readOnly && (
            <p className="notice">The shared database isn't connected yet, so events can't be saved. You can still try the form.</p>
          )}

          <fieldset className="type-picker">
            <legend className="field__label">Event type</legend>
            <div className="type-picker__grid">
              {TYPES.map((t) => (
                <label key={t.id} className={`type-option type-option--${t.id}${form.type === t.id ? ' is-active' : ''}`}>
                  <input
                    type="radio"
                    name={id('type')}
                    value={t.id}
                    checked={form.type === t.id}
                    onChange={() => set('type', t.id)}
                  />
                  <span className="type-option__dot" aria-hidden="true" />
                  <span className="type-option__label">{t.label}</span>
                  <span className="type-option__hint">{t.hint}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {form.type === 'tournament' && (
            <>
              <div className="field">
                <label className="field__label" htmlFor={id('tournament')}>Tournament name</label>
                <input id={id('tournament')} value={form.tournament} onChange={(e) => set('tournament', e.target.value)}
                  placeholder="DreamLeague SEA closed qualifier" maxLength={80}
                  aria-invalid={!!errors.tournament} aria-describedby={errors.tournament ? id('tournament-err') : undefined} />
                {err('tournament')}
              </div>
              <div className="field-row">
                <div className="field">
                  <label className="field__label" htmlFor={id('stage')}>Stage or round <span className="field__opt">optional</span></label>
                  <input id={id('stage')} value={form.stage} onChange={(e) => set('stage', e.target.value)} placeholder="Group stage R1" maxLength={60} />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor={id('t-opp')}>Opponent <span className="field__opt">optional</span></label>
                  <input id={id('t-opp')} value={form.opponent} onChange={(e) => set('opponent', e.target.value)} placeholder="Team name" maxLength={60} />
                </div>
              </div>
            </>
          )}

          {form.type === 'scrim' && (
            <div className="field">
              <label className="field__label" htmlFor={id('opp')}>Opponent team</label>
              <input id={id('opp')} value={form.opponent} onChange={(e) => set('opponent', e.target.value)} placeholder="Team name" maxLength={60}
                aria-invalid={!!errors.opponent} aria-describedby={errors.opponent ? id('opponent-err') : undefined} />
              {err('opponent')}
            </div>
          )}

          {(form.type === 'tournament' || form.type === 'scrim') && (
            <div className="field-row">
              <div className="field">
                <span className="field__label" id={id('format-label')}>Format</span>
                <div className="segmented" role="radiogroup" aria-labelledby={id('format-label')}>
                  {FORMATS.map((f) => (
                    <button key={f} type="button" role="radio" aria-checked={form.format === f}
                      className={`segmented__btn${form.format === f ? ' is-active' : ''}`} onClick={() => set('format', f)}>{f}</button>
                  ))}
                </div>
              </div>
              {form.type === 'scrim' && (
                <div className="field">
                  <span className="field__label" id={id('status-label')}>Status</span>
                  <div className="segmented" role="radiogroup" aria-labelledby={id('status-label')}>
                    {(['confirmed', 'pending'] as const).map((s) => (
                      <button key={s} type="button" role="radio" aria-checked={form.status === s}
                        className={`segmented__btn${form.status === s ? ' is-active' : ''}`} onClick={() => set('status', s)}>
                        {s === 'confirmed' ? 'Confirmed' : 'Pending'}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {form.type === 'practice' && (
            <div className="field">
              <label className="field__label" htmlFor={id('focus')}>Practice type</label>
              <select id={id('focus')} value={form.focus} onChange={(e) => set('focus', e.target.value)}>
                {PRACTICE_FOCUS.map((p) => <option key={p}>{p}</option>)}
              </select>
              {form.focus === 'Custom' && (
                <>
                  <input aria-label="Custom practice name" value={form.customFocus} onChange={(e) => set('customFocus', e.target.value)}
                    placeholder="Laning drills" maxLength={60} aria-invalid={!!errors.customFocus}
                    aria-describedby={errors.customFocus ? id('customFocus-err') : undefined} />
                  {err('customFocus')}
                </>
              )}
            </div>
          )}

          {form.type === 'other' && (
            <div className="field">
              <label className="field__label" htmlFor={id('session')}>Session name</label>
              <input id={id('session')} value={form.sessionName} onChange={(e) => set('sessionName', e.target.value)}
                placeholder="Team meeting, photo shoot, bootcamp travel" maxLength={80}
                aria-invalid={!!errors.sessionName} aria-describedby={errors.sessionName ? id('sessionName-err') : undefined} />
              {err('sessionName')}
            </div>
          )}

          <div className="field-row">
            <div className="field">
              <label className="field__label" htmlFor={id('date')}>Date</label>
              <input id={id('date')} type="date" value={form.date} onChange={(e) => set('date', e.target.value)}
                aria-invalid={!!errors.date} aria-describedby={errors.date ? id('date-err') : undefined} />
              {err('date')}
            </div>
            <div className="field">
              <label className="field__label" htmlFor={id('time')}>Time (WIB)</label>
              <input id={id('time')} type="time" value={form.time} disabled={form.tbd} onChange={(e) => set('time', e.target.value)}
                aria-invalid={!!errors.time} aria-describedby={errors.time ? id('time-err') : undefined} />
              <label className="check">
                <input type="checkbox" checked={form.tbd} onChange={(e) => set('tbd', e.target.checked)} />
                Time not set yet
              </label>
              {err('time')}
            </div>
          </div>

          <div className="field">
            <span className="field__label" id={id('dur-label')}>How long <span className="field__opt">optional</span></span>
            <div className="segmented" role="radiogroup" aria-labelledby={id('dur-label')}>
              {DURATIONS.map((d) => (
                <button key={d.label} type="button" role="radio" aria-checked={form.duration === d.min}
                  className={`segmented__btn${form.duration === d.min ? ' is-active' : ''}`} onClick={() => set('duration', d.min)}>
                  {d.label}
                </button>
              ))}
            </div>
            <span className="small muted">Auto: 1 hour per game for matches and scrims (Bo3 = 3h), otherwise 2 hours. Used for Google Calendar.</span>
          </div>

          <label className="switch-row">
            <input type="checkbox" checked={form.visibility === 'public'} onChange={(e) => set('visibility', e.target.checked ? 'public' : 'team')} />
            <span className="switch-row__text">
              <span className="switch-row__title">Show on the public site</span>
              <span className="small muted">{form.visibility === 'public' ? 'Visitors can see this on Home and Schedule.' : 'Only you and coach see this, on the team calendar.'}</span>
            </span>
          </label>

          <div className="field">
            <label className="field__label" htmlFor={id('notes')}>Notes <span className="field__opt">optional</span></label>
            <textarea id={id('notes')} rows={3} value={form.notes} onChange={(e) => set('notes', e.target.value)}
              placeholder="Lobby name, server, who's standing in" maxLength={500} />
          </div>

          {serverError && <p className="field__error" role="alert">{serverError}</p>}
        </div>

        <footer className="sheet__foot">
          <button type="button" className="ghost-btn" onClick={closeAdd}>Cancel</button>
          <button type="submit" className="btn btn--primary" disabled={saving || readOnly}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Save event'}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
