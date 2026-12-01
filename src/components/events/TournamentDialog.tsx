import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApiError, type MatchInput } from '../../data/api'
import { useTournamentStore } from '../../data/tournamentStore'
import type { Tournament } from '../../data/types'
import { todayISO } from '../../lib/format'
import { attendingStatus, isOurs, nextDay, TIERS } from '../../lib/tournaments'

const FORMATS = ['Bo1', 'Bo2', 'Bo3', 'Bo5']
const STAGES = [
  'Group stage', 'Round 1', 'Round 2', 'Round 3', 'Upper bracket', 'Lower bracket',
  'Quarterfinal', 'Semifinal', 'Upper bracket final', 'Lower bracket final', 'Final', 'Grand final', 'Tiebreaker',
]

interface Row extends MatchInput { tbd: boolean; rid: number }
interface Info {
  name: string; startDate: string; endDate: string; format: string; prize: string
  location: string; link: string; notes: string; placement: string; isPublic: boolean; attending: boolean; tier: string
}

let rowSeq = 0
const newRow = (date: string, prev?: Row): Row => ({
  rid: ++rowSeq, date, time: prev?.time ?? '19:00', tbd: prev?.tbd ?? false,
  stage: prev?.stage ?? 'Group stage', opponent: '', format: prev?.format ?? 'Bo2',
})

const infoFrom = (t?: Tournament): Info => ({
  name: t?.name ?? '', startDate: t?.startDate ?? todayISO(new Date()), endDate: t?.endDate ?? '',
  format: t?.format ?? '', prize: t?.prize ?? '', location: t?.location ?? '', link: t?.link ?? '',
  notes: t?.notes ?? '', placement: t?.placement ?? '', isPublic: (t?.visibility ?? 'public') === 'public',
  attending: t ? isOurs(t) : true,
  tier: t?.tier ?? '',
})

