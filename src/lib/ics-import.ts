import ICAL from "ical.js";
import { addDays, format } from "date-fns";
import { parseCalendarImport, birthdayName, type CalendarImport } from "./calendar-model";

// Expand into dated entries because LifeOS's simpler repeat rules cannot represent
// every RRULE, exception, timezone or COUNT faithfully.
export function parseIcsImport(text: string, year: number): CalendarImport {
  if (!Number.isInteger(year) || year < 1900 || year > 2200)
    throw new Error("Choose an import year between 1900 and 2200.");
  let root: InstanceType<typeof ICAL.Component>;
  try {
    root = new ICAL.Component(ICAL.parse(text.replace(/^\uFEFF/, "")));
  } catch {
    throw new Error("This file is not a valid iCalendar (.ics) file.");
  }
  if (root.name !== "vcalendar") throw new Error("Choose a calendar exported as an .ics file.");
  const name = String(root.getFirstPropertyValue("x-wr-calname") || "Imported calendar").slice(
    0,
    100,
  );
  const events: CalendarImport["events"] = [];
  const components = root.getAllSubcomponents("vevent");
  if (!components.length) throw new Error("This ICS file contains no events.");
  if (components.length > 10000)
    throw new Error("Export a smaller calendar with fewer than 10,000 event records.");
  const chosen = new Map<string, InstanceType<typeof ICAL.Component>>();
  for (const component of components) {
    const uid = String(component.getFirstPropertyValue("uid") || "");
    if (!uid) throw new Error("An event is missing its UID. Export the calendar again and retry.");
    const key = `${uid}:${component.getFirstPropertyValue("recurrence-id") || "master"}`;
    const previous = chosen.get(key);
    if (
      !previous ||
      Number(component.getFirstPropertyValue("sequence") || 0) >=
        Number(previous.getFirstPropertyValue("sequence") || 0)
    )
      chosen.set(key, component);
  }
  const records = [...chosen.values()];
  const masters = new Set(
    records
      .filter((component) => !component.hasProperty("recurrence-id"))
      .map((component) => String(component.getFirstPropertyValue("uid"))),
  );
  const exceptions = new Map<string, InstanceType<typeof ICAL.Component>[]>();
  for (const component of records) {
    if (component.hasProperty("recurrence-id")) {
      const uid = String(component.getFirstPropertyValue("uid"));
      exceptions.set(uid, [...(exceptions.get(uid) ?? []), component]);
    }
  }
  for (const component of records) {
    if (
      component.hasProperty("recurrence-id") &&
      !component.hasProperty("dtstart") &&
      String(component.getFirstPropertyValue("status")).toUpperCase() === "CANCELLED"
    )
      component.addPropertyWithValue("dtstart", component.getFirstPropertyValue("recurrence-id"));
  }
  const convert = (
    time: InstanceType<typeof ICAL.Time>,
    item: InstanceType<typeof ICAL.Event>,
    property: string,
  ) => {
    if (time.isDate) return new Date(time.year, time.month - 1, time.day);
    const tzid = item.component.getFirstProperty(property)?.getParameter("tzid");
    if (time.zone.tzid !== "floating" && time.zone.tzid !== "local") return time.toJSDate();
    if (!tzid)
      return new Date(time.year, time.month - 1, time.day, time.hour, time.minute, time.second);
    // Exports often omit VTIMEZONE. Resolve IANA names using the browser's timezone database.
    let formatter: Intl.DateTimeFormat;
    try {
      formatter = new Intl.DateTimeFormat("en-CA", {
        timeZone: String(tzid),
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      });
    } catch {
      throw new Error(
        `Unsupported time zone: ${tzid}. Export with timezone definitions and retry.`,
      );
    }
    const wall = Date.UTC(time.year, time.month - 1, time.day, time.hour, time.minute, time.second);
    let instant = wall;
    for (let i = 0; i < 4; i++) {
      const parts = Object.fromEntries(
        formatter.formatToParts(new Date(instant)).map((part) => [part.type, part.value]),
      );
      const represented = Date.UTC(
        +parts.year,
        +parts.month - 1,
        +parts.day,
        +parts.hour,
        +parts.minute,
        +parts.second,
      );
      const correction = wall - represented;
      instant += correction;
      if (!correction) break;
    }
    return new Date(instant);
  };
  const emit = (
    item: InstanceType<typeof ICAL.Event>,
    start: InstanceType<typeof ICAL.Time>,
    end: InstanceType<typeof ICAL.Time>,
    key: string,
  ) => {
    if (String(item.component.getFirstPropertyValue("status")).toUpperCase() === "CANCELLED")
      return;
    const from = convert(start, item, "dtstart");
    const until = convert(end, item, item.component.hasProperty("dtend") ? "dtend" : "dtstart");
    // DTEND is exclusive, including midnight endings on timed events.
    const inclusive = start.isDate ? addDays(until, -1) : new Date(until.getTime() - 1);
    const endDate = inclusive < from ? from : inclusive;
    const entry: CalendarImport["events"][number] = {
      key,
      calendar: "imported",
      title: (item.summary || "Untitled event").slice(0, 300),
      kind: "event",
      start_date: format(from, "yyyy-MM-dd"),
      end_date: format(endDate, "yyyy-MM-dd"),
      start_time: start.isDate ? null : format(from, "HH:mm"),
      end_time: start.isDate || until <= from ? null : format(until, "HH:mm"),
      color: null,
      display: "event",
      notes: item.description || "",
      location: item.location || "",
      recurrence: null,
      excluded_dates: [],
      needs_review: false,
    };
    // The calendar stores minute precision; very short events have no meaningful end time.
    if (
      entry.start_date === entry.end_date &&
      entry.end_time &&
      entry.end_time <= entry.start_time!
    ) {
      entry.end_time = null;
      entry.needs_review = true;
      entry.notes += `${entry.notes ? "\n\n" : ""}Original end: ${format(until, "yyyy-MM-dd HH:mm")}`;
    }
    events.push(entry);
    if (
      /\bbirthdays?\b/i.test(name) &&
      start.isDate &&
      entry.start_date === entry.end_date &&
      !/\b(party|dinner|brunch|celebration|celebrate|drinks|lunch|trip|weekend)\b/i.test(
        entry.title,
      )
    ) {
      entry.title = birthdayName(entry.title);
      entry.display = "header";
      entry.color = "#dc2626";
    }
    if (events.length > 10000)
      throw new Error("This import exceeds 10,000 events. Export a smaller calendar.");
  };
  for (const component of records) {
    const item = new ICAL.Event(component, { exceptions: [] });
    if (item.isRecurrenceException() && masters.has(item.uid)) continue;
    if (!component.hasProperty("dtstart")) {
      if (String(component.getFirstPropertyValue("status")).toUpperCase() === "CANCELLED") continue;
      throw new Error(`“${item.summary || "An event"}” has no start date.`);
    }
    if (!item.isRecurring()) {
      emit(item, item.startDate, item.endDate, `${item.uid}:${item.recurrenceId || "single"}`);
      continue;
    }
    const master = new ICAL.Event(component, {
      exceptions: exceptions.get(item.uid) ?? [],
    });
    const iterator = master.iterator();
    let iterations = 0;
    while (true) {
      if (++iterations > 100000)
        throw new Error(
          "A repeating event is too large to expand safely. Export a shorter date range.",
        );
      const next = iterator.next();
      if (!next || next.year > year + 1) break;
      const details = master.getOccurrenceDetails(next);
      const start = convert(details.startDate, details.item, "dtstart");
      const end = convert(
        details.endDate,
        details.item,
        details.item.component.hasProperty("dtend") ? "dtend" : "dtstart",
      );
      if (
        start < new Date(year + 1, 0, 1) &&
        (end > new Date(year, 0, 1) || start >= new Date(year, 0, 1))
      )
        emit(details.item, details.startDate, details.endDate, `${item.uid}:${next.toString()}`);
    }
  }
  return parseCalendarImport({
    version: 1,
    source: `iCalendar: ${name}`,
    calendars: [{ key: "imported", name, color: "#2563eb" }],
    events,
    notes: [],
  });
}
