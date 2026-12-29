import { useEffect, useMemo, useState } from "react";
import {
  fetchAllRoutine,
  fetchProfile,
  fetchRoutineCompletions,
  type CompletionRow,
  type FullTask,
} from "./routine-data";
import { supabase } from "@/integrations/supabase/client";
import { habitCalendarOccurrences } from "./habit-calendar";
import { colorValue } from "./symbols";
import { reportError } from "./lifeos-data";

export function useHabitCalendar(userId: string, from: string, to: string, refresh: number) {
  const [routine, setRoutine] = useState<FullTask[]>([]);
  const [completions, setCompletions] = useState<CompletionRow[]>([]);
  const [start, setStart] = useState("2027-01-04");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setError("");
    void (async () => {
      try {
        const [r, p] = await Promise.all([fetchAllRoutine(userId), fetchProfile(userId)]);
        const start = p?.routine_start_date ?? "2027-01-04";
        const rows = await fetchRoutineCompletions(userId, r, from, to, start);
        if (active) {
          setRoutine(r);
          setStart(start);
          setCompletions(rows);
        }
      } catch (e) {
        if (active) setError(reportError(e));
      }
    })();
    return () => {
      active = false;
    };
  }, [userId, from, to, refresh]);
  const occurrences = useMemo(
    () => habitCalendarOccurrences(routine, completions, start, from, to),
    [routine, completions, start, from, to],
  );
  const calendars = useMemo(
    () =>
      [...new Set(routine.map((ft) => ft.task.category))].map((category) => ({
        id: `habit:${category}`,
        user_id: userId,
        name: category || "🌷 habits",
        color: colorValue(routine.find((ft) => ft.task.category === category)!.task.color),
        sort_order: 1000,
      })),
    [routine, userId],
  );
  return { routine, completions, start, error, occurrences, calendars };
}
