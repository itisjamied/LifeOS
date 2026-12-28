export type CalendarVisiblePeriod = { date: string; top: number; bottom: number };

// Use a stable point near the top of the unobscured calendar. Opening notes should
// not change the month just because the lower half of the viewport became covered.
export function visibleCalendarDate(
  periods: CalendarVisiblePeriod[],
  visibleBottom: number,
): string | null {
  const anchor = Math.min(120, visibleBottom / 2);
  let nearest: { date: string; distance: number } | null = null;
  for (const period of periods) {
    if (period.bottom <= 0 || period.top >= visibleBottom || period.bottom <= period.top) continue;
    const distance = Math.max(period.top - anchor, anchor - period.bottom, 0);
    if (!nearest || distance < nearest.distance) nearest = { date: period.date, distance };
  }
  return nearest?.date ?? null;
}
