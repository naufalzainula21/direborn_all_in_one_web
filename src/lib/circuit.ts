import { upcomingEvents as circuitEvents, type DirebornStatus, type UpcomingEvent } from '../data/upcoming'

const PATH: DirebornStatus[] = ['qualified', 'open', 'watch']

/** Circuit events that haven't started yet (or have no date yet). */
export const circuitAhead = (today: string): UpcomingEvent[] => circuitEvents.filter((e) => !e.start || e.start >= today)

/** Events Direborn is in, or can still try to reach. */
export const direbornPath = (today: string): UpcomingEvent[] => circuitAhead(today).filter((e) => PATH.includes(e.direborn))

export const STATUS_TONE: Record<DirebornStatus, string> = {
  champion: 'champ', qualified: 'win', open: 'win', watch: 'est', invite: 'neutral', out: 'loss', unknown: 'neutral',
}
