import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs/promises";
import ts from "typescript";

const source = await fs.readFile(new URL("../src/lib/calendar-color.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const { parseCalendarColor } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
);

test("hex values normalize to the opaque six-digit format saved by the calendar", () => {
  assert.equal(parseCalendarColor(" #AbC "), "#aabbcc");
  assert.equal(parseCalendarColor("2563EB"), "#2563eb");
  assert.equal(parseCalendarColor("#059669"), "#059669");
});
test("RGB values accept comma and space notation and percentage channels", () => {
  assert.equal(parseCalendarColor("rgb(37, 99, 235)"), "#2563eb");
  assert.equal(parseCalendarColor("RGB(37 99 235)"), "#2563eb");
  assert.equal(parseCalendarColor("rgb(100%, 0%, 50%)"), "#ff0080");
});
test("HSL values convert hues, wraparound, saturation and lightness", () => {
  assert.equal(parseCalendarColor("hsl(120, 100%, 50%)"), "#00ff00");
  assert.equal(parseCalendarColor("hsl(-120deg 100% 50%)"), "#0000ff");
  assert.equal(parseCalendarColor("hsl(420, 100%, 50%)"), "#ffff00");
  assert.equal(parseCalendarColor("hsl(0, 0%, 100%)"), "#ffffff");
  assert.equal(parseCalendarColor("hsl(180, 0%, 50%)"), "#808080");
});
test("invalid, incomplete, out-of-range and transparent values cannot be saved", () => {
  for (const value of [
    "",
    "#12345",
    "#12345678",
    "rgb(256, 0, 0)",
    "rgb(-1, 0, 0)",
    "rgb(0, 0)",
    "rgba(0, 0, 0, .5)",
    "hsl(0, 101%, 50%)",
    "hsl(0 50 50)",
    "transparent",
    "var(--color)",
  ])
    assert.equal(parseCalendarColor(value), null, value);
});
