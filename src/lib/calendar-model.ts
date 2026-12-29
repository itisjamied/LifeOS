import {
  addDays,
  addMonths,
  addYears,
  differenceInCalendarDays,
  differenceInCalendarMonths,
  differenceInCalendarYears,
  endOfMonth,
  format,
  isValid,
  parseISO,
  startOfWeek,
} from "date-fns";

export type CalendarCategory = {
  id: string;
  user_id: string;
  name: string;
  color: string;
  sort_order: number;
};
export type RepeatRule = {
  frequency: "daily" | "weekly" | "monthly" | "yearly";
  interval: number;
  until: string | null;
  weekdays: number[];
};
export type UploadedCalendarImage = {
  id: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  storage_path: string;
};
export type LibraryCalendarImage =
  | {
      id: string;
      file_name: string;
      source: "giphy";
      source_id: string;
    }
  | {
      id: string;
      file_name: string;
      source: "unsplash";
      source_id: string;
      url: string;
      author: string;
      author_url: string;
      page_url: string;
    };
export type CalendarImage = UploadedCalendarImage | LibraryCalendarImage;
export const CALENDAR_IMAGE_LIMIT = 12;
export const CALENDAR_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const CALENDAR_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
export function validateCalendarImageFile(file: {
  type: string;
  size: number;
  name: string;
}): string | null {
  if (!CALENDAR_IMAGE_TYPES.includes(file.type)) return "Choose a JPG, PNG, WebP or GIF image.";
  if (file.size <= 0 || file.size > CALENDAR_IMAGE_MAX_BYTES)
    return "Images must be smaller than 10 MB.";
  if (!file.name || file.name.length > 255)
    return "Choose an image with a filename shorter than 256 characters.";
  return null;
}
export type CalendarEvent = {
  id: string;
  user_id: string;
  calendar_id: string;
  title: string;
  kind: "event" | "plan" | "observance";
  start_date: string;
  end_date: string;
  start_time: string | null;
  end_time: string | null;
  color: string | null;
  display?: "auto" | "event" | "header" | "background";
  notes: string;
  location: string;
  recurrence: RepeatRule | null;
  excluded_dates: string[];
  needs_review: boolean;
  source: string | null;
  import_key: string | null;
  images?: CalendarImage[];
};
export type CalendarNote = {
  id: string;
  user_id: string;
  scope: "month" | "week" | "day";
  period_start: string;
  content: string;
  needs_review: boolean;
  source: string | null;
};
export type Occurrence = CalendarEvent & {
  occurrence_date: string;
  occurrence_end: string;
  key: string;
};
export type CalendarView = "year" | "horizontal" | "week" | "day";
export type CalendarData = {
  calendars: CalendarCategory[];
  events: CalendarEvent[];
  notes: CalendarNote[];
};
export type CalendarImportImage = {
  id: string;
  event_key: string;
  file_name: string;
  mime_type: string;
  data_base64: string;
};
export type CalendarImport = {
  version: 1;
  source: string;
  calendars: { key: string; name: string; color: string }[];
  events: (Omit<
    CalendarEvent,
    "id" | "user_id" | "calendar_id" | "source" | "import_key" | "images"
  > & {
    key: string;
    calendar: string;
  })[];
  notes: Omit<CalendarNote, "id" | "user_id" | "source">[];
  image_assets?: CalendarImportImage[];
};
export const iso = (date: Date) => format(date, "yyyy-MM-dd");
export const monday = (date: Date) => startOfWeek(date, { weekStartsOn: 1 });
export const COLORS = [
  "#2563eb",
  "#60a5fa",
  "#8b5cf6",
  "#db2777",
  "#059669",
  "#d97706",
  "#64748b",
  "#dc2626",
];
export const DEFAULT_CALENDARS = [
  { name: "Work", color: "#2563eb" },
  { name: "Admin days", color: "#60a5fa" },
  { name: "Holidays & observances", color: "#8b5cf6" },
  { name: "Maintenance & beauty", color: "#db2777" },
  { name: "Outings & plans", color: "#059669" },
  { name: "Personal", color: "#d97706" },
];
export function calendarEventColors(event: CalendarEvent, calendars: CalendarCategory[]) {
  const calendar =
    calendars.find((category) => category.id === event.calendar_id)?.color ?? "#64748b";
  return {
    calendar,
    entry: event.color ?? (isBirthdayMarker(event, calendars) ? "#dc2626" : calendar),
  };
}

