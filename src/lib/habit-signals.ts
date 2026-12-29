import { addDays, parseISO } from "date-fns";
import type { CompletionRow, FullTask } from "./routine-data";
import { habitDate, habitOnDate, requiredSteps, stringSteps, type Intensity } from "./habit-model";
export type DaySignals = {
  date: string;
  foodLogged: boolean;
  waterMl: number | null;
  waterTarget: number;
  photo: boolean;
  intensity?: Intensity;
};
/** Read-time projection from actual logs. A manually saved completion overrides automation. */
export function derivedCompletions(
  routine: FullTask[],
  rows: CompletionRow[],
  signals: DaySignals[],
  legacyStart: string,
): CompletionRow[] {
  const out = rows.map((c) => {
    if (!c.done || !c.routine_intensity || c.routine_intensity === "full") return c;
    const ft = routine.find((ft) => ft.task.id === c.task_id);
    if (!ft) return c;
    const signal = signals.find(
      (s) => habitOnDate(ft, s.date, legacyStart)?.originalDate === c.date,
    );
    if (!signal) return c;
    const o = habitOnDate(ft, signal.date, legacyStart);
    if (!o) return c;
    const completed = stringSteps(c.completed_steps),
      skipped = stringSteps(c.skipped_steps);
    return {
      ...c,
      done: requiredSteps(o.variant, signal.intensity ?? "full").every(
        (step) => completed.includes(step) || skipped.includes(step),
      ),
    };
  });
  for (const s of signals)
    for (const ft of routine) {
      const o = habitOnDate(ft, s.date, legacyStart);
      if (!o || o.skipped || out.some((c) => c.task_id === ft.task.id && c.date === o.originalDate))
        continue;
      const steps = stringSteps(o.variant.steps);
      const completed = steps.filter(
        (step) =>
          (s.foodLogged && step === "log meals and snacks") ||
          (s.waterMl !== null &&
            s.waterMl >= s.waterTarget &&
            ["review hydration", "hydration goal"].includes(step)) ||
          (s.photo && ["capture or choose a photo", "add photo to lifeos"].includes(step)),
      );
      if (!completed.length) continue;
      const required = requiredSteps(o.variant, s.intensity ?? "full");
      out.push({
        id: `derived:${o.key}`,
        user_id: ft.task.user_id,
        task_id: ft.task.id,
        date: o.originalDate,
        completed_steps: completed,
        skipped_steps: [],
        done: required.length > 0 && required.every((step) => completed.includes(step)),
        skipped: false,
        completed_at: null,
      });
    }
  return out;
}
