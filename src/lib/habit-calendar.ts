import { habitFlow } from "./habit-flow";
import { addDays, parseISO } from "date-fns";
import type { CalendarEvent, Occurrence } from "./calendar-model";
import type { FullTask, CompletionRow } from "./routine-data";
import { habitDate, habitOnDate } from "./habit-model";

/** Projection only: never insert a second calendar record for a habit. */
export function habitCalendarOccurrences(
  routine: FullTask[],
  completions: CompletionRow[],
  legacyStart: string,
  from: string,
  to: string,
): Occurrence[] {
  const out: Occurrence[] = [];
  const done = new Set(completions.filter((c) => c.done).map((c) => `${c.task_id}:${c.date}`));
  for (let d = parseISO(from); habitDate(d) <= to; d = addDays(d, 1))
    for (const ft of routine) {
      const o = habitOnDate(ft, habitDate(d), legacyStart);
      if (!o?.calendar) continue;
      const event: CalendarEvent = {
        id: `habit:${o.key}`,
        user_id: ft.task.user_id,
        calendar_id: `habit:${ft.task.category}`,
        title: `${o.skipped ? "↷ " : done.has(o.key) ? "✓ " : ""}${ft.task.name}${o.duration !== null ? ` · ${o.duration} min` : ""}`,
        kind: "event",
        start_date: o.date,
        end_date: o.date,
        start_time: o.startTime,
        end_time: null,
        color: null,
        notes: o.variant.label,
        location: "",
        recurrence: null,
        excluded_dates: [],
        needs_review: false,
        source: "habit",
        import_key: null,
        habit: {
          flowOrder: habitFlow(o).sequence,
          period: habitFlow(o).period,
          taskId: ft.task.id,
          originalDate: o.originalDate,
          duration: o.duration,
          skipped: o.skipped,
        },
      };
      out.push({ ...event, key: o.key, occurrence_date: o.date, occurrence_end: o.date });
    }
  return out;
}