/** Add a tournament with all its matches at once, or edit one (and add more matches). */
export function TournamentDialog() {
  const { dialog, close, add, update } = useTournamentStore()
  const navigate = useNavigate()
  const editing = dialog.editing
  const ref = useRef<HTMLDialogElement>(null)
  const uid = useId()
  const id = (n: string) => `${uid}-${n}`
  const [info, setInfo] = useState<Info>(infoFrom())
  const [rows, setRows] = useState<Row[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [serverError, setServerError] = useState('')

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (dialog.open && !el.open) {
      const i = infoFrom(dialog.editing)
      setInfo(i)
      setRows(dialog.editing ? [] : [newRow(i.startDate)])
      setErrors({}); setServerError('')
      el.showModal()
    } else if (!dialog.open && el.open) el.close()
  }, [dialog])

  const setI = <K extends keyof Info>(k: K, v: Info[K]) => {
    setInfo((f) => {
      const next = { ...f, [k]: v }
      // Moving the start date moves untouched first match along with it.
      if (k === 'startDate' && !editing) setRows((rs) => rs.map((r, i) => (i === 0 && r.date === f.startDate && !r.opponent ? { ...r, date: v as string } : r)))
      return next
    })
    setErrors((e) => ({ ...e, [k]: '' }))
  }
  const setR = (rid: number, patch: Partial<Row>) => {
    setRows((rs) => rs.map((r) => (r.rid === rid ? { ...r, ...patch } : r)))
    setErrors((e) => ({ ...e, [`row-${rid}`]: '' }))
  }
  const addRow = () => setRows((rs) => [...rs, newRow(rs.length ? nextDay(rs[rs.length - 1].date) : info.startDate, rs[rs.length - 1])])
  const copyRow = (r: Row) => setRows((rs) => { const i = rs.findIndex((x) => x.rid === r.rid); const c = { ...r, rid: ++rowSeq, opponent: '' }; return [...rs.slice(0, i + 1), c, ...rs.slice(i + 1)] })
  const removeRow = (rid: number) => setRows((rs) => rs.filter((r) => r.rid !== rid))

  const validate = () => {
    const e: Record<string, string> = {}
    if (!info.name.trim()) e.name = 'Enter the tournament name.'
    if (!info.startDate) e.startDate = 'Pick the first day.'
    if (info.endDate && info.endDate < info.startDate) e.endDate = 'The last day is before the first day.'
    if (info.link && !/^https?:\/\//i.test(info.link.trim())) e.link = 'Paste a full link starting with https://'
    for (const r of rows) {
      if (!r.date) e[`row-${r.rid}`] = 'Pick a date.'
      else if (!r.tbd && !r.time) e[`row-${r.rid}`] = 'Pick a time, or tick “Time TBD”.'
    }
    setErrors(e)
    return !Object.values(e).some(Boolean)
  }

  const submit = async (ev: FormEvent) => {
    ev.preventDefault()
    if (!validate()) return
    setSaving(true); setServerError('')
    const payload = {
      name: info.name.trim(), startDate: info.startDate, endDate: info.endDate || undefined,
      tier: info.tier, format: info.format.trim(), prize: info.prize.trim(), location: info.location.trim(), link: info.link.trim(),
      notes: info.notes.trim(), placement: info.placement.trim(), visibility: info.isPublic ? 'public' as const : 'team' as const,
      direbornStatus: rows.length ? 'playing' as const : attendingStatus(editing ?? { direbornStatus: 'watching' }, info.attending),
      matches: rows.map((r) => ({ date: r.date, time: r.tbd ? 'TBD' : r.time, stage: r.stage.trim(), opponent: r.opponent.trim(), format: r.format })),
    }
    try {
      if (editing) {
        await update(editing.id, { ...payload, endDate: info.endDate || null })
        close()
      } else {
        const t = await add(payload)
        close()
        navigate(`/tournaments/${t.id}`)
      }
    } catch (err) {
      setServerError(err instanceof ApiError && err.status === 401 ? 'Your admin session has ended. Sign in again to save.' : err instanceof Error ? err.message : 'Could not save. Try again.')
    } finally { setSaving(false) }
  }

  const fieldErr = (k: string) => (errors[k] ? <span className="field__error" id={id(`${k}-err`)}>{errors[k]}</span> : null)

  return (
    <dialog ref={ref} className="sheet sheet--wide" aria-labelledby={id('title')} onClose={close} onCancel={close}>
      <form className="sheet__form" onSubmit={submit} noValidate>
        <header className="sheet__head">
          <h2 id={id('title')} className="sheet__title">{editing ? 'Edit tournament' : 'Add tournament'}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>

        <div className="sheet__body">
          <div className="field">
            <label className="field__label" htmlFor={id('name')}>Tournament name</label>
            <input id={id('name')} value={info.name} onChange={(e) => setI('name', e.target.value)} placeholder="DreamLeague Season 31 SEA closed qualifier"
              maxLength={100} aria-invalid={!!errors.name} aria-describedby={errors.name ? id('name-err') : undefined} />
            {fieldErr('name')}
          </div>
          <label className="switch-row">
            <input type="checkbox" checked={info.attending || rows.length > 0} disabled={rows.length > 0} onChange={(e) => setI('attending', e.target.checked)} />
            <span className="switch-row__text">
              <span className="switch-row__title">Direborn is attending</span>
              <span className="small muted">{rows.length > 0 ? 'On, because you’re adding Direborn matches.' : info.attending ? 'Shows in red on the calendar and on the public site.' : 'Stays on the circuit list only, for you and coach.'}</span>
            </span>
          </label>
          <div className="field-row">
            <div className="field">
              <label className="field__label" htmlFor={id('start')}>First day</label>
              <input id={id('start')} type="date" value={info.startDate} onChange={(e) => setI('startDate', e.target.value)} aria-invalid={!!errors.startDate} />
              {fieldErr('startDate')}
            </div>
            <div className="field">
              <label className="field__label" htmlFor={id('end')}>Last day <span className="field__opt">optional</span></label>
              <input id={id('end')} type="date" value={info.endDate} min={info.startDate} onChange={(e) => setI('endDate', e.target.value)}
                aria-invalid={!!errors.endDate} aria-describedby={errors.endDate ? id('endDate-err') : undefined} />
              {fieldErr('endDate')}
            </div>
          </div>
          <div className="field">
            <label className="field__label" htmlFor={id('tier')}>Tier <span className="field__opt">optional</span></label>
            <select id={id('tier')} value={info.tier} onChange={(e) => setI('tier', e.target.value)}>
              <option value="">Not set</option>
              {TIERS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="field__label" htmlFor={id('format')}>Format <span className="field__opt">optional</span></label>
            <input id={id('format')} value={info.format} onChange={(e) => setI('format', e.target.value)} maxLength={120}
              placeholder="Groups Bo2 round robin, top 4 to playoffs (Bo3), grand final Bo5" />
          </div>
          <div className="field-row">
            <div className="field">
              <label className="field__label" htmlFor={id('prize')}>Prize pool <span className="field__opt">optional</span></label>
              <input id={id('prize')} value={info.prize} onChange={(e) => setI('prize', e.target.value)} maxLength={60} placeholder="$50,000" />
            </div>
            <div className="field">
              <label className="field__label" htmlFor={id('loc')}>Where <span className="field__opt">optional</span></label>
              <input id={id('loc')} value={info.location} onChange={(e) => setI('location', e.target.value)} maxLength={80} placeholder="Online (SEA)" />
            </div>
          </div>
          <div className="field">
            <label className="field__label" htmlFor={id('link')}>Link <span className="field__opt">optional</span></label>
            <input id={id('link')} type="url" value={info.link} onChange={(e) => setI('link', e.target.value)} maxLength={300}
              placeholder="https://liquipedia.net/dota2/…" aria-invalid={!!errors.link} aria-describedby={errors.link ? id('link-err') : undefined} />
            {fieldErr('link')}
          </div>
          {editing && (
            <div className="field">
              <label className="field__label" htmlFor={id('place')}>Final placing <span className="field__opt">when it’s over</span></label>
              <input id={id('place')} value={info.placement} onChange={(e) => setI('placement', e.target.value)} maxLength={40} placeholder="Champions, 2nd, 5th–8th…" />
            </div>
          )}

          <section className="tm-matches" aria-labelledby={id('m-title')}>
            <div className="tm-matches__head">
              <h3 id={id('m-title')} className="field__label">{editing ? 'Add more matches' : 'Direborn’s matches'}</h3>
              <span className="small muted">{editing ? 'Change existing matches from the tournament page.' : 'Opponent can stay empty until it’s known.'}</span>
            </div>
            {rows.map((r, i) => (
              <fieldset key={r.rid} className="tm-row">
                <legend className="tm-row__num">Match {i + 1}</legend>
                <div className="tm-row__grid">
                  <label className="tm-cell tm-cell--stage">
                    <span>Stage</span>
                    <input list={id('stages')} value={r.stage} onChange={(e) => setR(r.rid, { stage: e.target.value })} maxLength={60} placeholder="Group stage" />
                  </label>
                  <label className="tm-cell tm-cell--opp">
                    <span>Opponent</span>
                    <input value={r.opponent} onChange={(e) => setR(r.rid, { opponent: e.target.value })} maxLength={60} placeholder="TBD" />
                  </label>
                  <label className="tm-cell">
                    <span>Date</span>
                    <input type="date" value={r.date} onChange={(e) => setR(r.rid, { date: e.target.value })} />
                  </label>
                  <label className="tm-cell">
                    <span>Time (WIB)</span>
                    <input type="time" value={r.time} disabled={r.tbd} onChange={(e) => setR(r.rid, { time: e.target.value })} />
                  </label>
                  <label className="tm-cell tm-cell--bo">
                    <span>Format</span>
                    <select value={r.format} onChange={(e) => setR(r.rid, { format: e.target.value })}>
                      {FORMATS.map((f) => <option key={f}>{f}</option>)}
                    </select>
                  </label>
                </div>
                <div className="tm-row__foot">
                  <label className="check"><input type="checkbox" checked={r.tbd} onChange={(e) => setR(r.rid, { tbd: e.target.checked })} />Time TBD</label>
                  <span className="tm-row__actions">
                    <button type="button" className="ghost-btn" onClick={() => copyRow(r)}>Duplicate</button>
                    <button type="button" className="ghost-btn ghost-btn--danger" onClick={() => removeRow(r.rid)}>Remove</button>
                  </span>
                </div>
                {errors[`row-${r.rid}`] && <span className="field__error">{errors[`row-${r.rid}`]}</span>}
              </fieldset>
            ))}
            <button type="button" className="btn btn--outline tm-add" onClick={addRow}>+ Add a match</button>
            <datalist id={id('stages')}>{STAGES.map((s) => <option key={s} value={s} />)}</datalist>
          </section>

          <div className="field">
            <label className="field__label" htmlFor={id('notes')}>Notes <span className="field__opt">optional</span></label>
            <textarea id={id('notes')} rows={3} value={info.notes} onChange={(e) => setI('notes', e.target.value)} maxLength={1000}
              placeholder="Check-in 30 min before, lobby rules, stream link…" />
          </div>
          <label className="switch-row">
            <input type="checkbox" checked={info.isPublic} onChange={(e) => setI('isPublic', e.target.checked)} />
            <span className="switch-row__text">
              <span className="switch-row__title">Show on the public site</span>
              <span className="small muted">{info.isPublic ? 'Visitors see the tournament and its matches.' : 'Only you and coach see it, on the team calendar.'}</span>
            </span>
          </label>
          {serverError && <p className="field__error" role="alert">{serverError}</p>}
        </div>

        <footer className="sheet__foot">
          <button type="button" className="ghost-btn" onClick={close}>Cancel</button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? 'Saving…' : editing ? `Save${rows.length ? ` + ${rows.length} match${rows.length > 1 ? 'es' : ''}` : ' changes'}` : `Save tournament${rows.length ? ` + ${rows.length} match${rows.length > 1 ? 'es' : ''}` : ''}`}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