export function birthdayName(title: string) {
  return (
    title
      .replace(/🎂/gu, "")
      .trim()
      .replace(/^birthday\s*(?:of\s+|for\s+|[:—–-]\s*)/i, "")
      .replace(/(?:['’]s)?\s+(?:\d+(?:st|nd|rd|th)\s+)?birthday\s*[!.]?$/i, "")
      .trim() || title
  );
}
export function isBirthdayMarker(event: CalendarEvent, calendars: CalendarCategory[]) {
  const calendar = calendars.find((category) => category.id === event.calendar_id);
  return (
    !!calendar &&
    /\bbirthdays?\b/i.test(calendar.name) &&
    !event.start_time &&
    event.start_date === event.end_date &&
    !/\b(party|dinner|brunch|celebration|celebrate|drinks|lunch|trip|weekend)\b/i.test(event.title)
  );
}
export function normalizeCalendarEntry(
  event: CalendarEvent,
  calendars: CalendarCategory[],
): CalendarEvent {
  const birthday = isBirthdayMarker(event, calendars);
  const display =
    event.kind === "observance" && (!event.display || event.display === "auto")
      ? calendarEventDisplay(event, calendars)
      : event.display;
  return {
    ...event,
    title: birthday ? birthdayName(event.title) : event.title,
    kind: "event",
    needs_review: false,
    display,
  };
}

export function calendarScheduleGroup(event: CalendarEvent, events: CalendarEvent[]) {
  const peers = events.filter(
    (candidate) =>
      candidate.user_id === event.user_id &&
      candidate.calendar_id === event.calendar_id &&
      candidate.source === event.source &&
      !candidate.start_time,
  );
  const family = (candidate: CalendarEvent) => candidate.import_key?.match(/^(work|admin)-/)?.[1];
  const related = peers.find((candidate) => candidate.title === event.title && family(candidate));
  const group = family(event) ?? (related ? family(related) : undefined);
  if (!group || event.start_time) return null;
  const titles = new Set(
    peers.filter((candidate) => family(candidate) === group).map((candidate) => candidate.title),
  );
  const members = peers.filter(
    (candidate) =>
      family(candidate) === group || (!candidate.import_key && titles.has(candidate.title)),
  );
  return { label: group === "work" ? "workdays" : "admin days", events: members };
}

export function calendarDraftScope(
  draft: CalendarEvent,
  original: CalendarEvent,
  occurrence: Occurrence,
  single: boolean,
): CalendarEvent {
  return {
    ...draft,
    start_date: single ? occurrence.occurrence_date : original.start_date,
    end_date: single ? occurrence.occurrence_end : original.end_date,
    recurrence: single ? null : original.recurrence,
  };
}

export function calendarEventDisplay(event: CalendarEvent, calendars: CalendarCategory[]) {
  // Timed appointments always retain their event bar, including those in a work calendar.
  if (event.start_time) return "event";
  if (event.display && event.display !== "auto") return event.display;
  if (isBirthdayMarker(event, calendars)) return "header";
  // Keep covers visible unless the user explicitly chooses a quieter display.
  if (event.images?.length) return "event";
  if (event.kind === "observance" || /\bpay\s*day\b/i.test(event.title)) return "header";
  const calendar = calendars.find((category) => category.id === event.calendar_id);
  if (
    calendar &&
    /^(work|admin days?)$/i.test(calendar.name.trim()) &&
    /^(work(?:\s*[—–-]|\s+days?\b|\s*week\b|$)|admin days?\b)/i.test(event.title.trim())
  )
    return "background";
  return "event";
}

export function calendarDayHighlights(
  date: string,
  occurrences: Occurrence[],
  calendars: CalendarCategory[],
) {
  const markers = occurrences.filter(
    (event) =>
      event.occurrence_date <= date &&
      event.occurrence_end >= date &&
      calendarEventDisplay(event, calendars) !== "event",
  );
  const colors = (events: Occurrence[]) => [
    ...new Set(events.map((event) => calendarEventColors(event, calendars).entry)),
  ];
  return {
    markers,
    headerColors: colors(markers),
    backgroundColors: colors(
      markers.filter((event) => calendarEventDisplay(event, calendars) === "background"),
    ),
  };
}
export function notePeriod(scope: CalendarNote["scope"], date: Date) {
  return scope === "month"
    ? format(date, "yyyy-MM-01")
    : scope === "week"
      ? iso(monday(date))
      : iso(date);
}
export function newEvent(date: string, calendarId: string): CalendarEvent {
  return {
    id: crypto.randomUUID(),
    user_id: "",
    calendar_id: calendarId,
    title: "",
    kind: "event",
    start_date: date,
    end_date: date,
    start_time: null,
    end_time: null,
    color: null,
    display: "auto",
    notes: "",
    location: "",
    recurrence: null,
    excluded_dates: [],
    needs_review: false,
    source: null,
    import_key: null,
    images: [],
  };
}
export function validDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    isValid(parseISO(value)) &&
    iso(parseISO(value)) === value
  );
}
export function validateEvent(event: CalendarEvent): string | null {
  if (!event.title.trim()) return "Give this entry a title.";
  if (!event.calendar_id) return "Choose a calendar.";
  if (
    event.display !== undefined &&
    !["auto", "event", "header", "background"].includes(event.display)
  )
    return "Choose a valid calendar display.";
  if (event.color !== null && !/^#[0-9a-f]{6}$/i.test(event.color))
    return "Choose a valid entry color.";
  if (!validDate(event.start_date) || !validDate(event.end_date)) return "Choose valid dates.";
  if (event.end_date < event.start_date) return "The end date must be on or after the start date.";
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (
    (event.start_time && !time.test(event.start_time)) ||
    (event.end_time && !time.test(event.end_time))
  )
    return "Choose valid times.";
  if (event.end_time && !event.start_time) return "Choose a start time or clear the end time.";
  if (
    event.start_date === event.end_date &&
    event.start_time &&
    event.end_time &&
    event.end_time <= event.start_time
  )
    return "The end time must be after the start time.";
  const rule = event.recurrence;
  if (rule) {
    if (!Number.isInteger(rule.interval) || rule.interval < 1 || rule.interval > 365)
      return "Repeat intervals must be between 1 and 365.";
    if (rule.until && (!validDate(rule.until) || rule.until < event.start_date))
      return "Repeats must end on or after the first date.";
    if (rule.frequency === "weekly" && !rule.weekdays.length)
      return "Choose at least one repeat day.";
  }
  return null;
}

// Date-only arithmetic keeps all-day schedules stable through daylight-saving changes.
// Monthly/yearly rules skip missing dates (Jan 31 never drifts to Feb 28).
export function expandEvents(events: CalendarEvent[], from: string, to: string): Occurrence[] {
  const result: Occurrence[] = [];
  for (const event of events) {
    const start = parseISO(event.start_date);
    const duration = differenceInCalendarDays(parseISO(event.end_date), start);
    const earliest = addDays(parseISO(from), -duration);
    const rule = event.recurrence;
    const emit = (date: Date) => {
      const key = iso(date);
      if (
        key < event.start_date ||
        key > to ||
        (rule?.until && key > rule.until) ||
        event.excluded_dates.includes(key)
      )
        return;
      const end = iso(addDays(date, duration));
      if (end < from) return;
      result.push({
        ...event,
        occurrence_date: key,
        occurrence_end: end,
        key: `${event.id}:${key}`,
      });
    };
    if (!rule) {
      emit(start);
      continue;
    }
    if (rule.frequency === "daily" || rule.frequency === "weekly") {
      for (
        let day = earliest > start ? earliest : start;
        iso(day) <= to && (!rule.until || iso(day) <= rule.until);
        day = addDays(day, 1)
      ) {
        const diff = differenceInCalendarDays(day, start);
        if (
          rule.frequency === "daily"
            ? diff % rule.interval === 0
            : Math.floor(differenceInCalendarDays(monday(day), monday(start)) / 7) %
                rule.interval ===
                0 && rule.weekdays.includes(day.getDay())
        )
          emit(day);
      }
    } else {
      const monthly = rule.frequency === "monthly";
      const distance = monthly
        ? differenceInCalendarMonths(earliest, start)
        : differenceInCalendarYears(earliest, start);
      for (
        let offset = Math.max(0, Math.floor(distance / rule.interval) * rule.interval);
        ;
        offset += rule.interval
      ) {
        const day = monthly ? addMonths(start, offset) : addYears(start, offset);
        if (iso(day) > to || (rule.until && iso(day) > rule.until)) break;
        if (day.getDate() === start.getDate() && (monthly || day.getMonth() === start.getMonth()))
          emit(day);
      }
    }
  }
  return result.sort(
    (a, b) =>
      a.occurrence_date.localeCompare(b.occurrence_date) ||
      (a.start_time ?? "").localeCompare(b.start_time ?? "") ||
      a.title.localeCompare(b.title),
  );
}

export function layoutSegments(occurrences: Occurrence[], dates: string[]) {
  const segments = occurrences
    .filter((e) => e.occurrence_date <= dates.at(-1)! && e.occurrence_end >= dates[0])
    .map((event) => ({
      event,
      start: Math.max(
        0,
        dates.findIndex((date) => date >= event.occurrence_date),
      ),
      end: dates.reduce((last, date, index) => (date <= event.occurrence_end ? index : last), -1),
      lane: 0,
    }))
    .sort(
      (a, b) => a.start - b.start || b.end - a.end || a.event.title.localeCompare(b.event.title),
    );
  const lanes: number[] = [];
  for (const segment of segments) {
    let lane = lanes.findIndex((end) => end < segment.start);
    if (lane < 0) lane = lanes.length;
    segment.lane = lane;
    lanes[lane] = segment.end;
  }
  return segments;
}

export function parseCalendarImport(value: unknown): CalendarImport {
  const fail = () => {
    throw new Error("This file is not a valid LifeOS calendar import.");
  };
  if (!value || typeof value !== "object") return fail();
  const doc = value as CalendarImport;
  if (
    doc.version !== 1 ||
    typeof doc.source !== "string" ||
    !doc.source.trim() ||
    !Array.isArray(doc.calendars) ||
    !Array.isArray(doc.events) ||
    !Array.isArray(doc.notes) ||
    doc.events.length > 10000 ||
    doc.notes.length > 1000
  )
    return fail();
  const keys = new Set<string>();
  for (const cal of doc.calendars) {
    if (
      !cal ||
      typeof cal.key !== "string" ||
      !cal.key ||
      keys.has(cal.key) ||
      typeof cal.name !== "string" ||
      !cal.name.trim() ||
      !/^#[0-9a-f]{6}$/i.test(cal.color)
    )
      return fail();
    keys.add(cal.key);
  }
  const events = new Set<string>();
  for (const event of doc.events) {
    if (
      !event ||
      typeof event.key !== "string" ||
      !event.key ||
      events.has(event.key) ||
      !keys.has(event.calendar) ||
      typeof event.title !== "string" ||
      typeof event.notes !== "string" ||
      typeof event.location !== "string" ||
      typeof event.needs_review !== "boolean" ||
      !["event", "plan", "observance"].includes(event.kind) ||
      (event.color !== null && !/^#[0-9a-f]{6}$/i.test(event.color)) ||
      !Array.isArray(event.excluded_dates) ||
      !event.excluded_dates.every(validDate)
    )
      return fail();
    if (
      event.recurrence &&
      (!["daily", "weekly", "monthly", "yearly"].includes(event.recurrence.frequency) ||
        !Array.isArray(event.recurrence.weekdays) ||
        !event.recurrence.weekdays.every((day) => Number.isInteger(day) && day >= 0 && day <= 6))
    )
      return fail();
    if (
      validateEvent({
        ...event,
        id: "import",
        user_id: "",
        source: doc.source,
        import_key: event.key,
        calendar_id: event.calendar,
      })
    )
      return fail();
    events.add(event.key);
  }
  if (doc.image_assets !== undefined) {
    if (!Array.isArray(doc.image_assets) || doc.image_assets.length > 120) return fail();
    const imageIds = new Set<string>();
    const imageCounts = new Map<string, number>();
    for (const asset of doc.image_assets) {
      if (
        !asset ||
        typeof asset.id !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(asset.id) ||
        imageIds.has(asset.id) ||
        !events.has(asset.event_key) ||
        typeof asset.file_name !== "string" ||
        typeof asset.data_base64 !== "string" ||
        !asset.data_base64.length ||
        asset.data_base64.length % 4 !== 0 ||
        !/^[A-Za-z0-9+/]*={0,2}$/.test(asset.data_base64)
      )
        return fail();
      const size =
        (asset.data_base64.length * 3) / 4 -
        (asset.data_base64.endsWith("==") ? 2 : asset.data_base64.endsWith("=") ? 1 : 0);
      if (validateCalendarImageFile({ type: asset.mime_type, name: asset.file_name, size }))
        return fail();
      const count = (imageCounts.get(asset.event_key) ?? 0) + 1;
      if (count > CALENDAR_IMAGE_LIMIT) return fail();
      imageIds.add(asset.id);
      imageCounts.set(asset.event_key, count);
    }
  }
  const notes = new Set<string>();
  for (const note of doc.notes) {
    if (
      !note ||
      !["month", "week", "day"].includes(note.scope) ||
      !validDate(note.period_start) ||
      typeof note.content !== "string" ||
      typeof note.needs_review !== "boolean" ||
      notePeriod(note.scope, parseISO(note.period_start)) !== note.period_start
    )
      return fail();
    const key = `${note.scope}:${note.period_start}`;
    if (notes.has(key)) return fail();
    notes.add(key);
  }
  return doc;
}
