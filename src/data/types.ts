export type EventType = 'tournament' | 'scrim' | 'practice' | 'other'

export type BookingStatus = 'confirmed' | 'pending' | 'played'

/** 'public' shows on the visitor pages; 'team' only on the admin's calendar. */
export type Visibility = 'public' | 'team'

export interface CalendarEvent {
  id: string
  date: string // YYYY-MM-DD
  time: string // HH:mm in WIB, or 'TBD'
  type: EventType
  title: string // "Scrim vs [Opponent A]", "[Tournament A]", "VOD review"
  detail: string // "Bo3", "Group stage R1 vs [Opponent] · Bo3"
  opponent?: string
  status?: BookingStatus // scrims only
  notes?: string
  /** Series result (scrims): games won / lost */
  scoreUs?: number
  scoreThem?: number
  /** Dota match IDs for Dotabuff/OpenDota links */
  matchIds?: string[]
  visibility?: Visibility
  /** Length in minutes; when missing, Bo format or 2 hours is assumed */
  durationMin?: number
  /** Tournament this match was added under */
  tournamentId?: string
  /** 'official' = tournament match from public data (read-only) */
  source?: 'official'
  /** Links an official event to its series for the match popup */
  seriesKey?: string
}

export type ScrimOutcome = 'win' | 'loss' | 'draw'

export interface ScrimResult {
  id: string
  date: string
  opponent: string
  games: number
  score: [number, number] // [Direborn, opponent]
}

export type Placement = 'first' | 'second' | 'top4' | 'top8' | 'out'

export interface TournamentResult {
  id: string
  date: string
  tournament: string
  stage: string
  score: [number, number]
  placement: Placement
}

export type UpcomingStatus = 'live' | 'registered' | 'signup'

export interface UpcomingTournament {
  id: string
  name: string
  stage: string
  date: string
  status: UpcomingStatus
  signupBy?: string
}

export interface NextMatch {
  opponent: string
  tournament: string
  format: string
  start: string // ISO date-time with offset
}

/** Is Direborn in this tournament? */
export type DirebornStatus = 'watching' | 'planning' | 'registered' | 'playing' | 'not_attending'

/** A tournament on the circuit; Direborn's matches in it are 'tournament' events. */
export interface Tournament {
  id: string
  name: string
  startDate: string
  endDate?: string
  /** e.g. "Groups Bo2, playoffs Bo3, grand final Bo5" */
  format?: string
  prize?: string
  location?: string
  link?: string
  notes?: string
  /** Final placing once it's over, e.g. "Champions", "3rd–4th" */
  placement?: string
  /** Exact dates not announced; startDate–endDate covers the expected months */
  datesTba?: boolean
  /** "Tier 1", "Tier 2", "Tier 3", "Tier 4" or "Qualifier" */
  tier?: string
  direbornStatus: DirebornStatus
  visibility: Visibility
}
