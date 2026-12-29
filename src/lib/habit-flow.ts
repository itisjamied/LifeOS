import type { HabitOccurrence } from "./habit-model";

export const HABIT_PERIODS = ["morning", "midday", "flexible", "evening", "night"] as const;
export type HabitPeriod = (typeof HABIT_PERIODS)[number];
export const HABIT_PERIOD_LABELS: Record<HabitPeriod, string> = {
  morning: "morning",
  midday: "midday",
  flexible: "anytime",
  evening: "evening",
  night: "night",
};
// Qualitative sequence only. These are not start times or time blocks.
type DefaultFlow = { period: HabitPeriod; order: number; originalTime: string };
const flows: [string, HabitPeriod, number, string][] = [
  ["morning-mindfulness", "morning", 10, "am"],
  ["morning-oral-care", "morning", 20, "am"],
  ["preworkout-prep", "morning", 30, "am"],
  ["fitness-class", "morning", 40, "any"],
  ["hair-wash-day", "morning", 50, "any"],
  ["hair-removal", "morning", 55, "any"],
  ["weekly-body-reset", "morning", 60, "any"],
  ["morning-body-care", "morning", 70, "am"],
  ["morning-hair-care", "morning", 80, "am"],
  ["morning-skincare", "morning", 90, "am"],
  ["morning-brows", "morning", 100, "am"],
  ["lash-maintenance", "morning", 110, "any"],
  ["daily-hand-care", "flexible", 120, "any"],
  ["workday-food-prep", "morning", 130, "am"],
  ["personal-curriculum-session", "flexible", 140, "any"],
  ["midday-skincare", "midday", 5, "other"],
  ["weekly-home-reset", "flexible", 10, "any"],
  ["monthly-home-reset", "flexible", 20, "any"],
  ["grocery-reset", "flexible", 30, "any"],
  ["sunday-meal-prep", "flexible", 40, "any"],
  ["cookbook-club", "flexible", 50, "any"],
  ["quarterly-hair-trim", "flexible", 60, "any"],
  ["brow-reset", "flexible", 70, "any"],
  ["brow-lamination", "flexible", 75, "any"],
  ["monthly-facial-reset", "flexible", 80, "any"],
  ["manicure-reset", "flexible", 90, "any"],
  ["monthly-pedicure", "flexible", 100, "any"],
  ["social-planning", "flexible", 110, "any"],
  ["monthly-life-reset", "flexible", 120, "any"],
  ["quarterly-life-review", "flexible", 130, "any"],
  ["annual-reset", "flexible", 140, "any"],
  ["creative-journaling", "flexible", 150, "any"],
  ["evening-mobility", "evening", 20, "pm"],
  ["evening-body-care", "evening", 30, "pm"],
  ["evening-hair-care", "evening", 40, "pm"],
  ["daily-nutrition-checkin", "evening", 50, "any"],
  ["photo-of-the-day", "flexible", 60, "any"],
  ["evening-brows", "evening", 70, "pm"],
  ["evening-skincare", "evening", 80, "pm"],
  ["evening-oral-care", "evening", 90, "pm"],
  ["evening-foot-care", "evening", 100, "pm"],
  ["optional-lash-serum", "evening", 110, "pm"],
  ["daily-reflection", "night", 10, "pm"],
  ["reading-time", "flexible", 20, "any"],
  ["movie-night", "night", 999, "any"],
];
export const DEFAULT_HABIT_FLOW: Record<string, DefaultFlow> = Object.fromEntries(
  flows.map(([key, period, order, originalTime]) => [
    `2027-${key}`,
    { period, order, originalTime },
  ]),
);
type FlowOccurrence = Pick<HabitOccurrence, "task" | "variant" | "startTime">;
function storedPeriod(value: string): HabitPeriod {
  return value === "am"
    ? "morning"
    : value === "pm"
      ? "evening"
      : value === "other" || value === "midday"
        ? "midday"
        : value === "night"
          ? "night"
          : "flexible";
}
export function habitFlow(occurrence: FlowOccurrence) {
  const { task, variant, startTime } = occurrence;
  const policy = task.seed_key ? DEFAULT_HABIT_FLOW[task.seed_key] : undefined;
  const inferred = !policy || task.time_of_day === policy.originalTime;
  let period = policy && inferred ? policy.period : storedPeriod(task.time_of_day);
  let order = policy?.order ?? 500;
  if (
    inferred &&
    task.seed_key === "2027-fitness-class" &&
    ["at-home deep stretch", "rest and recovery"].includes(variant.label.toLowerCase())
  ) {
    period = "flexible";
  }
  if (
    inferred &&
    task.seed_key === "2027-lash-maintenance" &&
    variant.label.toLowerCase().includes("removal")
  ) {
    period = "evening";
    order = 10;
  }
  if (
    inferred &&
    task.seed_key === "2027-manicure-reset" &&
    variant.label.toLowerCase().includes("removal")
  ) {
    period = "evening";
    order = 15;
  }
  // Existing reorder controls save indexes below the seed's 1000+ range.
  if (Number.isFinite(task.sort_order) && task.sort_order < 1000) order = task.sort_order;
  if (task.seed_key === "2027-movie-night" && !startTime) order = 999;
  if (startTime) {
    const hour = Number(startTime.slice(0, 2));
    period = hour < 12 ? "morning" : hour < 17 ? "midday" : hour < 21 ? "evening" : "night";
  }
  return { period, order, sequence: HABIT_PERIODS.indexOf(period) * 1000 + order };
}
/** Explicit times stay chronological; untimed routines sit after their earlier routine anchors. */
export function orderHabitOccurrences<T extends HabitOccurrence>(occurrences: T[]): T[] {
  return HABIT_PERIODS.flatMap((period) => {
    const group = occurrences.filter((o) => habitFlow(o).period === period);
    const timed = group
      .filter((o) => o.startTime)
      .sort(
        (a, b) =>
          a.startTime!.localeCompare(b.startTime!) || habitFlow(a).order - habitFlow(b).order,
      );
    const position = (o: T) => {
      if (o.startTime) return timed.indexOf(o) * 2 + 1;
      let preceding = -1;
      timed.forEach((anchor, index) => {
        if (habitFlow(anchor).order <= habitFlow(o).order) preceding = index;
      });
      return (preceding + 1) * 2;
    };
    return [...group].sort(
      (a, b) =>
        position(a) - position(b) ||
        habitFlow(a).order - habitFlow(b).order ||
        (a.task.sort_order ?? 0) - (b.task.sort_order ?? 0) ||
        a.task.id.localeCompare(b.task.id),
    );
  });
}
