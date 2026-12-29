import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs/promises";
import ts from "typescript";

// Test the same TypeScript model used by the app without adding a test runtime.
const source = await fs.readFile(new URL("../src/lib/calendar-model.ts", import.meta.url), "utf8");
const compiled = ts
  .transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  })
  .outputText.replace('from "date-fns"', `from ${JSON.stringify(import.meta.resolve("date-fns"))}`);
const {
  expandEvents,
  layoutSegments,
  calendarDayLists,
  calendarStripLayout,
  calendarAgendaGroup,
  compareCalendarAgenda,
  monday,
  iso,
  notePeriod,
  parseCalendarImport,
  validateEvent,
  validateCalendarImageFile,
  calendarEventColors,
  calendarEventDisplay,
  calendarDayHighlights,
  calendarScheduleGroup,
  calendarDraftScope,
  birthdayName,
  isBirthdayMarker,
  normalizeCalendarEntry,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
const base = {
  id: "test",
  user_id: "user",
  calendar_id: "calendar",
  title: "Entry",
  kind: "event",
  start_date: "2027-01-01",
  end_date: "2027-01-01",
  start_time: null,
  end_time: null,
  color: null,
  notes: "",
  location: "",
  recurrence: null,
  excluded_dates: [],
  needs_review: false,
  source: null,
  import_key: null,
};
const rule = (frequency, interval = 1, until = null, weekdays = []) => ({
  frequency,
  interval,
  until,
  weekdays,
});
const dates = (event, from = "2027-01-01", to = "2027-12-31") =>
  expandEvents([event], from, to).map((e) => e.occurrence_date);

test("birthdays use names, red date headers, and preserve parties and custom placement", () => {
  const calendars = [{ id: "calendar", name: "Birthdays", color: "#2563eb" }];
  const birthday = { ...base, title: "Mommy’s birthday", display: "auto" };
  assert.equal(birthdayName(birthday.title), "Mommy");
  assert.equal(birthdayName("Birthday: Sam"), "Sam");
  assert.equal(birthdayName("Sam's 30th birthday"), "Sam");
  assert.equal(calendarEventDisplay(birthday, calendars), "header");
  assert.equal(calendarEventColors(birthday, calendars).entry, "#dc2626");
  assert.equal(normalizeCalendarEntry(birthday, calendars).title, "Mommy");
  assert.equal(
    isBirthdayMarker({ ...birthday, title: "Mommy’s birthday party" }, calendars),
    false,
  );
  assert.equal(isBirthdayMarker({ ...birthday, start_time: "14:00" }, calendars), false);
  assert.equal(calendarEventDisplay({ ...birthday, display: "event" }, calendars), "event");
  assert.equal(
    calendarEventDisplay({ ...birthday, display: "background" }, calendars),
    "background",
  );
});
test("retiring legacy types preserves the existing appearance and dates", () => {
  const old = { ...base, kind: "observance", needs_review: true };
  const normalized = normalizeCalendarEntry(old, []);
  assert.equal(normalized.kind, "event");
  assert.equal(normalized.needs_review, false);
  assert.equal(normalized.display, "header");
  assert.equal(normalized.start_date, old.start_date);
  assert.equal(normalizeCalendarEntry({ ...old, images: [{ id: "cover" }] }, []).display, "event");
});

test("work placement groups include exception weeks and exclude unrelated appointments", () => {
  const weekly = {
    ...base,
    id: "weekly",
    title: "Work — club days",
    source: "import",
    import_key: "work-weekly",
  };
  const exception = {
    ...weekly,
    id: "short",
    import_key: "work-2027-01-05",
    start_date: "2027-01-05",
    end_date: "2027-01-08",
  };
  const tentative = {
    ...weekly,
    id: "tentative",
    title: "Work — confirm December",
    import_key: "work-december-conflict",
  };
  const detached = { ...weekly, id: "detached", import_key: null };
  const events = [
    weekly,
    exception,
    tentative,
    detached,
    { ...weekly, id: "meeting", import_key: "meeting", title: "Team meeting" },
    { ...weekly, id: "timed", start_time: "09:00" },
    { ...weekly, id: "other-owner", user_id: "other" },
    { ...weekly, id: "other-calendar", calendar_id: "other" },
    { ...weekly, id: "other-import", source: "other" },
    { ...weekly, id: "admin", import_key: "admin-weekly", title: "Admin days" },
  ];
  assert.deepEqual(
    calendarScheduleGroup(weekly, events).events.map((event) => event.id),
    ["weekly", "short", "tentative", "detached"],
  );
  assert.equal(calendarScheduleGroup(detached, events).label, "workdays");
  assert.equal(calendarScheduleGroup(events[4], events), null);
});
test("changing series scope keeps appearance, title, notes and color edits", () => {
  const original = { ...base, recurrence: rule("weekly", 1, null, [5]) };
  const occurrence = expandEvents([original], "2027-01-08", "2027-01-08")[0];
  const changed = {
    ...original,
    display: "header",
    title: "My work",
    notes: "Keep this",
    color: "#059669",
  };
  const one = calendarDraftScope(changed, original, occurrence, true);
  assert.equal(one.start_date, "2027-01-08");
  assert.equal(one.recurrence, null);
  const series = calendarDraftScope(one, original, occurrence, false);
  assert.equal(series.start_date, original.start_date);
  assert.deepEqual(series.recurrence, original.recurrence);
  for (const key of ["display", "title", "notes", "color"]) assert.equal(series[key], changed[key]);
});

const categories = [
  { id: "calendar", name: "Work", color: "#2563eb" },
  { id: "pay", name: "Paydays", color: "#059669" },
  { id: "holiday", name: "Holidays", color: "#8b5cf6" },
];
test("quiet defaults distinguish routine work from work appointments and preserve posters", () => {
  const display = (patch) => calendarEventDisplay({ ...base, ...patch }, categories);
  assert.equal(display({ title: "Work — club days", kind: "plan" }), "background");
  assert.equal(display({ title: "Regional teen meeting" }), "event");
  assert.equal(display({ title: "Work dinner" }), "event");
  assert.equal(display({ title: "Payday", calendar_id: "pay" }), "header");
  assert.equal(display({ kind: "observance" }), "header");
  assert.equal(display({ kind: "observance", images: [{ id: "cover" }] }), "event");
  assert.equal(display({ title: "Work", start_time: "09:00" }), "event");
  assert.equal(display({ title: "Work", display: "event" }), "event");
  assert.equal(display({ title: "Travel day", display: "background" }), "background");
  assert.equal(display({ title: "Payday", start_time: "10:00", display: "header" }), "event");
});
test("overlapping day highlights split distinct colors and respect recurrence exclusions", () => {
  const events = [
    { ...base, title: "Work", end_date: "2027-01-03" },
    { ...base, id: "pay", calendar_id: "pay", title: "Payday" },
    { ...base, id: "holiday", calendar_id: "holiday", kind: "observance", title: "Holiday" },
    { ...base, id: "meeting", title: "Meeting", color: "#dc2626" },
    { ...base, id: "duplicate-color", calendar_id: "pay", kind: "observance" },
  ];
  const occurrences = expandEvents(events, "2027-01-01", "2027-01-04");
  const first = calendarDayHighlights("2027-01-01", occurrences, categories);
  assert.deepEqual(new Set(first.headerColors), new Set(["#2563eb", "#059669", "#8b5cf6"]));
  assert.deepEqual(first.backgroundColors, ["#2563eb"]);
  assert.equal(first.markers.length, 4);
  assert.deepEqual(calendarDayHighlights("2027-01-03", occurrences, categories).headerColors, [
    "#2563eb",
  ]);
  assert.deepEqual(calendarDayHighlights("2027-01-04", occurrences, categories).headerColors, []);
  const repeating = expandEvents(
    [{ ...base, title: "Work", recurrence: rule("daily"), excluded_dates: ["2027-01-02"] }],
    "2027-01-01",
    "2027-01-03",
  );
  assert.deepEqual(calendarDayHighlights("2027-01-02", repeating, categories).backgroundColors, []);
  assert.deepEqual(calendarDayHighlights("2027-01-03", repeating, []).backgroundColors, []);
});
test("custom event colors keep calendar identity and reset to the inherited color", () => {
  assert.deepEqual(calendarEventColors({ ...base, color: "#059669" }, categories), {
    calendar: "#2563eb",
    entry: "#059669",
  });
  assert.deepEqual(calendarEventColors(base, categories), {
    calendar: "#2563eb",
    entry: "#2563eb",
  });
  assert.equal(validateEvent({ ...base, display: "invalid" }), "Choose a valid calendar display.");
  assert.equal(validateEvent({ ...base, color: "invalid" }), "Choose a valid entry color.");
});

test("multi-day events overlap the visible period, with inclusive end dates", () => {
  const event = { ...base, start_date: "2026-12-30", end_date: "2027-01-03" };
  assert.equal(expandEvents([event], "2027-01-03", "2027-01-03").length, 1);
  assert.equal(expandEvents([event], "2027-01-04", "2027-01-04").length, 0);
});
test("biweekly rules use Monday boundaries, weekdays, exclusions and inclusive until", () => {
  const event = {
    ...base,
    start_date: "2027-01-07",
    end_date: "2027-01-07",
    recurrence: rule("weekly", 2, "2027-02-18", [4]),
    excluded_dates: ["2027-01-21"],
  };
  assert.deepEqual(dates(event), ["2027-01-07", "2027-02-04", "2027-02-18"]);
});
test("workweek blocks overlap a day view without losing their original duration", () => {
  const event = {
    ...base,
    start_date: "2027-01-11",
    end_date: "2027-01-15",
    recurrence: rule("weekly", 1, null, [1]),
  };
  const result = expandEvents([event], "2027-03-10", "2027-03-10");
  assert.equal(result.length, 1);
  assert.equal(result[0].occurrence_date, "2027-03-08");
  assert.equal(result[0].occurrence_end, "2027-03-12");
});
test("weekly rules with several weekdays never emit before their first date", () => {
  const event = {
    ...base,
    start_date: "2027-01-06",
    end_date: "2027-01-06",
    recurrence: rule("weekly", 1, "2027-01-12", [1, 3, 5]),
  };
  assert.deepEqual(dates(event), ["2027-01-06", "2027-01-08", "2027-01-11"]);
});
test("daily repeats stay stable across the spring and fall clock changes", () => {
  const event = {
    ...base,
    start_date: "2027-03-12",
    end_date: "2027-03-12",
    start_time: "09:00",
    recurrence: rule("daily"),
  };
  assert.deepEqual(dates(event, "2027-03-13", "2027-03-16"), [
    "2027-03-13",
    "2027-03-14",
    "2027-03-15",
    "2027-03-16",
  ]);
  assert.equal(expandEvents([event], "2027-11-06", "2027-11-08").length, 3);
  assert.equal(expandEvents([event], "2027-03-14", "2027-03-14")[0].start_time, "09:00");
});
test("monthly day 31 skips missing months without drifting", () => {
  const event = {
    ...base,
    start_date: "2027-01-31",
    end_date: "2027-01-31",
    recurrence: rule("monthly"),
  };
  assert.deepEqual(dates(event, "2027-01-01", "2027-05-31"), [
    "2027-01-31",
    "2027-03-31",
    "2027-05-31",
  ]);
});
test("leap-day yearly repeats only appear in leap years", () => {
  const event = {
    ...base,
    start_date: "2024-02-29",
    end_date: "2024-02-29",
    recurrence: rule("yearly"),
  };
  assert.deepEqual(dates(event, "2027-01-01", "2032-12-31"), ["2028-02-29", "2032-02-29"]);
});
test("monthly intervals and until limits work when looking years ahead", () => {
  const event = {
    ...base,
    start_date: "2020-01-15",
    end_date: "2020-01-15",
    recurrence: rule("monthly", 3, "2027-07-15"),
  };
  assert.deepEqual(dates(event), ["2027-01-15", "2027-04-15", "2027-07-15"]);
});
test("week notes share one Monday key across a year boundary", () => {
  assert.equal(notePeriod("week", new Date(2027, 0, 1)), "2026-12-28");
  assert.equal(notePeriod("month", new Date(2027, 0, 31)), "2027-01-01");
  assert.equal(iso(monday(new Date(2027, 0, 3))), "2026-12-28");
});
test("overlapping bars get separate lanes; adjacent bars reuse a lane", () => {
  const events = [
    { ...base, id: "a", start_date: "2027-01-04", end_date: "2027-01-06" },
    { ...base, id: "b", start_date: "2027-01-06", end_date: "2027-01-08" },
    { ...base, id: "c", start_date: "2027-01-07", end_date: "2027-01-07" },
  ];
  const segments = layoutSegments(expandEvents(events, "2027-01-04", "2027-01-10"), [
    "2027-01-04",
    "2027-01-05",
    "2027-01-06",
    "2027-01-07",
    "2027-01-08",
    "2027-01-09",
    "2027-01-10",
  ]);
  assert.equal(segments[0].lane, 0);
  assert.equal(segments[1].lane, 1);
  assert.equal(segments[2].lane, 0);
  assert.equal(segments[1].end, 4);
});
test("invalid dates, reversed ranges, times and empty weekly rules are rejected", () => {
  for (const patch of [
    { start_date: "2027-02-30" },
    { end_date: "2026-12-31" },
    { start_time: "24:01" },
    { start_time: null, end_time: "11:00" },
    { start_time: "11:00", end_time: "10:00" },
    { recurrence: rule("weekly") },
  ])
    assert.ok(validateEvent({ ...base, ...patch }));
  assert.equal(
    validateEvent({
      ...base,
      start_date: "2027-01-01",
      end_date: "2027-01-02",
      start_time: "23:00",
      end_time: "01:00",
    }),
    null,
  );
});
test("imports reject malformed documents, duplicate keys and invalid note boundaries", () => {
  const input = {
    version: 1,
    source: "source",
    calendars: [{ key: "a", name: "A", color: "#2563eb" }],
    events: [],
    notes: [],
  };
  assert.throws(() => parseCalendarImport({}));
  assert.throws(() =>
    parseCalendarImport({ ...input, calendars: [...input.calendars, ...input.calendars] }),
  );
  assert.throws(() =>
    parseCalendarImport({
      ...input,
      notes: [{ scope: "week", period_start: "2027-01-01", content: "", needs_review: false }],
    }),
  );
  assert.equal(parseCalendarImport(input).version, 1);
});

const importPath = new URL("../imports/2027-master.json", import.meta.url);
let master;
try {
  master = parseCalendarImport(JSON.parse(await fs.readFile(importPath, "utf8")));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
test(
  "prepared PDF import preserves work/admin days, days off and review flags",
  { skip: !master },
  () => {
    assert.equal(master.notes.length, 13);
    const events = master.events.map((e, i) => ({
      ...e,
      id: `event-${i}`,
      calendar_id: e.calendar,
      user_id: "user",
      source: master.source,
      import_key: e.key,
    }));
    const expanded = expandEvents(events, "2027-01-01", "2027-12-31");
    const workSeries = events.find((event) => event.import_key === "work-weekly");
    const workSchedule = calendarScheduleGroup(workSeries, events);
    assert.equal(workSchedule.events.length, 15);
    assert.ok(workSchedule.events.every((event) => event.import_key.startsWith("work-")));
    const on = (calendar, date) =>
      expanded.filter(
        (e) =>
          e.calendar_id === calendar &&
          (calendar !== "work" || e.import_key.startsWith("work-")) &&
          e.occurrence_date <= date &&
          e.occurrence_end >= date,
      );
    assert.equal(on("admin", "2027-01-04").length, 1);
    assert.equal(on("work", "2027-01-04").length, 0);
    assert.equal(on("work", "2027-01-05").length, 1);
    assert.equal(on("work", "2027-01-18").length, 0);
    assert.equal(on("work", "2027-06-18").length, 0);
    assert.equal(on("admin", "2027-06-23").length, 1);
    assert.equal(on("work", "2027-06-23").length, 0);
    assert.equal(on("work", "2027-07-05").length, 0);
    assert.equal(on("work", "2027-07-06").length, 1);
    assert.equal(on("work", "2027-11-26").length, 0);
    assert.ok(on("work", "2027-12-27")[0].needs_review);
    const markers = expanded.filter((e) => e.import_key === "green-thursdays");
    assert.equal(markers.length, 26);
    assert.ok(markers.every((e) => e.needs_review));
    for (
      let day = new Date(2027, 0, 1);
      day.getFullYear() === 2027;
      day.setDate(day.getDate() + 1)
    ) {
      const date = iso(day),
        w = on("work", date).filter((e) => e.import_key?.startsWith("work-")),
        a = on("admin", date);
      assert.ok(w.length <= 1, `Duplicate work schedule on ${date}`);
      assert.ok(a.length <= 1, `Duplicate admin schedule on ${date}`);
      assert.ok(!(w.length && a.length), `Conflicting work/admin schedule on ${date}`);
      if (day.getDay() === 0 || day.getDay() === 6)
        assert.equal(w.length + a.length, 0, `Weekend was scheduled on ${date}`);
    }
  },
);

test("calendar poster uploads accept supported images and reject empty or oversized files", () => {
  assert.equal(
    validateCalendarImageFile({ name: "poster.png", type: "image/png", size: 1024 }),
    null,
  );
  assert.equal(
    validateCalendarImageFile({ name: "poster.webp", type: "image/webp", size: 10485760 }),
    null,
  );
  assert.ok(validateCalendarImageFile({ name: "poster.svg", type: "image/svg+xml", size: 1024 }));
  assert.ok(validateCalendarImageFile({ name: "poster.jpg", type: "image/jpeg", size: 0 }));
  assert.ok(validateCalendarImageFile({ name: "poster.jpg", type: "image/jpeg", size: 10485761 }));
});

test("image imports reject unlinked assets, repeated IDs and malformed image payloads", () => {
  const event = { ...base, key: "event", calendar: "a" };
  const input = {
    version: 1,
    source: "source",
    calendars: [{ key: "a", name: "A", color: "#2563eb" }],
    events: [event],
    notes: [],
  };
  const asset = {
    id: "33333333-3333-4333-8333-333333333333",
    event_key: "event",
    file_name: "poster.png",
    mime_type: "image/png",
    data_base64: "YWJj",
  };
  assert.equal(parseCalendarImport({ ...input, image_assets: [asset] }).image_assets.length, 1);
  assert.throws(() =>
    parseCalendarImport({ ...input, image_assets: [{ ...asset, event_key: "missing" }] }),
  );
  assert.throws(() => parseCalendarImport({ ...input, image_assets: [asset, asset] }));
  assert.throws(() =>
    parseCalendarImport({ ...input, image_assets: [{ ...asset, data_base64: "<svg>" }] }),
  );
  assert.throws(() =>
    parseCalendarImport({ ...input, image_assets: [{ ...asset, mime_type: "image/svg+xml" }] }),
  );
  assert.throws(() =>
    parseCalendarImport({ ...input, image_assets: [{ ...asset, data_base64: "" }] }),
  );
});
test(
  "the prepared image import keeps each recovered PDF picture linked to its entry",
  { skip: !master },
  () => {
    assert.equal(master.image_assets.length, 6);
    const keys = new Set(master.events.map((event) => event.key));
    for (const asset of master.image_assets) {
      assert.ok(keys.has(asset.event_key));
      const bytes = Buffer.from(asset.data_base64, "base64");
      assert.equal(bytes.subarray(1, 4).toString(), "PNG");
    }
  },
);

test("daily agendas put timed entries in time order before every kind of untimed entry", () => {
  const date = "2027-01-04";
  const input = [
    { ...base, id: "flex", title: "a flexible habit", habit: { taskId: "h", originalDate: date } },
    { ...base, id: "afternoon", title: "afternoon", start_time: "14:30:00" },
    { ...base, id: "all-day", title: "all day" },
    { ...base, id: "fitness", title: "fitness", start_time: "07:30" },
  ].map((e) => ({ ...e, start_date: date, end_date: date }));
  const occurrences = expandEvents(input, date, date);
  const [{ events }] = calendarDayLists(occurrences, [date]);
  assert.deepEqual(
    events.map((e) => e.id),
    ["fitness", "afternoon", "flex", "all-day"],
  );
  assert.deepEqual(
    [...occurrences].sort(compareCalendarAgenda).map((e) => e.id),
    events.map((e) => e.id),
  );
});
test("a busy or poster-filled day leaves neighboring daily lists packed independently", () => {
  const from = "2027-01-04",
    to = "2027-01-05";
  const input = [
    { ...base, id: "poster", start_date: from, end_date: from, images: [{ id: "poster" }] },
    { ...base, id: "monday", start_date: from, end_date: from },
    { ...base, id: "tuesday", start_date: to, end_date: to, start_time: "09:00" },
  ];
  const occurrences = expandEvents(input, from, to),
    snapshot = structuredClone(occurrences);
  const days = calendarDayLists(occurrences, [from, to, "2027-01-06"]);
  assert.equal(days[0].events.length, 2);
  assert.deepEqual(
    days[1].events.map((e) => e.id),
    ["tuesday"],
  );
  assert.deepEqual(days[2].events, []);
  assert.deepEqual(occurrences, snapshot);
});
test("multi-day daily entries keep one original occurrence identity and inclusive dates", () => {
  const occurrence = expandEvents(
    [{ ...base, id: "trip", start_date: "2027-01-03", end_date: "2027-01-05" }],
    "2027-01-04",
    "2027-01-06",
  );
  const days = calendarDayLists(occurrence, ["2027-01-04", "2027-01-05", "2027-01-06"]);
  assert.equal(days[0].events[0], occurrence[0]);
  assert.equal(days[1].events[0].key, occurrence[0].key);
  assert.deepEqual(days[2].events, []);
});

test("continuous events form one connected top bar and never duplicate into daily lists", () => {
  const dates = [
    "2027-01-04",
    "2027-01-05",
    "2027-01-06",
    "2027-01-07",
    "2027-01-08",
    "2027-01-09",
    "2027-01-10",
  ];
  const input = [
    { ...base, id: "market", title: "two-day market", start_date: dates[2], end_date: dates[3] },
    {
      ...base,
      id: "fitness",
      title: "fitness",
      start_date: dates[2],
      end_date: dates[2],
      start_time: "07:30",
    },
    { ...base, id: "flex", title: "flexible", start_date: dates[2], end_date: dates[2] },
  ];
  const occurrences = expandEvents(input, dates[0], dates.at(-1));
  const { spanning, days } = calendarStripLayout(occurrences, dates);
  assert.equal(spanning.length, 1);
  assert.equal(spanning[0].event.id, "market");
  assert.equal(spanning[0].start, 2);
  assert.equal(spanning[0].end, 3);
  assert.deepEqual(
    days[2].events.map((e) => e.id),
    ["fitness", "flex"],
  );
  assert.deepEqual(days[3].events, []);
  assert.deepEqual(
    [...occurrences].sort(compareCalendarAgenda).map((e) => e.id),
    ["market", "fitness", "flex"],
  );
});
test("connected bars continue across week boundaries with their original event identity", () => {
  const occurrences = expandEvents(
    [{ ...base, id: "festival", start_date: "2027-01-10", end_date: "2027-01-12" }],
    "2027-01-04",
    "2027-01-17",
  );
  const first = calendarStripLayout(occurrences, [
    "2027-01-04",
    "2027-01-05",
    "2027-01-06",
    "2027-01-07",
    "2027-01-08",
    "2027-01-09",
    "2027-01-10",
  ]);
  const next = calendarStripLayout(occurrences, [
    "2027-01-11",
    "2027-01-12",
    "2027-01-13",
    "2027-01-14",
    "2027-01-15",
    "2027-01-16",
    "2027-01-17",
  ]);
  assert.equal(first.spanning[0].start, 6);
  assert.equal(first.spanning[0].end, 6);
  assert.equal(next.spanning[0].start, 0);
  assert.equal(next.spanning[0].end, 1);
  assert.equal(first.spanning[0].event, next.spanning[0].event);
  assert.ok(next.days.every((day) => day.events.length === 0));
});
