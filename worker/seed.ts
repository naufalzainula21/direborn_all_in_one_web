/**
 * The tournament list, exactly as in the community calendar by @xnick123
 * (dated 2026-11-29; "planned dates are always subject to change").
 *
 * On 1 Dec 2026 Naufal asked to empty the schedule and start over from this
 * picture only. `resetToPicture` (runs once):
 *   1. copies events and tournaments into backup tables (events_backup_20261201,
 *      tournaments_backup_20261201), so the app's old data can still be recovered;
 *   2. deletes every event and tournament except "EPL SEA Season 21" and its
 *      matches, queueing the matching Google Calendar events for deletion;
 *   3. adds the 39 tournaments below, not attended, except ones the admin had
 *      already switched on under a matching name.
 *
 * `tba: true` = dates shown as "??" in the picture: the range covers the months given.
 */
import type { D1Database } from './shared'

const SOURCE = 'Source: tournament calendar by @xnick123 (29 Nov 2026). Planned dates are always subject to change.'

interface Seed { name: string; start: string; end: string; tba?: boolean; note?: string }

export const PICTURE: Seed[] = [
  // 2026
  { name: 'BLAST SLAM IX', start: '2026-11-20', end: '2026-11-29' },
  { name: 'DreamLeague Season 30', start: '2026-12-02', end: '2026-12-13' },
  { name: 'EPL Masters IV', start: '2026-12-08', end: '2026-12-28' },
  { name: '1win Essence IV (postponed)', start: '2026-11-03', end: '2026-11-14', tba: true, note: 'Postponed. The original dates (3–14 Nov 2026) were dropped; new dates not announced.' },
  // 2027
  { name: 'DreamLeague Season 31 Qualifiers', start: '2027-01-02', end: '2027-01-08' },
  { name: 'FISSURE Tournament #1', start: '2027-01-09', end: '2027-01-17' },
  { name: 'DreamLeague Division 2 Series 6', start: '2027-01-09', end: '2027-01-18' },
  { name: 'DreamLeague Season 31', start: '2027-01-20', end: '2027-01-31' },
  { name: 'ESL One Munich Qualifiers', start: '2027-01-30', end: '2027-02-07' },
  { name: 'FISSURE Tournament #2', start: '2027-02-05', end: '2027-02-14' },
  { name: 'BLAST SLAM X', start: '2027-02-16', end: '2027-02-28' },
  { name: 'PGL Wallachia Season 10', start: '2027-03-02', end: '2027-03-14' },
  { name: 'DreamLeague Season 32 Qualifiers', start: '2027-03-19', end: '2027-03-27' },
  { name: 'Clavision x DOTA PIT Season 3', start: '2027-03-21', end: '2027-03-28' },
  { name: 'ESL One Munich', start: '2027-04-04', end: '2027-04-11' },
  { name: 'DreamLeague Division 2 Series 7', start: '2027-04-13', end: '2027-04-24' },
  { name: 'FISSURE Tournament #3', start: '2027-04-16', end: '2027-04-25' },
  { name: 'DreamLeague Season 32', start: '2027-04-26', end: '2027-05-09' },
  { name: 'PGL Wallachia Season 11', start: '2027-05-11', end: '2027-05-23' },
  { name: 'BLAST SLAM XI', start: '2027-05-25', end: '2027-06-06' },
  { name: 'FISSURE Tournament #4', start: '2027-07-25', end: '2027-08-01' },
  { name: 'BLAST SLAM XII', start: '2027-09-17', end: '2027-09-26' },
  { name: 'PGL Wallachia Season 12', start: '2027-10-19', end: '2027-10-31' },
  { name: 'EPT Tier 2 Tournament #1', start: '2027-09-01', end: '2027-10-31', tba: true, note: 'Dates not announced (September–October 2027).' },
  { name: 'FISSURE Tournament #5', start: '2027-11-03', end: '2027-11-14' },
  { name: 'EPT Tier 2 Tournament #2', start: '2027-11-01', end: '2027-11-30', tba: true, note: 'Dates not announced (November 2027).' },
  { name: 'EPT Tier 1 Tournament', start: '2027-11-01', end: '2027-12-31', tba: true, note: 'Dates not announced (November–December 2027).' },
  { name: 'Esports Nations Cup', start: '2027-11-07', end: '2027-12-05' },
  { name: 'BLAST SLAM XII', start: '2027-12-07', end: '2027-12-19', note: 'Listed as “BLAST SLAM XII” a second time in the source.' },
  { name: 'FISSURE Tournament #6', start: '2027-12-01', end: '2027-12-31', tba: true, note: 'Dates not announced (December 2027).' },
  // 2028
  { name: 'EPT Tier 2 Tournament #1', start: '2028-01-01', end: '2028-01-31', tba: true, note: 'Dates not announced (January 2028).' },
  { name: 'EPT Tier 1 Tournament #1', start: '2028-01-01', end: '2028-02-29', tba: true, note: 'Dates not announced (January–February 2028).' },
  { name: 'EPT Tier 2 Tournament #2', start: '2028-02-01', end: '2028-02-29', tba: true, note: 'Dates not announced (February 2028).' },
  { name: 'PGL Wallachia Season 13', start: '2028-03-01', end: '2028-03-12' },
  { name: 'EPT Tier 1 Tournament #2', start: '2028-03-01', end: '2028-04-30', tba: true, note: 'Dates not announced (March–April 2028).' },
  { name: 'EPT Tier 1 Tournament #3', start: '2028-04-01', end: '2028-05-31', tba: true, note: 'Dates not announced (April–May 2028).' },
  { name: 'PGL Wallachia Season 14', start: '2028-05-08', end: '2028-05-21' },
  { name: 'PGL Wallachia Season 15', start: '2028-10-17', end: '2028-10-29' },
  { name: 'PGL Wallachia Season 16 (?)', start: '2028-11-07', end: '2028-11-19', note: 'Not confirmed yet (marked “?” in the source).' },
]

