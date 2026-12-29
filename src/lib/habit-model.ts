import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { recurrenceMatches, type RepeatRule } from "./calendar-model";
import type { FullTask, VariantRow } from "./routine-data";

export type HabitRule = RepeatRule & { start: string };
export type RoutineTransition = {
  retireFrom: string;
  retiredTaskIds: string[];
  warmupFrom: string;
  warmupThrough: string;
};
export type Intensity = "full" | "low" | "recovery";
export type HabitOverride = {
  taskId: string;
  originalDate: string;
  date: string;
  status?: "skip" | "na";
  variantId?: string;
  duration?: number | null;
  startTime?: string | null;
  scope?: "occurrence" | "future";
  recurrence?: HabitRule;
};
export type HabitOccurrence = {
  task: FullTask["task"];
  variant: VariantRow;
  date: string;
  originalDate: string;
  key: string;
  duration: number | null;
  startTime: string | null;
  calendar: boolean;
  skipped: boolean;
};
export function stringSteps(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((s): s is string => typeof s === "string") : [];
}
export function requiredSteps(variant: VariantRow, intensity: Intensity = "full") {
  const mode =
    intensity === "low"
      ? stringSteps(variant.low_energy_steps)
      : intensity === "recovery"
        ? stringSteps(variant.recovery_steps)
        : [];
  return (mode.length ? mode : stringSteps(variant.steps)).filter(
    (s) => !stringSteps(variant.optional_steps).includes(s),
  );
}
function ruleFor(value: unknown): HabitRule | null {
  return value && typeof value === "object" && "frequency" in value && "start" in value
    ? (value as HabitRule)
    : null;
}
function baseVariant(ft: FullTask, date: string, legacyStart: string, future?: HabitOverride) {
  if (ft.task.enabled === false) return undefined;
  if (isWarmupDate(ft, date) && !future?.recurrence) return warmupVariant(ft, date);
  const rule = future?.recurrence ?? ruleFor(ft.task.recurrence);
  const matches = [...ft.variants]
    .sort((a, b) => b.sort_order - a.sort_order)
    .filter((v) => {
      const r = ruleFor(v.recurrence);
      return r && recurrenceMatches(r, r.start, date);
    });
  if (matches.length && !future?.recurrence) return matches[0];
  if (rule) {
    if (!recurrenceMatches(rule, rule.start, date)) return undefined;
    return (
      ft.variants.find((v) => v.id === future?.variantId) ??
      ft.variants.find((v) => !ruleFor(v.recurrence))
    );
  }
  const diff = differenceInCalendarDays(parseISO(date), parseISO(legacyStart));
  const day = (((diff % 28) + 28) % 28) + 1;
  return ft.variants.find(
    (v) => v.id === ft.schedule.find((s) => s.schedule_slot === day)?.variant_id,
  );
}
/** One parent per date; explicit special variant priority replaces a standard match. */
export function habitOnDate(
  ft: FullTask,
  date: string,
  legacyStart: string,
): HabitOccurrence | null {
  if (ft.task.enabled === false || isRetiredOn(ft, date)) return null;
  const overrides = ft.overrides ?? [];
  const future = overrides
    .filter((o) => o.scope === "future" && o.originalDate <= date)
    .sort((a, b) => b.originalDate.localeCompare(a.originalDate))[0];
  const movedHere = overrides.find(
    (o) => o.scope !== "future" && o.date === date && o.originalDate !== date,
  );
  const movedAway = overrides.some(
    (o) => o.scope !== "future" && o.originalDate === date && o.date !== date,
  );
  if (movedAway && !movedHere) return null;
  const override =
    movedHere ?? overrides.find((o) => o.scope !== "future" && o.originalDate === date);
  const originalDate = override?.originalDate ?? date;
  const variant =
    ft.variants.find((v) => v.id === override?.variantId) ??
    baseVariant(ft, originalDate, legacyStart, future);
  if (!variant) return null;
  return {
    task: ft.task,
    variant,
    date,
    originalDate,
    key: `${ft.task.id}:${originalDate}`,
    duration:
      override?.duration !== undefined
        ? override.duration
        : future?.duration !== undefined
          ? future.duration
          : (variant.duration_minutes ?? ft.task.duration_minutes ?? null),
    startTime:
      override?.startTime !== undefined
        ? override.startTime
        : future?.startTime !== undefined
          ? future.startTime
          : (variant.start_time ?? ft.task.start_time ?? null),
    calendar: variant.show_on_calendar ?? ft.task.show_on_calendar ?? false,
    skipped: override?.status === "skip" || override?.status === "na",
  };
}
export function habitDate(date: Date) {
  return format(date, "yyyy-MM-dd");
}

