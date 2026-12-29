import { calendarTimeInputValue } from "@/lib/calendar-time";
import { CalendarDialog } from "./calendar/calendar-dialog";
import { validateRepeatRule } from "@/lib/calendar-model";
import { habitOnDate, defaultRule, habitDate } from "@/lib/habit-model";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import type { FullTask } from "@/lib/routine-data";
import type { HabitOccurrence, HabitOverride, HabitRule } from "@/lib/habit-model";
import { putRecord, removeRecord, records, reportError } from "@/lib/lifeos-data";
import { supabase } from "@/integrations/supabase/client";
import { RecurrenceEditor } from "./recurrence-editor";
import { toast } from "sonner";

export function HabitOccurrenceDialog({
  userId,
  full,
  occurrence,
  done,
  onClose,
  onSaved,
}: {
  userId: string;
  full: FullTask;
  occurrence: HabitOccurrence;
  done?: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const existing = full.overrides?.find(
    (o) => o.originalDate === occurrence.originalDate && o.scope !== "future",
  );
  const [draft, setDraft] = useState<HabitOverride>(
    existing ?? {
      taskId: full.task.id,
      originalDate: occurrence.originalDate,
      date: occurrence.date,
      variantId: occurrence.variant.id,
      duration: occurrence.duration,
      startTime: occurrence.startTime,
      scope: "occurrence",
    },
  );
  const [rule, setRule] = useState<HabitRule | null>(
    (full.task.recurrence as HabitRule | null) ?? defaultRule(occurrence.date),
  );
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
      onSaved();
      onClose();
    } catch (e) {
      toast.error(reportError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <CalendarDialog title={full.task.name} onClose={onClose} busy={busy}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            if (draft.scope === "future" && !rule) throw new Error("choose a future recurrence");
            if (draft.scope === "future" && rule) {
              const error = validateRepeatRule(rule, draft.date);
              if (error) throw new Error(error);
            }
            if (draft.scope !== "future" && draft.date !== draft.originalDate) {
              const target = habitOnDate(full, draft.date, "2027-01-04");
              if (target && target.originalDate !== draft.originalDate)
                throw new Error("this habit already has an occurrence on that date");
            }
            await putRecord(
              userId,
              "override",
              `${full.task.id}:${draft.originalDate}:${draft.scope}`,
              {
                ...draft,
                ...(draft.scope === "future"
                  ? { recurrence: { ...rule!, start: draft.date } }
                  : {}),
              },
              draft.originalDate,
            );
          });
        }}
      >
        <h2>{full.task.name}</h2>
        <p className="text-xs text-muted-foreground">
          {occurrence.variant.label} · {occurrence.duration ?? "—"} min ·{" "}
          {done ? "complete" : "open"}
        </p>
        <label className="calendar-field">
          edit
          <select
            value={draft.scope}
            onChange={(e) =>
              setDraft({ ...draft, scope: e.target.value as HabitOverride["scope"] })
            }
          >
            <option value="occurrence">this occurrence</option>
            <option value="future">this and future occurrences</option>
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="calendar-field">
            date
            <input
              required
              type="date"
              value={draft.date}
              onChange={(e) => setDraft({ ...draft, date: e.target.value })}
            />
          </label>
          <label className="calendar-field">
            minutes
            <input
              type="number"
              min={0}
              value={draft.duration ?? ""}
              onChange={(e) =>
                setDraft({ ...draft, duration: e.target.value ? Number(e.target.value) : null })
              }
            />
          </label>
          <label className="calendar-field">
            start time (optional)
            <input
              type="time"
              step={60}
              value={calendarTimeInputValue(draft.startTime)}
              onChange={(e) => setDraft({ ...draft, startTime: e.target.value || null })}
            />
          </label>
          <label className="calendar-field">
            status
            <select
              value={draft.status ?? "scheduled"}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  status:
                    e.target.value === "scheduled" ? undefined : (e.target.value as "skip" | "na"),
                })
              }
            >
              <option value="scheduled">scheduled</option>
              <option value="skip">intentionally skipped</option>
              <option value="na">not applicable</option>
            </select>
          </label>
        </div>
        <label className="calendar-field">
          variant
          <select
            value={draft.variantId}
            onChange={(e) => setDraft({ ...draft, variantId: e.target.value })}
          >
            {full.variants.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
        {draft.scope === "future" && <RecurrenceEditor value={rule} onChange={setRule} />}
        <div className="flex flex-wrap gap-2">
          <button className="calendar-button calendar-primary" disabled={busy}>
            save occurrence
          </button>
          <button
            type="button"
            className="calendar-button"
            disabled={busy || occurrence.date > habitDate(new Date())}
            onClick={() =>
              void run(async () => {
                const { error } = await supabase.rpc("save_habit_completion", {
                  habit_id: full.task.id,
                  occurrence_date: occurrence.originalDate,
                  completed: !done ? occurrence.variant.steps : [],
                  omitted: [],
                  is_done: !done,
                  is_skipped: false,
                  intensity: "full",
                });
                if (error) throw error;
              })
            }
          >
            {done ? "clear completion" : "complete habit"}
          </button>
          <button
            type="button"
            className="calendar-button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const rows = await records<HabitOverride>(userId, "override");
                const r = rows.find(
                  (r) =>
                    r.payload.taskId === full.task.id &&
                    r.payload.originalDate === occurrence.originalDate &&
                    r.payload.scope === draft.scope,
                );
                if (r) await removeRecord(r.id);
              })
            }
          >
            restore occurrence
          </button>
          <button type="button" className="calendar-button" onClick={onClose}>
            close
          </button>
        </div>
        <Link className="block text-sm underline" to="/manage">
          edit entire series in routine editor
        </Link>
      </form>
    </CalendarDialog>
  );
}
