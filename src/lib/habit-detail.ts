import { fetchRoutineCompletions } from "./routine-data";
import { addDays, format, isBefore, isToday, startOfDay, subDays } from "date-fns";
import type { FullTask } from "./routine-data";
import { habitOnDate } from "./habit-model";
import { supabase } from "@/integrations/supabase/client";

export interface DayEntry {
  date: Date;
  iso: string;
  scheduled: boolean;
  done: boolean;
  skipped: boolean;
}

export async function fetchHabitHistory(
  userId: string,
  ft: FullTask,
  scheduleStart: Date,
  windowDays = 90,
  startDate?: Date,
): Promise<DayEntry[]> {
  const firstDate = startDate ?? subDays(new Date(), windowDays - 1);
  const lastDate = startDate ? addDays(firstDate, windowDays - 1) : new Date();
  const since = format(firstDate, "yyyy-MM-dd");
  const until = format(lastDate, "yyyy-MM-dd");
  const rows = await fetchRoutineCompletions(
    userId,
    [ft],
    since,
    until,
    format(scheduleStart, "yyyy-MM-dd"),
  );

  const doneSet = new Set(rows.filter((c) => c.done).map((c) => c.date));
  const skippedSet = new Set(rows.filter((c) => c.skipped).map((c) => c.date));

  const today = new Date();
  const scheduleStartDay = startOfDay(scheduleStart);
  const entries: DayEntry[] = [];
  for (let i = 0; i < windowDays; i++) {
    const d = startDate ? addDays(firstDate, i) : subDays(today, windowDays - 1 - i);
    const occurrence = habitOnDate(
      ft,
      format(d, "yyyy-MM-dd"),
      format(scheduleStart, "yyyy-MM-dd"),
    );
    const iso = format(d, "yyyy-MM-dd");
    const isBeforeScheduleStart = isBefore(startOfDay(d), scheduleStartDay);
    entries.push({
      date: d,
      iso,
      scheduled: !isBeforeScheduleStart && !!occurrence,
      done: doneSet.has(occurrence?.originalDate ?? iso),
      skipped: !!occurrence?.skipped || skippedSet.has(occurrence?.originalDate ?? iso),
    });
  }
  return entries;
}

export interface StreakRun {
  start: Date;
  end: Date;
  length: number;
}

export function computeStreakRuns(entries: DayEntry[]): StreakRun[] {
  const runs: StreakRun[] = [];
  let curStart: Date | null = null;
  let curEnd: Date | null = null;
  let len = 0;
  for (const e of entries) {
    if (!e.scheduled) continue;
    if (e.skipped) continue;
    if (isToday(e.date) && !e.done) continue;
    if (e.done) {
      if (!curStart) curStart = e.date;
      curEnd = e.date;
      len++;
    } else {
      if (curStart && curEnd) runs.push({ start: curStart, end: curEnd, length: len });
      curStart = null;
      curEnd = null;
      len = 0;
    }
  }
  if (curStart && curEnd) runs.push({ start: curStart, end: curEnd, length: len });
  return runs.sort((a, b) => b.length - a.length);
}

function isMissingSkippedColumnError(error: {
  message?: string;
  details?: string;
  hint?: string;
  code?: string;
}) {
  const text = [error.message, error.details, error.hint, error.code]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return text.includes("skipped") && (text.includes("column") || text.includes("schema cache"));
}
