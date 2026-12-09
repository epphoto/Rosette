// One rule for what a job's date means, shared by Pipeline, Calendar (server) and the job page, so an engagement
// can't look tentative on one screen and confirmed on another: a date is confirmed once the job is booked;
// before that it's the date the client asked for.
export type DateState = 'confirmed' | 'requested' | 'none'
export function dateState(stage: string, date: string): DateState {
  if (!date || stage === 'lost') return 'none'
  return stage === 'booked' ? 'confirmed' : 'requested'
}
export const calendarKind = (stage: string) => stage === 'booked' ? 'shoot' as const : 'request' as const
