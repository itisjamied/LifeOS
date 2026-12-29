import { habitOnDate } from "./habit-model";
import { derivedCompletions } from "./habit-signals";
import { upgradeMovement } from "./movement-upgrade";
import type { Intensity } from "./habit-model";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type TaskRow = Database["public"]["Tables"]["tasks"]["Row"];
export type VariantRow = Database["public"]["Tables"]["task_variants"]["Row"];
export type ScheduleRow = Database["public"]["Tables"]["task_schedule"]["Row"];
export type CompletionRow = Database["public"]["Tables"]["completions"]["Row"];

import { records } from "./lifeos-data";
import type { HabitOverride, RoutineTransition } from "./habit-model";

export interface FullTask {
  transition?: RoutineTransition;
  overrides?: HabitOverride[];
  task: TaskRow;
  variants: VariantRow[];
  schedule: ScheduleRow[]; // length up to 28
}

export async function fetchAllRoutine(userId: string): Promise<FullTask[]> {
  const [tasksResult, variantsResult, scheduleResult] = await Promise.all([
    supabase.from("tasks").select("*").eq("user_id", userId).order("sort_order"),
    supabase.from("task_variants").select("*").eq("user_id", userId).order("sort_order"),
    supabase.from("task_schedule").select("*").eq("user_id", userId),
  ]);
  for (const result of [tasksResult, variantsResult, scheduleResult])
    if (result.error) throw result.error;
  const tasks = tasksResult.data,
    variants = variantsResult.data,
    schedule = scheduleResult.data;
  if (await upgradeMovement(userId, tasks ?? [], variants ?? [])) return fetchAllRoutine(userId);
  let overrides: HabitOverride[] = [];
  const overrideResult = await supabase
    .from("lifeos_records")
    .select("payload")
    .eq("user_id", userId)
    .eq("kind", "override");
  if (
    overrideResult.error &&
    overrideResult.error.code !== "42P01" &&
    overrideResult.error.code !== "PGRST205"
  )
    throw overrideResult.error;
  overrides = (overrideResult.data ?? []).map((r) => r.payload as unknown as HabitOverride);
  const transitionResult = await supabase
    .from("lifeos_records")
    .select("payload")
    .eq("user_id", userId)
    .eq("kind", "preferences")
    .eq("key", "routine-transition-2027")
    .maybeSingle();
  if (transitionResult.error && !["42P01", "PGRST205"].includes(transitionResult.error.code))
    throw transitionResult.error;
  const transition = transitionResult.data?.payload as unknown as RoutineTransition | undefined;
  const out: FullTask[] = [];
  for (const t of tasks ?? []) {
    out.push({
      task: t,
      transition,
      overrides: overrides.filter((o) => o.taskId === t.id),
      variants: (variants ?? []).filter((v) => v.task_id === t.id),
      schedule: (schedule ?? []).filter((s) => s.task_id === t.id),
    });
  }
  return out;
}

export async function fetchCompletionsForDate(
  userId: string,
  date: string,
  routine?: FullTask[],
  legacyStart = date,
) {
  const all = routine ?? (await fetchAllRoutine(userId));
  const rows = await fetchRoutineCompletions(userId, all, date, date, legacyStart);
  return rows.filter((c) =>
    all.some((ft) => {
      const o = habitOnDate(ft, date, legacyStart);
      return o?.task.id === c.task_id && o.originalDate === c.date;
    }),
  );
}

export async function fetchProfile(userId: string) {
  const { data } = await supabase.from("profiles").select("*").eq("id", userId).single();
  return data;
}

/** Includes source-date records for moved occurrences, with real-log derived subtasks. */
export async function fetchRoutineCompletions(
  userId: string,
  routine: FullTask[],
  from: string,
  to: string,
  legacyStart = from,
): Promise<CompletionRow[]> {
  const originalDates = routine
    .flatMap((ft) => ft.overrides ?? [])
    .filter((o) => o.date >= from && o.date <= to)
    .map((o) => o.originalDate);
  const first = [from, ...originalDates].sort()[0],
    last = [to, ...originalDates].sort().at(-1)!;
  const [completions, signals, photos, preferences] = await Promise.all([
    completionRows(userId, first, last).then((data) => ({ data, error: null })),
    records(userId, ["food", "water", "day"], from, to).then((data) => ({ data, error: null })),
    supabase
      .from("daily_photos")
      .select("photo_date")
      .eq("user_id", userId)
      .gte("photo_date", from)
      .lte("photo_date", to),
    supabase
      .from("lifeos_records")
      .select("payload")
      .eq("user_id", userId)
      .eq("kind", "preferences")
      .eq("key", "nutrition")
      .maybeSingle(),
  ]);
  for (const result of [completions, signals, photos, preferences])
    if (result.error) throw result.error;
  const dates = [
    ...new Set([
      ...(signals.data ?? []).map((r) => r.date!),
      ...(photos.data ?? []).map((p) => p.photo_date),
    ]),
  ];
  const prefs = preferences.data?.payload as { water?: number[] } | undefined;
  const daySignals = dates.map((date) => {
    const day = (signals.data ?? []).filter((r) => r.date === date);
    const water = day.filter((r) => r.kind === "water");
    return {
      date,
      foodLogged: day.some((r) => r.kind === "food"),
      waterMl: water.length
        ? water.reduce((sum, r) => sum + Number((r.payload as { ml: number }).ml), 0)
        : null,
      waterTarget: prefs?.water?.[0] ?? 2000,
      photo: (photos.data ?? []).some((p) => p.photo_date === date),
      intensity: (
        day.find((r) => r.kind === "day")?.payload as { intensity?: Intensity } | undefined
      )?.intensity,
    };
  });
  return derivedCompletions(routine, completions.data ?? [], daySignals, legacyStart);
}

async function completionRows(userId: string, from: string, to: string): Promise<CompletionRow[]> {
  const all: CompletionRow[] = [];
  for (let page = 0; ; page++) {
    const { data, error } = await supabase
      .from("completions")
      .select("*")
      .eq("user_id", userId)
      .gte("date", from)
      .lte("date", to)
      .order("date")
      .order("task_id")
      .range(page * 1000, page * 1000 + 999);
    if (error) throw error;
    all.push(...(data ?? []));
    if (!data || data.length < 1000) return all;
  }
}
