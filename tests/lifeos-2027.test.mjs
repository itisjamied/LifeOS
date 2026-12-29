import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs/promises";
import ts from "typescript";
const cache = new Map();
async function moduleUrl(name) {
  if (cache.has(name)) return cache.get(name);
  const source = await fs.readFile(new URL(`../src/lib/${name}.ts`, import.meta.url), "utf8");
  let code = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  const deps = [...code.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
  for (const dep of new Set(deps))
    code = code.replaceAll(
      `from "${dep}"`,
      `from ${JSON.stringify(dep.startsWith("./") ? await moduleUrl(dep.slice(2)) : import.meta.resolve(dep))}`,
    );
  const url = `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
  cache.set(name, url);
  return url;
}
const { recurrenceMatches, expandEvents } = await import(await moduleUrl("calendar-model"));
const { habitOnDate, requiredSteps } = await import(await moduleUrl("habit-model"));
const { habitCalendarOccurrences } = await import(await moduleUrl("habit-calendar"));
const { nutritionTotals, EMPTY_FOOD, averageKnown, validateFood } = await import(
  await moduleUrl("nutrition-model")
);
const library = JSON.parse(
  await fs.readFile(new URL("../src/lib/seed-2027-library.json", import.meta.url)),
);
const rule = (frequency, extra = {}) => ({
  frequency,
  interval: 1,
  weekdays: [],
  until: null,
  start: "2027-01-01",
  ...extra,
});
const match = (r, d) => recurrenceMatches(r, r.start, d);
function full(h) {
  return {
    task: {
      ...h,
      id: h.key,
      seed_key: h.key,
      user_id: "user",
      time_of_day: h.time,
      duration_minutes: h.duration,
      show_on_calendar: h.calendar,
      enabled: h.enabled,
    },
    variants: h.variants.map((v, i) => ({
      ...v,
      id: `${h.key}-${i}`,
      sort_order: v.priority,
      duration_minutes: v.duration,
      start_time: v.start_time,
      show_on_calendar: v.calendar,
    })),
    schedule: [],
    overrides: [],
  };
}
const habits = library.map(full),
  find = (name) => habits.find((h) => h.task.name.includes(name));
test("daily, selected weekday and biweekly recurrence across Monday year boundaries", () => {
  const daily = rule("daily");
  assert.equal(match(daily, "2027-01-02"), true);
  assert.equal(match(daily, "2026-12-31"), false);
  const weekly = rule("weekly", { start: "2026-12-28", interval: 2, weekdays: [1, 3, 5] });
  assert.equal(match(weekly, "2027-01-01"), true);
  assert.equal(match(weekly, "2027-01-04"), false);
  assert.equal(match(weekly, "2027-01-11"), true);
});
test("calendar month, ordinals, quarter and leap-year dates use actual calendars", () => {
  const monthly = rule("monthly", { start: "2027-01-31" });
  assert.equal(match(monthly, "2027-02-28"), false);
  assert.equal(match(monthly, "2027-03-31"), true);
  const first = rule("monthly", { ordinal: 1, weekday: 6 });
  assert.equal(match(first, "2027-02-06"), true);
  assert.equal(match(first, "2027-02-13"), false);
  const last = rule("monthly", { ordinal: -1, weekday: 0 });
  assert.equal(match(last, "2027-02-28"), true);
  assert.equal(match(rule("quarterly"), "2027-04-01"), true);
  assert.equal(match(rule("quarterly"), "2027-02-01"), false);
  const leap = rule("yearly", { start: "2024-02-29" });
  assert.equal(match(leap, "2025-02-28"), false);
  assert.equal(match(leap, "2028-02-29"), true);
  assert.equal(match(rule("monthly", { months: [1, 4, 7, 10] }), "2027-02-01"), false);
});
test("DST, end date and custom intervals retain calendar-day semantics", () => {
  assert.equal(match(rule("daily", { start: "2027-03-13", interval: 2 }), "2027-03-15"), true);
  assert.equal(match(rule("interval", { interval: 3, until: "2027-01-07" }), "2027-01-07"), true);
  assert.equal(match(rule("interval", { interval: 3, until: "2027-01-07" }), "2027-01-10"), false);
});
test("28-day variants replace rather than duplicate the parent and preserve anchor", () => {
  const hair = find("hair wash day");
  assert.equal(habitOnDate(hair, "2027-01-10", "2020-01-01").variant.label, "weekly wash");
  assert.equal(habitOnDate(hair, "2027-01-31", "2020-01-01").variant.label, "monthly deep wash");
  assert.equal(habitOnDate(hair, "2027-01-31", "2020-01-01").duration, 120);
  const onDate = habitCalendarOccurrences([hair], [], "2020-01-01", "2027-01-31", "2027-01-31");
  assert.equal(onDate.length, 1);
  const nails = find("manicure reset");
  assert.equal(habitOnDate(nails, "2027-01-15", "2020-01-01").variant.label, "removal");
  assert.equal(habitOnDate(nails, "2027-01-16", "2020-01-01").calendar, false);
  assert.equal(habitOnDate(nails, "2027-01-17", "2020-01-01").variant.label, "application");
});
test("occurrence moves preserve original completion identity, skips and manual variants", () => {
  const hair = structuredClone(find("hair wash day"));
  hair.overrides = [
    {
      taskId: hair.task.id,
      originalDate: "2027-01-10",
      date: "2027-01-11",
      scope: "occurrence",
      duration: 90,
    },
  ];
  assert.equal(habitOnDate(hair, "2027-01-10", "2027-01-04"), null);
  const moved = habitOnDate(hair, "2027-01-11", "2027-01-04");
  assert.equal(moved.originalDate, "2027-01-10");
  assert.equal(moved.duration, 90);
  const c = [{ task_id: hair.task.id, date: "2027-01-10", done: true }];
  const calendar = habitCalendarOccurrences([hair], c, "2027-01-04", "2027-01-11", "2027-01-11");
  assert.equal(calendar.length, 1);
  assert.equal(calendar[0].habit.originalDate, "2027-01-10");
  assert.ok(calendar[0].title.startsWith("✓"));
  assert.equal(calendar[0].start_time, null);
  hair.overrides[0].status = "na";
  assert.equal(habitOnDate(hair, "2027-01-11", "2027-01-04").skipped, true);
});
test("legacy cycles remain intact and old intensity metadata cannot reduce required steps", () => {
  const v = {
    id: "v",
    steps: ["required", "another required", "optional"],
    optional_steps: ["optional"],
    low_energy_steps: ["required"],
    recovery_steps: ["required"],
  };
  assert.deepEqual(requiredSteps(v), ["required", "another required"]);
  assert.deepEqual(v.steps, ["required", "another required", "optional"]);
  const legacy = {
    task: { id: "old" },
    variants: [v],
    schedule: [{ schedule_slot: 1, variant_id: "v" }],
  };
  assert.equal(habitOnDate(legacy, "2027-02-01", "2027-01-04").variant.id, "v");
});
test("nutrition preserves unknown, recorded zero, partial values and quantity", () => {
  const unknown = { ...EMPTY_FOOD, name: "meal", quantity: 2 };
  assert.equal(nutritionTotals([]).calories.value, null);
  assert.equal(nutritionTotals([unknown]).calories.value, null);
  assert.equal(nutritionTotals([{ ...unknown, calories: 0 }]).calories.value, 0);
  const totals = nutritionTotals([{ ...unknown, protein: 10 }, unknown]);
  assert.equal(totals.protein.value, 20);
  assert.equal(totals.protein.partial, true);
  assert.equal(averageKnown([null, 0, 10]), 5);
  assert.equal(averageKnown([null]), null);
  assert.ok(validateFood({ ...unknown, calories: -1 }));
});
test("seed library is complete, lowercase, uniquely keyed and has no synthetic history", () => {
  assert.equal(library.length, 45);
  assert.equal(new Set(library.map((h) => h.key)).size, 45);
  for (const h of library) {
    assert.equal(h.name, h.name.toLowerCase());
    assert.ok(h.variants.length);
    for (const v of h.variants) {
      assert.ok(v.steps.length);
      assert.ok(v.steps.every((s) => s === s.toLowerCase()));
    }
  }
  assert.equal(find("optional lash serum").task.enabled, false);
  assert.equal(
    habitOnDate(find("monthly home reset"), "2027-02-06", "2027-01-04").variant.steps.length,
    8,
  );
  assert.equal(habitOnDate(find("daily movement"), "2027-01-04", "2027-01-04").startTime, "07:30");
  assert.equal(habitOnDate(find("daily movement"), "2027-01-10", "2027-01-04").startTime, null);
});

test("actual logs derive subtasks without writes and manual completion overrides automation", async () => {
  const { derivedCompletions } = await import(await moduleUrl("habit-signals"));
  const photo = find("photo of the day"),
    nutrition = find("daily nutrition check-in");
  const signals = [
    { date: "2027-01-01", foodLogged: true, waterMl: 2100, waterTarget: 2000, photo: true },
  ];
  const result = derivedCompletions([photo, nutrition], [], signals, "2027-01-04");
  assert.equal(result.find((c) => c.task_id === photo.task.id).done, true);
  const n = result.find((c) => c.task_id === nutrition.task.id);
  assert.equal(n.done, false);
  assert.ok(n.completed_steps.includes("log meals and snacks"));
  assert.ok(n.completed_steps.includes("review hydration"));
  const manual = { ...n, id: "manual", completed_steps: [], done: false };
  assert.deepEqual(derivedCompletions([nutrition], [manual], signals, "2027-01-04"), [manual]);
});
test("this-and-future rules retain preceding occurrences and apply time budgets", () => {
  const hair = structuredClone(find("hair wash day"));
  hair.overrides = [
    {
      taskId: hair.task.id,
      originalDate: "2027-02-01",
      date: "2027-02-01",
      scope: "future",
      variantId: hair.variants[0].id,
      duration: 75,
      startTime: "17:00",
      recurrence: rule("weekly", { start: "2027-02-01", weekdays: [1] }),
    },
  ];
  assert.equal(habitOnDate(hair, "2027-01-31", "2027-01-04").duration, 120);
  assert.equal(habitOnDate(hair, "2027-02-07", "2027-01-04"), null);
  assert.equal(habitOnDate(hair, "2027-02-08", "2027-01-04").duration, 75);
  assert.equal(habitOnDate(hair, "2027-02-08", "2027-01-04").startTime, "17:00");
});

test("imported 2027 rules are scheduled without legacy slots and stay off December Today", async () => {
  const { hasHabitRecurrence, habitScheduleStart, habitScheduleSummary } = await import(
    await moduleUrl("habit-model")
  );
  const daily = find("daily hand care");
  assert.deepEqual(daily.schedule, []);
  assert.equal(hasHabitRecurrence(daily), true);
  assert.equal(habitScheduleStart(daily), "2027-01-01");
  assert.equal(habitOnDate(daily, "2026-12-28", "2026-06-01"), null);
  assert.ok(habitOnDate(daily, "2027-01-01", "2026-06-01"));
  assert.match(habitScheduleSummary(daily), /daily.*2027-01-01/);
  assert.doesNotMatch(habitScheduleSummary(daily), /0 scheduled/);
  const hair = find("hair wash day");
  assert.equal(habitScheduleStart(hair), "2027-01-04");
  assert.match(habitScheduleSummary(hair), /variant schedules/);
  assert.equal(habitOnDate(hair, "2027-01-10", "2026-06-01").variant.label, "weekly wash");
});

test("warm-up week uses weekday routines without consuming or moving the maintenance cycle", async () => {
  const transition = {
    retireFrom: "2026-12-28",
    retiredTaskIds: [],
    warmupFrom: "2026-12-28",
    warmupThrough: "2027-01-03",
  };
  const warm = (name) => ({ ...structuredClone(find(name)), transition });
  assert.equal(
    habitOnDate(warm("daily movement"), "2026-12-28", "2026-06-01").variant.label,
    "full-body strength",
  );
  assert.equal(habitOnDate(warm("daily movement"), "2026-12-29", "2026-06-01").startTime, "07:00");
  assert.equal(
    habitOnDate(warm("evening skincare"), "2026-12-28", "2026-06-01").variant.label,
    "tretinoin night",
  );
  assert.ok(habitOnDate(warm("daily hand care"), "2026-12-28", "2026-06-01"));
  assert.equal(habitOnDate(warm("quarterly life review"), "2027-01-01", "2026-06-01"), null);
  assert.equal(habitOnDate(warm("manicure reset"), "2027-01-01", "2026-06-01"), null);
  assert.equal(habitOnDate(warm("hair wash day"), "2027-01-03", "2026-06-01"), null);
  assert.equal(
    habitOnDate(warm("hair wash day"), "2027-01-10", "2026-06-01").variant.label,
    "weekly wash",
  );
  assert.equal(
    habitOnDate(warm("hair wash day"), "2027-01-31", "2026-06-01").variant.label,
    "monthly deep wash",
  );
  assert.ok(habitOnDate(warm("weekly body reset"), "2027-01-03", "2026-06-01"));
  assert.ok(habitOnDate(warm("hair removal"), "2027-01-01", "2026-06-01"));
});
test("retiring older routines preserves their dates before the cutover", () => {
  const ft = structuredClone(find("daily hand care"));
  ft.task.id = "old";
  ft.task.seed_key = null;
  ft.task.recurrence = { ...rule("daily"), start: "2026-01-01" };
  ft.transition = {
    retireFrom: "2026-12-28",
    retiredTaskIds: ["old"],
    warmupFrom: "2026-12-28",
    warmupThrough: "2027-01-03",
  };
  assert.ok(habitOnDate(ft, "2026-12-27", "2026-06-01"));
  assert.equal(habitOnDate(ft, "2026-12-28", "2026-06-01"), null);
  assert.equal(habitOnDate(ft, "2027-01-04", "2026-06-01"), null);
});
test("habit emojis live in the icon tile while the name stays clean", async () => {
  const { habitPresentation } = await import(await moduleUrl("symbols"));
  assert.deepEqual(habitPresentation("🏋🏽‍♀️ fitness class", "dot"), {
    name: "fitness class",
    glyph: "🏋🏽‍♀️",
  });
  assert.deepEqual(habitPresentation("🫧 evening skincare", "dot"), {
    name: "evening skincare",
    glyph: "🫧",
  });
  assert.deepEqual(habitPresentation("reading", "star"), { name: "reading", glyph: "★" });
  assert.equal(habitPresentation("🫧 evening skincare", "custom").glyph, "custom");
});

test("the entire 2027 library has a considered routine flow without fabricated times", async () => {
  const { DEFAULT_HABIT_FLOW, habitFlow } = await import(await moduleUrl("habit-flow"));
  for (const h of habits) assert.ok(DEFAULT_HABIT_FLOW[h.task.seed_key], h.task.name);
  const curriculum = habitOnDate(find("personal curriculum session"), "2027-01-05", "2027-01-04");
  assert.equal(habitFlow(curriculum).period, "flexible");
  assert.equal(curriculum.startTime, null);
  const movie = habitOnDate(find("movie night"), "2027-01-09", "2027-01-04");
  assert.equal(habitFlow(movie).period, "night");
  assert.equal(movie.startTime, null);
});
test("Today sequences movement, body reset and anytime activities with movie night last", async () => {
  const { orderHabitOccurrences } = await import(await moduleUrl("habit-flow"));
  const date = "2027-01-10";
  const occurrence = (name, realDate = date) => ({
    ...habitOnDate(find(name), realDate, "2027-01-04"),
    date,
  });
  const input = [
    occurrence("movie night", "2027-01-09"),
    occurrence("personal curriculum session", "2027-01-05"),
    occurrence("weekly body reset"),
    occurrence("daily movement"),
    occurrence("reading time"),
    occurrence("evening oral care"),
  ];
  const names = orderHabitOccurrences(input).map((o) => o.task.name);
  const index = (name) => names.findIndex((n) => n.includes(name));
  assert.ok(index("daily movement") < index("body reset"));
  assert.ok(index("body reset") < index("curriculum"));
  assert.ok(index("reading time") < index("evening oral"));
  assert.ok(names.at(-1).includes("movie night"));
});
test("calendar flexible routines use the same flow after timed entries and connected bars", async () => {
  const { habitFlow } = await import(await moduleUrl("habit-flow"));
  const { calendarDayLists, compareCalendarAgenda } = await import(
    await moduleUrl("calendar-model")
  );
  const date = "2027-01-10";
  const names = ["movie night", "personal curriculum session", "weekly body reset"];
  const sourceDates = ["2027-01-09", "2027-01-05", date];
  const occurrences = names.map((name, i) => habitOnDate(find(name), sourceDates[i], "2027-01-04"));
  const flexible = occurrences.map((o) => ({
    id: o.task.id,
    key: o.key,
    title: o.task.name,
    occurrence_date: date,
    occurrence_end: date,
    start_time: null,
    habit: { flowOrder: habitFlow(o).sequence },
  }));
  const timed = {
    ...flexible[0],
    id: "appointment",
    key: "appointment",
    title: "appointment",
    start_time: "18:00",
    habit: undefined,
  };
  const continuous = {
    ...timed,
    id: "festival",
    key: "festival",
    occurrence_end: "2027-01-11",
    start_time: null,
  };
  const ordered = [...flexible, timed, continuous].sort(compareCalendarAgenda);
  assert.equal(ordered[0].id, "festival");
  assert.equal(ordered[1].id, "appointment");
  assert.ok(ordered.at(-1).title.includes("movie night"));
  const lists = calendarDayLists(flexible, [date]);
  assert.ok(lists[0].events[0].title.includes("body reset"));
  assert.ok(lists[0].events[1].title.includes("curriculum"));
  assert.ok(lists[0].events[2].title.includes("movie night"));
});
test("explicit start times and edited day parts take priority over inferred defaults", async () => {
  const { habitFlow, orderHabitOccurrences } = await import(await moduleUrl("habit-flow"));
  const workout = habitOnDate(find("daily movement"), "2027-01-05", "2027-01-04");
  const curriculum = structuredClone(
    habitOnDate(find("personal curriculum session"), "2027-01-05", "2027-01-04"),
  );
  curriculum.startTime = "06:00";
  const ordered = orderHabitOccurrences([workout, curriculum]);
  assert.equal(ordered[0].task.id, curriculum.task.id);
  curriculum.startTime = null;
  curriculum.task.time_of_day = "pm";
  assert.equal(habitFlow(curriculum).period, "evening");
});

test("daily movement includes class prep and an untimed at-home stretch alternative", async () => {
  const { habitFlow } = await import(await moduleUrl("habit-flow"));
  const movement = find("daily movement");
  assert.equal(find("pre-workout prep").task.enabled, false);
  assert.equal(habitOnDate(find("pre-workout prep"), "2027-01-04", "2027-01-04"), null);
  const strength = habitOnDate(movement, "2027-01-04", "2027-01-04");
  assert.deepEqual(strength.variant.steps, [
    "grab a small snack",
    "drink water",
    "get dressed for class",
    "walk to fitness studio",
    "full-body strength",
  ]);
  const home = movement.variants.find((v) => v.label === "at-home deep stretch");
  assert.equal(home.show_on_calendar, false);
  assert.equal(home.start_time, null);
  assert.deepEqual(home.recurrence.weekdays, []);
  assert.ok(!home.steps.some((step) => step.includes("class") || step.includes("studio")));
  assert.ok(requiredSteps(home).every((step) => home.steps.includes(step)));
  const swapped = habitOnDate(
    {
      ...movement,
      overrides: [
        {
          taskId: movement.task.id,
          originalDate: "2027-01-04",
          date: "2027-01-04",
          variantId: home.id,
        },
      ],
    },
    "2027-01-04",
    "2027-01-04",
  );
  assert.equal(swapped.variant.id, home.id);
  assert.equal(swapped.startTime, null);
  assert.equal(swapped.calendar, false);
  assert.equal(habitFlow(swapped).period, "flexible");
});

test("untimed activities use Anytime while explicit times and edited periods win", async () => {
  const { habitFlow, HABIT_PERIOD_LABELS } = await import(await moduleUrl("habit-flow"));
  assert.equal(HABIT_PERIOD_LABELS.flexible, "anytime");
  for (const [name, date] of [
    ["photo of the day", "2027-01-04"],
    ["reading time", "2027-01-04"],
    ["creative journaling", "2027-01-03"],
    ["personal curriculum session", "2027-01-05"],
  ]) {
    const occurrence = habitOnDate(find(name), date, "2027-01-04");
    assert.ok(occurrence, name);
    assert.equal(habitFlow(occurrence).period, "flexible", name);
    assert.equal(habitFlow({ ...occurrence, startTime: "19:30" }).period, "evening");
    assert.equal(
      habitFlow({ ...occurrence, task: { ...occurrence.task, time_of_day: "am" } }).period,
      "morning",
    );
  }
});

test("legacy day intensity cannot auto-complete a partial habit or rewrite saved history", async () => {
  const { derivedCompletions } = await import(await moduleUrl("habit-signals"));
  const habit = structuredClone(find("daily nutrition check-in"));
  habit.variants[0].steps = ["log meals and snacks", "review nutrition"];
  habit.variants[0].optional_steps = [];
  habit.variants[0].low_energy_steps = ["log meals and snacks"];
  habit.variants[0].recovery_steps = ["log meals and snacks"];
  const signals = [
    {
      date: "2027-01-01",
      foodLogged: true,
      waterMl: null,
      waterTarget: 2000,
      photo: false,
      intensity: "recovery",
    },
  ];
  const [partial] = derivedCompletions([habit], [], signals, "2027-01-04");
  assert.deepEqual(partial.completed_steps, ["log meals and snacks"]);
  assert.equal(partial.done, false);
  const historical = { ...partial, id: "saved", done: true, routine_intensity: "recovery" };
  assert.deepEqual(derivedCompletions([habit], [historical], signals, "2027-01-04"), [historical]);
  assert.equal(historical.done, true);
});