const RESET_KEY = 'reset_to_picture_2026_12_01'
/** Kept through the reset (Naufal, 1 Dec 2026). */
const KEEP = 'EPL SEA Season 21'

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
/** For matching names loosely: "Dreamleague Season 31 SEA Qualifiers" = "DreamLeague Season 31 Qualifiers". */
const loose = (s: string) => s.toLowerCase().replace(/\bsea\b/g, '').replace(/[^a-z0-9]+/g, '')

export async function resetToPicture(db: D1Database, getState: (k: string) => Promise<string | null>, setState: (k: string, v: string) => Promise<void>) {
  if (await getState(RESET_KEY)) return

  // 1. Backup of everything as it was.
  await db.prepare('CREATE TABLE IF NOT EXISTS events_backup_20261201 AS SELECT * FROM events').run()
  await db.prepare('CREATE TABLE IF NOT EXISTS tournaments_backup_20261201 AS SELECT * FROM tournaments').run()

  // Remember which tournaments the admin had switched on, to carry that over by name.
  const { results: attended } = await db.prepare(
    "SELECT name FROM tournaments WHERE direborn_status IN ('planning', 'registered', 'playing') AND name != ?",
  ).bind(KEEP).all<{ name: string }>()
  const attendedNames = new Set(attended.map((t) => loose(t.name)))

  // 2. Delete everything except the kept tournament and its matches; remove them from Google too.
  const keepWhere = 'SELECT id FROM tournaments WHERE name = ?'
  await db.prepare(`INSERT OR IGNORE INTO google_deletes (google_id)
    SELECT google_id FROM events WHERE google_id IS NOT NULL AND (tournament_id IS NULL OR tournament_id NOT IN (${keepWhere}))`).bind(KEEP).run()
  await db.prepare(`INSERT OR IGNORE INTO google_deletes (google_id)
    SELECT google_id FROM tournaments WHERE google_id IS NOT NULL AND name != ?`).bind(KEEP).run()
  await db.prepare(`DELETE FROM events WHERE tournament_id IS NULL OR tournament_id NOT IN (${keepWhere})`).bind(KEEP).run()
  await db.prepare('DELETE FROM tournaments WHERE name != ?').bind(KEEP).run()

  // 3. The picture's tournaments.
  for (const t of PICTURE) {
    const on = attendedNames.has(loose(t.name))
    await db.prepare(
      `INSERT OR IGNORE INTO tournaments (id, name, start_date, end_date, notes, visibility, dates_tba, direborn_status, sync_pending)
       VALUES (?, ?, ?, ?, ?, 'public', ?, ?, 1)`,
    ).bind(`pic-${t.start.slice(0, 4)}-${slug(t.name)}-${t.start}`, t.name, t.start, t.end,
      [t.note, SOURCE].filter(Boolean).join('\n'), t.tba ? 1 : 0, on ? 'registered' : 'watching').run()
  }
  await setState(RESET_KEY, '1')
}

/**
 * Tier, prize pool and location for the picture's tournaments, where published
 * (checked 1 Dec 2026: Liquipedia "Upcoming" table, ESL / PGL / tournament
 * pages). Unknown values stay empty and can be filled in from the app.
 * Key: name|start date. Only empty fields are filled.
 */
