import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs/promises";
import ts from "typescript";
const compiled = ts.transpileModule(
  await fs.readFile(new URL("../src/lib/calendar-visible-period.ts", import.meta.url), "utf8"),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } },
).outputText;
const { visibleCalendarDate } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
);

test("notes follow the visible calendar period instead of the selected January date", () => {
  const periods = [
    { date: "2027-01-01", top: -800, bottom: -600 },
    { date: "2027-02-04", top: -100, bottom: 80 },
    { date: "2027-03-04", top: 80, bottom: 260 },
  ];
  assert.equal(visibleCalendarDate(periods, 640), "2027-03-04");
});
test("opening the half-height notes panel keeps the same active month", () => {
  const periods = [
    { date: "2027-02-25", top: 20, bottom: 140 },
    { date: "2027-03-04", top: 140, bottom: 320 },
  ];
  assert.equal(visibleCalendarDate(periods, 700), "2027-02-25");
  assert.equal(visibleCalendarDate(periods, 350), "2027-02-25");
});
test("calendar rows behind the notes panel cannot become the active period", () => {
  const periods = [
    { date: "2027-03-04", top: 160, bottom: 300 },
    { date: "2027-04-01", top: 320, bottom: 500 },
  ];
  assert.equal(visibleCalendarDate(periods, 300), "2027-03-04");
});
test("scrolling beyond the calendar keeps the last valid context", () => {
  assert.equal(visibleCalendarDate([{ date: "2027-12-30", top: -220, bottom: -20 }], 350), null);
  assert.equal(visibleCalendarDate([], 350), null);
});