export const defaultRule = (start = "2027-01-01"): HabitRule => ({
  start,
  frequency: "daily",
  interval: 1,
  until: null,
  weekdays: [1],
});

export function hasHabitRecurrence(ft: FullTask): boolean {
  return !!ruleFor(ft.task.recurrence) || ft.variants.some((v) => !!ruleFor(v.recurrence));
}
export function habitScheduleStart(ft: FullTask): string | null {
  return (
    [ruleFor(ft.task.recurrence), ...ft.variants.map((v) => ruleFor(v.recurrence))]
      .filter((r): r is HabitRule => !!r && !(r.frequency === "weekly" && !r.weekdays.length))
      .map((r) => r.start)
      .sort()[0] ?? null
  );
}
export function describeHabitRule(value: unknown): string {
  const r = ruleFor(value);
  if (!r) return "uses parent / legacy schedule";
  const weekdays = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  if (r.frequency === "weekly" && !r.weekdays.length) return "manual variant";
  if (r.frequency === "once") return `once on ${r.start}`;
  if (r.frequency === "cycle")
    return `days ${(r.cycleDays ?? [1]).join(", ")} of a ${r.cycleLength ?? 28}-day cycle · starts ${r.start}`;
  const unit =
    r.frequency === "interval"
      ? "day"
      : r.frequency === "yearly"
        ? "year"
        : r.frequency === "quarterly"
          ? "quarter"
          : r.frequency === "monthly"
            ? "month"
            : r.frequency === "weekly"
              ? "week"
              : "day";
  let pattern =
    r.interval === 1
      ? { day: "daily", week: "weekly", month: "monthly", quarter: "quarterly", year: "annually" }[
          unit
        ]
      : `every ${r.interval} ${unit}s`;
  if (r.frequency === "weekly")
    pattern += ` · ${[1, 2, 3, 4, 5, 6, 0]
      .filter((d) => r.weekdays.includes(d))
      .map((d) => weekdays[d])
      .join(", ")}`;
  if (["monthly", "quarterly", "yearly"].includes(r.frequency))
    pattern += r.ordinal
      ? ` · ${r.ordinal === -1 ? "last" : ["", "first", "second", "third", "fourth"][r.ordinal]} ${weekdays[r.weekday ?? 0]}`
      : ` · day ${r.monthDay ?? Number(r.start.slice(8))}`;
  return `${pattern} · starts ${r.start}${r.until ? ` · ends ${r.until}` : ""}`;
}
export function habitScheduleSummary(ft: FullTask): string {
  if (ft.task.enabled === false) return "disabled";
  if (ruleFor(ft.task.recurrence)) return describeHabitRule(ft.task.recurrence);
  if (hasHabitRecurrence(ft))
    return `variant schedules · starts ${habitScheduleStart(ft) ?? "when assigned"}`;
  return `${ft.schedule.filter((s) => s.variant_id).length} scheduled cycle days`;
}

export function isRetiredOn(ft: FullTask, date: string): boolean {
  return (
    !!ft.transition &&
    date >= ft.transition.retireFrom &&
    ft.transition.retiredTaskIds.includes(ft.task.id)
  );
}
export function isWarmupDate(ft: FullTask, date: string): boolean {
  return (
    !!ft.transition &&
    !!ft.task.seed_key?.startsWith("2027-") &&
    date >= ft.transition.warmupFrom &&
    date <= ft.transition.warmupThrough
  );
}
/** A separate introductory week: no maintenance cycle is consumed or shifted. */
function warmupVariant(ft: FullTask, date: string): VariantRow | undefined {
  const transition = ft.transition!;
  const match = (value: unknown) => {
    const r = ruleFor(value);
    if (!r) return false;
    if (["daily", "weekly"].includes(r.frequency))
      return recurrenceMatches({ ...r, interval: 1 }, transition.warmupFrom, date);
    // A full weekly set encoded in the maintenance cycle (body reset / hair removal).
    if (r.frequency === "cycle" && r.cycleLength === 28 && r.cycleDays?.length === 4) {
      const weekdays = [...new Set(r.cycleDays.map((d) => d % 7))];
      return weekdays.length === 1 && parseISO(date).getDay() === weekdays[0];
    }
    return false;
  };
  const variants = [...ft.variants].sort((a, b) => b.sort_order - a.sort_order);
  const specific = variants.find((v) => match(v.recurrence));
  if (specific) return specific;
  if (match(ft.task.recurrence)) return variants.find((v) => !ruleFor(v.recurrence));
  return undefined;
}
