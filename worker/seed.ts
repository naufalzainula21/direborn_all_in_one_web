/**
 * Tournament calendar 2026–2028, from the community schedule by @xnick123
 * (dated 2026-11-29; planned dates are subject to change). Loaded once into the
 * tournaments table. Events that were already on the team calendar are left out:
 * DreamLeague Season 30, DreamLeague S31 qualifiers + main event, ESL One Munich
 * qualifiers + main event, DreamLeague Season 32. 1win Essence IV is postponed
 * with no new date, so it isn't added.
 *
 * `tba: true` = exact dates not announced: the range covers the months given.
 */
import type { D1Database } from './shared'

export const SEED_KEY = 'seed_tournaments_2026_11_29'
const SOURCE = 'Source: community tournament calendar by @xnick123 (29 Nov 2026). Planned dates are always subject to change.'

interface Seed { name: string; start: string; end: string; tba?: boolean; note?: string }

export const SEED: Seed[] = [
  // 2026
  { name: 'BLAST SLAM IX', start: '2026-11-20', end: '2026-11-29' },
  { name: 'EPL Masters IV', start: '2026-12-08', end: '2026-12-28' },
  // 2027
  { name: 'FISSURE Tournament #1', start: '2027-01-09', end: '2027-01-17' },
  { name: 'DreamLeague Division 2 Series 6', start: '2027-01-09', end: '2027-01-18' },
  { name: 'FISSURE Tournament #2', start: '2027-02-05', end: '2027-02-14' },
  { name: 'BLAST SLAM X', start: '2027-02-16', end: '2027-02-28' },
  { name: 'PGL Wallachia Season 10', start: '2027-03-02', end: '2027-03-14' },
  { name: 'DreamLeague Season 32 Qualifiers', start: '2027-03-19', end: '2027-03-27' },
  { name: 'Clavision x DOTA PIT Season 3', start: '2027-03-21', end: '2027-03-28' },
  { name: 'DreamLeague Division 2 Series 7', start: '2027-04-13', end: '2027-04-24' },
  { name: 'FISSURE Tournament #3', start: '2027-04-16', end: '2027-04-25' },
  { name: 'PGL Wallachia Season 11', start: '2027-05-11', end: '2027-05-23' },
  { name: 'BLAST SLAM XI', start: '2027-05-25', end: '2027-06-06' },
  { name: 'FISSURE Tournament #4', start: '2027-07-25', end: '2027-08-01' },
  { name: 'BLAST SLAM XII', start: '2027-09-17', end: '2027-09-26' },
  { name: 'EPT Tier 2 Tournament #1 (2027)', start: '2027-09-01', end: '2027-10-31', tba: true, note: 'Expected September–October 2027.' },
  { name: 'PGL Wallachia Season 12', start: '2027-10-19', end: '2027-10-31' },
  { name: 'FISSURE Tournament #5', start: '2027-11-03', end: '2027-11-14' },
  { name: 'Esports Nations Cup', start: '2027-11-07', end: '2027-12-05' },
  { name: 'EPT Tier 2 Tournament #2 (2027)', start: '2027-11-01', end: '2027-11-30', tba: true, note: 'Expected November 2027.' },
  { name: 'EPT Tier 1 Tournament (2027)', start: '2027-11-01', end: '2027-12-31', tba: true, note: 'Expected November–December 2027.' },
  { name: 'BLAST SLAM XIII', start: '2027-12-07', end: '2027-12-19', note: 'Listed as a second “BLAST SLAM XII” in the source; most likely BLAST SLAM XIII.' },
  { name: 'FISSURE Tournament #6', start: '2027-12-01', end: '2027-12-31', tba: true, note: 'Expected December 2027.' },
  // 2028
  { name: 'EPT Tier 2 Tournament #1 (2028)', start: '2028-01-01', end: '2028-01-31', tba: true, note: 'Expected January 2028.' },
  { name: 'EPT Tier 1 Tournament #1 (2028)', start: '2028-01-01', end: '2028-02-29', tba: true, note: 'Expected January–February 2028.' },
  { name: 'EPT Tier 2 Tournament #2 (2028)', start: '2028-02-01', end: '2028-02-29', tba: true, note: 'Expected February 2028.' },
  { name: 'PGL Wallachia Season 13', start: '2028-03-01', end: '2028-03-12' },
  { name: 'EPT Tier 1 Tournament #2 (2028)', start: '2028-03-01', end: '2028-04-30', tba: true, note: 'Expected March–April 2028.' },
  { name: 'EPT Tier 1 Tournament #3 (2028)', start: '2028-04-01', end: '2028-05-31', tba: true, note: 'Expected April–May 2028.' },
  { name: 'PGL Wallachia Season 14', start: '2028-05-08', end: '2028-05-21' },
  { name: 'PGL Wallachia Season 15', start: '2028-10-17', end: '2028-10-29' },
  { name: 'PGL Wallachia Season 16', start: '2028-11-07', end: '2028-11-19', note: 'Not confirmed yet (marked “?” in the source).' },
]

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Insert the list once. Safe to call repeatedly: ids are fixed and inserts are ignored if present. */
export async function seedTournaments(db: D1Database, getState: (k: string) => Promise<string | null>, setState: (k: string, v: string) => Promise<void>) {
  if (await getState(SEED_KEY)) return
  for (const t of SEED) {
    await db.prepare(
      `INSERT OR IGNORE INTO tournaments (id, name, start_date, end_date, notes, visibility, dates_tba, sync_pending)
       VALUES (?, ?, ?, ?, ?, 'public', ?, 1)`,
    ).bind(`seed-${slug(t.name)}`, t.name, t.start, t.end, [t.note, SOURCE].filter(Boolean).join('\n'), t.tba ? 1 : 0).run()
  }
  await setState(SEED_KEY, '1')
}