const DETAILS: Record<string, { tier?: string; prize?: string; location?: string }> = {
  'BLAST SLAM IX|2026-11-20': { tier: 'Tier 1', prize: '$1,000,000' },
  'DreamLeague Season 30|2026-12-02': { tier: 'Tier 1', prize: '$750,000', location: 'Europe (online)' },
  'DreamLeague Season 31 Qualifiers|2027-01-02': { tier: 'Qualifier', location: 'Online' },
  'DreamLeague Division 2 Series 6|2027-01-09': { tier: 'Tier 3', location: 'Europe (online)' },
  'DreamLeague Season 31|2027-01-20': { tier: 'Tier 1', prize: '$750,000', location: 'Europe (online)' },
  'ESL One Munich Qualifiers|2027-01-30': { tier: 'Qualifier', location: 'Online' },
  'BLAST SLAM X|2027-02-16': { tier: 'Tier 1', prize: '$750,000', location: 'Europe' },
  'PGL Wallachia Season 10|2027-03-02': { tier: 'Tier 1', prize: '$1,000,000', location: 'Bucharest, Romania' },
  'DreamLeague Season 32 Qualifiers|2027-03-19': { tier: 'Qualifier', location: 'Online' },
  'Clavision x DOTA PIT Season 3|2027-03-21': { tier: 'Tier 1', location: 'China' },
  'ESL One Munich|2027-04-04': { tier: 'Tier 1', prize: '$1,000,000', location: 'Munich, Germany' },
  'DreamLeague Division 2 Series 7|2027-04-13': { tier: 'Tier 3', prize: '$50,000', location: 'Europe (online)' },
  'DreamLeague Season 32|2027-04-26': { tier: 'Tier 1', prize: '$750,000', location: 'Europe (online)' },
  'PGL Wallachia Season 11|2027-05-11': { tier: 'Tier 1', prize: '$1,000,000', location: 'Bucharest, Romania' },
  'BLAST SLAM XI|2027-05-25': { tier: 'Tier 1', prize: '$750,000', location: 'Malta' },
  'PGL Wallachia Season 12|2027-10-19': { tier: 'Tier 1', prize: '$1,000,000' },
  'Esports Nations Cup|2027-11-07': { tier: 'Tier 1', prize: '$1,500,000' },
}

export async function addPictureDetails(db: D1Database, getState: (k: string) => Promise<string | null>, setState: (k: string, v: string) => Promise<void>) {
  if (await getState('picture_details_2026_12_01')) return
  for (const t of PICTURE) {
    const d = DETAILS[`${t.name}|${t.start}`]
    if (!d) continue
    await db.prepare(`UPDATE tournaments SET tier = COALESCE(tier, ?), prize = COALESCE(prize, ?), location = COALESCE(location, ?), sync_pending = 1
      WHERE id = ?`).bind(d.tier ?? null, d.prize ?? null, d.location ?? null, `pic-${t.start.slice(0, 4)}-${slug(t.name)}-${t.start}`).run()
  }
  await setState('picture_details_2026_12_01', '1')
}

/**
 * EPL SEA Season 21 group stage, from Jon's "DIREBORN December Schedule"
 * (posted 6 Dec 2026). Times in WIB (SGT is one hour later). Added once, under
 * the tournament "EPL SEA Season 21"; a match is skipped if that tournament
 * already has one on the same day against the same opponent.
 */
const EPL21_GROUPS: { date: string; time: string; opponent: string }[] = [
  { date: '2026-12-08', time: '14:00', opponent: 'Cloud Rising' },
  { date: '2026-12-09', time: '17:00', opponent: 'Resp Gaming' },
  { date: '2026-12-10', time: '14:00', opponent: 'Su4 Gaming' },
  { date: '2026-12-11', time: '11:00', opponent: 'Nemesis Academy' },
  { date: '2026-12-12', time: '17:00', opponent: 'Execration' },
  { date: '2026-12-14', time: '11:00', opponent: 'Yangon Galacticos' },
  { date: '2026-12-15', time: '14:00', opponent: 'Ryvex Esports' },
]

export async function addEpl21Groups(db: D1Database, getState: (k: string) => Promise<string | null>, setState: (k: string, v: string) => Promise<void>) {
  if (await getState('epl21_group_stage_2026_12_07')) return
  const t = await db.prepare("SELECT id, name, visibility FROM tournaments WHERE name = 'EPL SEA Season 21'").first<{ id: string; name: string; visibility: string }>()
  if (t) {
    for (const m of EPL21_GROUPS) {
      await db.prepare(`INSERT INTO events (id, date, time, type, title, detail, opponent, visibility, tournament_id)
        SELECT ?, ?, ?, 'tournament', ?, ?, ?, ?, ?
        WHERE NOT EXISTS (SELECT 1 FROM events WHERE date = ? AND lower(COALESCE(opponent, '')) = lower(?)
          AND (tournament_id = ? OR lower(title) = lower(?)))`)
        .bind(`epl21-gs-${m.date}`, m.date, m.time, t.name, `Group stage vs ${m.opponent} · Bo3`, m.opponent, t.visibility, t.id,
          m.date, m.opponent, t.id, t.name).run()
    }
    await db.prepare("UPDATE tournaments SET direborn_status = 'playing', sync_pending = 1 WHERE id = ? AND direborn_status != 'playing'").bind(t.id).run()
  }
  await setState('epl21_group_stage_2026_12_07', '1')
}

