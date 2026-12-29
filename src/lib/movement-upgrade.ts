import { supabase } from "@/integrations/supabase/client";
import library from "./seed-2027-library.json";
import type { TaskRow, VariantRow } from "./routine-data";

const pending = new Map<string, Promise<boolean>>();

/** Update the imported movement routine once, retaining task/variant IDs and history. */
export function upgradeMovement(userId: string, tasks: TaskRow[], variants: VariantRow[]) {
  const existing = pending.get(userId);
  if (existing) return existing;
  const run = (async () => {
    const fitness = tasks.find((t) => t.seed_key === "2027-fitness-class");
    if (!fitness) return false;
    const key = "movement-unified-v1";
    const marker = await supabase
      .from("lifeos_records")
      .select("id")
      .eq("user_id", userId)
      .eq("kind", "preferences")
      .eq("key", key)
      .maybeSingle();
    if (marker.error) throw marker.error;
    if (marker.data) return false;

    const desired = library.find((h) => h.key === fitness.seed_key)!;
    const owned = variants.filter((v) => v.task_id === fitness.id);
    // Only replace untouched imported step sets; custom steps and schedules stay intact.
    for (const variant of owned) {
      const target = desired.variants.find((v) => v.label === variant.label);
      if (!target || variant.label === "rest and recovery") continue;
      const patch: Partial<VariantRow> = {};
      const equal = (value: unknown, expected: string[]) =>
        JSON.stringify(value) === JSON.stringify(expected);
      if (equal(variant.steps, ["get ready for class", variant.label])) patch.steps = target.steps;
      if (equal(variant.low_energy_steps, ["get ready for class", variant.label]))
        patch.low_energy_steps = target.low_energy_steps;
      if (equal(variant.recovery_steps, ["get ready for class"]))
        patch.recovery_steps = target.recovery_steps;
      if (Object.keys(patch).length) {
        const result = await supabase
          .from("task_variants")
          .update(patch)
          .eq("user_id", userId)
          .eq("id", variant.id);
        if (result.error) throw result.error;
      }
    }
    const home = desired.variants.find((v) => v.label === "at-home deep stretch")!;
    if (!owned.some((v) => v.label === home.label)) {
      const result = await supabase.from("task_variants").upsert(
        {
          // A stable ID makes retries and simultaneous tabs converge on one option.
          id: fitness.id,
          user_id: userId,
          task_id: fitness.id,
          label: home.label,
          symbol: home.symbol,
          steps: home.steps,
          low_energy_steps: home.low_energy_steps,
          recovery_steps: home.recovery_steps,
          optional_steps: home.optional_steps,
          recurrence: home.recurrence,
          duration_minutes: home.duration,
          show_on_calendar: home.calendar,
          start_time: home.start_time,
          sort_order: home.priority,
        },
        { onConflict: "id", ignoreDuplicates: true },
      );
      if (result.error) throw result.error;
    }
    if (fitness.name === "🏋🏽‍♀️ fitness class") {
      const result = await supabase
        .from("tasks")
        .update({ name: desired.name })
        .eq("user_id", userId)
        .eq("id", fitness.id)
        .eq("name", fitness.name);
      if (result.error) throw result.error;
    }
    const prep = tasks.find((t) => t.seed_key === "2027-preworkout-prep");
    if (prep?.enabled) {
      const result = await supabase
        .from("tasks")
        .update({ enabled: false })
        .eq("user_id", userId)
        .eq("id", prep.id);
      if (result.error) throw result.error;
    }
    const saved = await supabase.from("lifeos_records").upsert(
      {
        user_id: userId,
        kind: "preferences",
        key,
        payload: { version: 1 },
      },
      { onConflict: "user_id,kind,key" },
    );
    if (saved.error) throw saved.error;
    return true;
  })().finally(() => pending.delete(userId));
  pending.set(userId, run);
  return run;
}
