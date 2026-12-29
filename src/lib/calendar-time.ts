/** Local wall-clock formatting: no timezone conversion and no seconds in the UI. */
export function calendarTimeInputValue(value: string | null | undefined): string {
  if (!value) return "";
  const match = /^(\d{2}):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?$/.exec(value);
  if (!match || Number(match[1]) > 23) return "";
  return `${match[1]}:${match[2]}`;
}
export function formatCalendarTime(value: string | null | undefined): string {
  const time = calendarTimeInputValue(value);
  if (!time) return "";
  const hour = Number(time.slice(0, 2));
  return `${hour % 12 || 12}:${time.slice(3)} ${hour < 12 ? "am" : "pm"}`;
}