/**
 * Naufal, 7 Dec 2026: drop the long "EPL SEA Season 21" bar (8–27 Dec) and show
 * the playoffs (25–27 Dec) instead. The group stage matches stay as matches
 * (no longer linked to a tournament); the old bar is removed from Google too.
 */
export async function splitEpl21(db: D1Database, getState: (k: string) => Promise<string | null>, setState: (k: string, v: string) => Promise<void>) {
  if (await getState('epl21_playoffs_2026_12_07')) return
  const old = await db.prepare("SELECT id, google_id, visibility FROM tournaments WHERE name = 'EPL SEA Season 21'").first<{ id: string; google_id: string | null; visibility: string }>()
  if (old) {
    await db.prepare('UPDATE events SET tournament_id = NULL WHERE tournament_id = ?').bind(old.id).run()
    if (old.google_id) await db.prepare('INSERT OR IGNORE INTO google_deletes (google_id) VALUES (?)').bind(old.google_id).run()
    await db.prepare('DELETE FROM tournaments WHERE id = ?').bind(old.id).run()
  }
  await db.prepare(`INSERT OR IGNORE INTO tournaments (id, name, start_date, end_date, format, notes, visibility, direborn_status, sync_pending)
    VALUES ('epl21-playoffs', 'EPL SEA Season 21 Playoffs', '2026-12-25', '2026-12-27', ?, ?, ?, 'registered', 1)`)
    .bind('Playoffs after the group stage (8–15 Dec, Bo3)', 'Group stage matches are on the calendar from 8 to 15 Dec.', old?.visibility ?? 'public').run()
  await setState('epl21_playoffs_2026_12_07', '1')
}

/**
 * EPL SEA Season 21 group stage, new schedule (sheet shared 11 Dec 2026, times
 * in SGT; stored in WIB = SGT − 1 h). Each Direborn match is found by opponent
 * and moved; missing ones are added back. Results from the sheet are entered
 * where the app has none yet.
 */
const EPL21_NEW: { date: string; time: string; opponent: string; us?: number; them?: number }[] = [
  { date: '2026-12-09', time: '17:00', opponent: 'Resp Gaming', us: 2, them: 0 },
  { date: '2026-12-10', time: '14:00', opponent: 'Su4 Gaming', us: 2, them: 0 },
  { date: '2026-12-14', time: '11:00', opponent: 'Yangon Galacticos' },
  { date: '2026-12-15', time: '14:00', opponent: 'Ryvex Esports' },
  { date: '2026-12-17', time: '14:00', opponent: 'Cloud Rising' },
  { date: '2026-12-18', time: '17:00', opponent: 'Execration' },
  { date: '2026-12-22', time: '14:00', opponent: 'Nemesis Academy' },
]

export async function rescheduleEpl21(db: D1Database, getState: (k: string) => Promise<string | null>, setState: (k: string, v: string) => Promise<void>) {
  if (await getState('epl21_reschedule_2026_12_11')) return
  for (const m of EPL21_NEW) {
    const row = await db.prepare(`SELECT id FROM events WHERE type = 'tournament' AND lower(title) = 'epl sea season 21'
      AND lower(COALESCE(opponent, '')) = lower(?) ORDER BY date LIMIT 1`).bind(m.opponent).first<{ id: string }>()
    if (row) {
      await db.prepare('UPDATE events SET date = ?, time = ?, sync_pending = 1 WHERE id = ?').bind(m.date, m.time, row.id).run()
      if (m.us != null) {
        await db.prepare(`UPDATE events SET score_us = ?, score_them = ?, status = 'played' WHERE id = ? AND score_us IS NULL`)
          .bind(m.us, m.them, row.id).run()
      }
    } else {
      await db.prepare(`INSERT OR IGNORE INTO events (id, date, time, type, title, detail, opponent, visibility, score_us, score_them, status)
        VALUES (?, ?, ?, 'tournament', 'EPL SEA Season 21', ?, ?, 'public', ?, ?, ?)`)
        .bind(`epl21-gs-${slug(m.opponent)}`, m.date, m.time, `Group stage vs ${m.opponent} · Bo3`, m.opponent,
          m.us ?? null, m.them ?? null, m.us != null ? 'played' : null).run()
    }
  }
  await setState('epl21_reschedule_2026_12_11', '1')
}
