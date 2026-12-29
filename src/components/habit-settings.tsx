import { calendarTimeInputValue } from "@/lib/calendar-time";
import { validateRepeatRule } from "@/lib/calendar-model";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { FullTask, VariantRow } from "@/lib/routine-data";
import type { Json } from "@/integrations/supabase/types";
import { type HabitRule, stringSteps } from "@/lib/habit-model";
import { RecurrenceEditor } from "./recurrence-editor";
import { toast } from "sonner";
import { reportError } from "@/lib/lifeos-data";

export function HabitSettings({ full, onChange }: { full: FullTask; onChange: () => void }) {
  const [draft, setDraft] = useState(full.task);
  const [saving, setSaving] = useState(false);
  return (
    <section className="surface mb-5 space-y-3 p-5">
      <h2>🌷 schedule & time budget</h2>
      <RecurrenceEditor
        legacy
        value={draft.recurrence as HabitRule | null}
        onChange={(r) => setDraft({ ...draft, recurrence: r as unknown as Json })}
      />
      <div className="grid grid-cols-2 gap-3">
        <label className="calendar-field">
          category
          <input
            value={draft.category}
            onChange={(e) => setDraft({ ...draft, category: e.target.value })}
          />
        </label>
        <label className="calendar-field">
          estimated minutes
          <input
            type="number"
            min={0}
            value={draft.duration_minutes ?? ""}
            onChange={(e) =>
              setDraft({
                ...draft,
                duration_minutes: e.target.value ? Number(e.target.value) : null,
              })
            }
          />
        </label>
        <label className="calendar-field">
          start time (optional)
          <input
            type="time"
            step={60}
            value={calendarTimeInputValue(draft.start_time)}
            onChange={(e) => setDraft({ ...draft, start_time: e.target.value || null })}
          />
        </label>
      </div>
      <label className="flex gap-2 text-sm">
        <input
          type="checkbox"
          checked={draft.show_on_calendar}
          onChange={(e) => setDraft({ ...draft, show_on_calendar: e.target.checked })}
        />
        show on calendar
      </label>
      <label className="flex gap-2 text-sm">
        <input
          type="checkbox"
          checked={draft.essential}
          onChange={(e) => setDraft({ ...draft, essential: e.target.checked })}
        />
        keep accessible in recovery mode
      </label>
      <label className="flex gap-2 text-sm">
        <input
          type="checkbox"
          checked={draft.enabled}
          onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
        />
        enabled
      </label>
      <p className="text-xs text-muted-foreground">
        leave start time empty for a flexible block. matching variant schedules take priority;
        higher variant order wins.
      </p>
      <button
        className="calendar-button"
        disabled={saving}
        onClick={async () => {
          setSaving(true);
          try {
            if (draft.recurrence) {
              const rule = draft.recurrence as unknown as HabitRule;
              const invalid = validateRepeatRule(rule, rule.start);
              if (invalid) throw new Error(invalid);
            }
            const { error } = await supabase
              .from("tasks")
              .update({
                recurrence: draft.recurrence,
                category: draft.category,
                duration_minutes: draft.duration_minutes,
                start_time: draft.start_time,
                show_on_calendar: draft.show_on_calendar,
                essential: draft.essential,
                enabled: draft.enabled,
              })
              .eq("id", draft.id);
            if (error) throw error;
            onChange();
            toast.success("schedule saved");
          } catch (e) {
            toast.error(reportError(e));
          } finally {
            setSaving(false);
          }
        }}
      >
        save schedule
      </button>
    </section>
  );
}
export function VariantSettings({
  variant,
  onUpdate,
}: {
  variant: VariantRow;
  onUpdate: (patch: Partial<VariantRow>) => void;
}) {
  return (
    <details className="my-3 space-y-3">
      <summary className="cursor-pointer text-xs">schedule, duration & reduced routines</summary>
      <RecurrenceEditor
        legacy
        value={variant.recurrence as HabitRule | null}
        onChange={(r) => onUpdate({ recurrence: r as unknown as Json })}
      />
      <div className="grid grid-cols-2 gap-3">
        <label className="calendar-field">
          minutes
          <input
            type="number"
            min={0}
            defaultValue={variant.duration_minutes ?? ""}
            onBlur={(e) =>
              onUpdate({ duration_minutes: e.target.value ? Number(e.target.value) : null })
            }
          />
        </label>
        <label className="calendar-field">
          start time
          <input
            type="time"
            step={60}
            defaultValue={calendarTimeInputValue(variant.start_time)}
            onBlur={(e) => onUpdate({ start_time: e.target.value || null })}
          />
        </label>
      </div>
      <label className="calendar-field">
        calendar
        <select
          value={variant.show_on_calendar === null ? "inherit" : String(variant.show_on_calendar)}
          onChange={(e) =>
            onUpdate({
              show_on_calendar: e.target.value === "inherit" ? null : e.target.value === "true",
            })
          }
        >
          <option value="inherit">use parent setting</option>
          <option value="true">visible</option>
          <option value="false">hidden</option>
        </select>
      </label>
      <label className="calendar-field">
        description
        <textarea
          defaultValue={variant.description}
          onBlur={(e) => onUpdate({ description: e.target.value })}
        />
      </label>
      {(["optional_steps", "low_energy_steps", "recovery_steps"] as const).map((field) => (
        <label key={field} className="calendar-field">
          {field.replaceAll("_", " ")} (one existing step per line)
          <textarea
            defaultValue={stringSteps(variant[field]).join("\n")}
            onBlur={(e) =>
              onUpdate({
                [field]: e.target.value
                  .split("\n")
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
          />
        </label>
      ))}
    </details>
  );
}
