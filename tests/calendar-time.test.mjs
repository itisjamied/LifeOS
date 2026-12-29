import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs/promises";
import ts from "typescript";
const source = await fs.readFile(new URL("../src/lib/calendar-time.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const { formatCalendarTime, calendarTimeInputValue } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
);
test("calendar wall-clock labels use twelve-hour hours and minutes", () => {
  for (const [input, expected] of [
    ["00:00:00", "12:00 am"],
    ["07:30:00", "7:30 am"],
    ["12:00", "12:00 pm"],
    ["13:05:00", "1:05 pm"],
    ["23:59:59.123", "11:59 pm"],
  ])
    assert.equal(formatCalendarTime(input), expected);
});
test("time editor values omit database seconds without shifting wall-clock time", () => {
  assert.equal(calendarTimeInputValue("07:30:00"), "07:30");
  assert.equal(calendarTimeInputValue("23:59:59.123"), "23:59");
  assert.equal(calendarTimeInputValue("13:05"), "13:05");
  for (const input of [null, undefined, "", "25:00", "12:99", "not a time"])
    assert.equal(calendarTimeInputValue(input), "");
  assert.equal(formatCalendarTime(null), "");
});
