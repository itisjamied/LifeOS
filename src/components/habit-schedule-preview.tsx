import { useState } from "react";
import { addDays, format, parseISO } from "date-fns";
import type { FullTask } from "@/lib/routine-data";
import { describeHabitRule, habitOnDate, habitScheduleStart } from "@/lib/habit-model";

export function HabitSchedulePreview({ full }: { full: FullTask }) {
  const start = habitScheduleStart(full);
  const today = format(new Date(), "yyyy-MM-dd");
  const [from, setFrom] = useState(start && start > today ? start : today);
  return (
    <section className="surface mb-5 w-full min-w-0 space-y-3 p-4">
      <h2>🗓️ scheduled dates</h2>
      <p className="text-xs text-muted-foreground">
        this routine uses recurrence rules. its dates are generated automatically; you do not need
        to fill the old 28-slot grid.
      </p>
      {full.task.recurrence && <p className="text-sm">{describeHabitRule(full.task.recurrence)}</p>}
      <ul className="space-y-1 text-xs">
        {full.variants
          .filter((v) => v.recurrence)
          .map((v) => (
            <li key={v.id}>
              <span className="font-semibold">{v.label}</span>: {describeHabitRule(v.recurrence)}
            </li>
          ))}
      </ul>
      <label className="calendar-field">
        preview 28 days starting
        <input
          type="date"
          value={from}
          onChange={(e) => {
            if (e.target.value) setFrom(e.target.value);
          }}
        />
      </label>
      <div className="grid min-w-0 grid-cols-2 gap-2 min-[400px]:grid-cols-3 sm:grid-cols-4 lg:grid-cols-7">
        {Array.from({ length: 28 }, (_, i) => {
          const date = addDays(parseISO(from), i),
            key = format(date, "yyyy-MM-dd");
          const o = habitOnDate(full, key, "2027-01-04");
          return (
            <div
              key={key}
              className={`min-w-0 rounded-lg border border-border p-2 text-xs ${o ? "bg-primary/10" : "text-muted-foreground"}`}
            >
              <p className="whitespace-nowrap">{format(date, "EEE M/d")}</p>
              <p className="mt-1 [overflow-wrap:anywhere]">{o?.variant.label ?? "—"}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
