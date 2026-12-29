import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs/promises";
import ts from "typescript";
const compile = async (path) =>
  ts.transpileModule(await fs.readFile(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
const encode = (text) => `data:text/javascript;base64,${Buffer.from(text).toString("base64")}`;
const model = encode(
  (await compile("../src/lib/calendar-model.ts")).replace(
    'from "date-fns"',
    `from ${JSON.stringify(import.meta.resolve("date-fns"))}`,
  ),
);
const source = (await compile("../src/lib/ics-import.ts"))
  .replace('from "ical.js"', `from ${JSON.stringify(import.meta.resolve("ical.js"))}`)
  .replace('from "date-fns"', `from ${JSON.stringify(import.meta.resolve("date-fns"))}`)
  .replace('from "./calendar-model"', `from ${JSON.stringify(model)}`);
const { parseIcsImport } = await import(encode(source));
const calendar = (...events) =>
  `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-CALNAME:My Calendar\r\n${events.map((e) => `BEGIN:VEVENT\r\n${e}\r\nEND:VEVENT`).join("\r\n")}\r\nEND:VCALENDAR`;
test("all-day exclusive ends, folded text, escapes and stable reimports", () => {
  const text = calendar(
    "UID:one\r\nDTSTART;VALUE=DATE:20270101\r\nDTEND;VALUE=DATE:20270103\r\nSUMMARY:Long title\r\n continued\r\nDESCRIPTION:Hello\\, world",
  );
  const result = parseIcsImport(text, 2027);
  assert.equal(result.events[0].end_date, "2027-01-02");
  assert.equal(result.events[0].start_time, null);
  assert.equal(result.events[0].title, "Long titlecontinued");
  assert.equal(result.events[0].notes, "Hello, world");
  assert.deepEqual(parseIcsImport(text, 2027), result);
});
test("UTC and named zones without VTIMEZONE convert to local time", () => {
  const result = parseIcsImport(
    calendar(
      "UID:utc\r\nDTSTART:20270104T150000Z\r\nDTEND:20270104T160000Z\r\nSUMMARY:UTC",
      "UID:zone\r\nDTSTART;TZID=America/Los_Angeles:20270104T090000\r\nDTEND;TZID=America/Los_Angeles:20270104T100000\r\nSUMMARY:West",
    ),
    2027,
  );
  assert.equal(result.events[0].start_time, "10:00");
  assert.equal(result.events[1].start_time, "12:00");
});
test("COUNT, EXDATE and changed occurrences expand once", () => {
  const result = parseIcsImport(
    calendar(
      "UID:repeat\r\nDTSTART:20270104T090000\r\nDTEND:20270104T100000\r\nRRULE:FREQ=WEEKLY;COUNT=4\r\nEXDATE:20270111T090000\r\nSUMMARY:Weekly",
      "UID:repeat\r\nRECURRENCE-ID:20270118T090000\r\nDTSTART:20270118T110000\r\nDTEND:20270118T120000\r\nSUMMARY:Changed",
    ),
    2027,
  );
  assert.equal(result.events.length, 3);
  assert.deepEqual(
    result.events.map((e) => e.start_date),
    ["2027-01-04", "2027-01-18", "2027-01-25"],
  );
  assert.equal(result.events[1].start_time, "11:00");
  assert.ok(result.events.every((e) => e.recurrence === null));
});
test("unbounded recurrence includes only the selected leap year", () => {
  const result = parseIcsImport(
    calendar("UID:daily\r\nDTSTART;VALUE=DATE:20270101\r\nRRULE:FREQ=DAILY\r\nSUMMARY:Daily"),
    2028,
  );
  assert.equal(result.events.length, 366);
  assert.ok(result.events.some((e) => e.start_date === "2028-02-29"));
});
test("invalid files and missing UIDs are rejected", () => {
  assert.throws(() => parseIcsImport("bad", 2027));
  assert.throws(() => parseIcsImport(calendar("DTSTART:20270101T090000"), 2027), /UID/);
});

test("cancelled occurrences without DTSTART are omitted", () => {
  const result = parseIcsImport(
    calendar(
      "UID:c\r\nDTSTART:20270104T090000\r\nDTEND:20270104T100000\r\nRRULE:FREQ=WEEKLY;COUNT=2\r\nSUMMARY:Weekly",
      "UID:c\r\nRECURRENCE-ID:20270111T090000\r\nSTATUS:CANCELLED",
    ),
    2027,
  );
  assert.equal(result.events.length, 1);
});
test("an empty chosen year can be previewed and changed", () => {
  const result = parseIcsImport(
    calendar("UID:old\r\nDTSTART;VALUE=DATE:20260101\r\nRRULE:FREQ=DAILY;COUNT=2\r\nSUMMARY:Old"),
    2027,
  );
  assert.equal(result.events.length, 0);
});

test("monthly ordinal rules and explicit extra dates are preserved", () => {
  const result = parseIcsImport(
    calendar(
      "UID:ordinal\r\nDTSTART:20270111T090000\r\nDTEND:20270111T100000\r\nRRULE:FREQ=MONTHLY;BYDAY=2MO;COUNT=3\r\nRDATE:20270120T090000\r\nSUMMARY:Meeting",
    ),
    2027,
  );
  assert.deepEqual(
    result.events.map((e) => e.start_date),
    ["2027-01-11", "2027-01-20", "2027-02-08", "2027-03-08"],
  );
});
test("named-zone recurrence keeps wall time across daylight saving", () => {
  const result = parseIcsImport(
    calendar(
      "UID:dst\r\nDTSTART;TZID=America/New_York:20270307T090000\r\nDTEND;TZID=America/New_York:20270307T100000\r\nRRULE:FREQ=WEEKLY;COUNT=3\r\nSUMMARY:Meeting",
    ),
    2027,
  );
  assert.deepEqual(
    result.events.map((e) => e.start_time),
    ["09:00", "09:00", "09:00"],
  );
});
test("midnight-exclusive timed endings retain the original end for review", () => {
  const result = parseIcsImport(
    calendar(
      "UID:midnight\r\nDTSTART:20270101T230000\r\nDTEND:20270102T000000\r\nSUMMARY:Late event",
    ),
    2027,
  );
  assert.equal(result.events[0].end_date, "2027-01-01");
  assert.equal(result.events[0].needs_review, true);
  assert.match(result.events[0].notes, /Original end: 2027-01-02 00:00/);
});

test("birthday calendars import as red name-only header markers, leaving parties separate", () => {
  const text = calendar(
    "UID:mom\r\nDTSTART;VALUE=DATE:20270103\r\nSUMMARY:Mommy's birthday",
    "UID:party\r\nDTSTART:20270103T180000\r\nDTEND:20270103T200000\r\nSUMMARY:Mommy's birthday party",
  ).replace("X-WR-CALNAME:My Calendar", "X-WR-CALNAME:Birthdays");
  const result = parseIcsImport(text, 2027);
  assert.equal(result.events[0].title, "Mommy");
  assert.equal(result.events[0].display, "header");
  assert.equal(result.events[0].color, "#dc2626");
  assert.equal(result.events[1].display, "event");
  assert.equal(result.events[1].title, "Mommy's birthday party");
});
