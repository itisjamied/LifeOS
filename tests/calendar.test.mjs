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
  monday,
  iso,
  notePeriod,
  parseCalendarImport,
  validateEvent,
  validateCalendarImageFile,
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
