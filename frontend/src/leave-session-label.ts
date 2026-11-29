/** Presentation only. Availability and leave-day arithmetic remain server-owned. */
export function leaveSessionLabel(value: string): string {
  if (value === 'FULL_DAY') return 'Full day';
  if (value === 'AM') return 'Half day - morning (AM)';
  if (value === 'PM') return 'Half day - afternoon (PM)';
  return value ? value.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, char => char.toUpperCase()) : 'Session not reported';
}
