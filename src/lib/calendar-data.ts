import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import {
  DEFAULT_CALENDARS,
  normalizeCalendarEntry,
  type CalendarCategory,
  type CalendarData,
  type CalendarEvent,
  type CalendarImport,
  type CalendarNote,
} from "./calendar-model";

export async function fetchCalendar(userId: string): Promise<CalendarData> {
  // Page through each table: Supabase's default 1,000-row limit must not truncate a year.
  async function readAll<T>(
    read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  ): Promise<T[]> {
    const rows: T[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await read(offset, offset + 999);
      if (error) throw error;
      rows.push(...(data ?? []));
      if ((data?.length ?? 0) < 1000) return rows;
    }
  }
  const [calendars, events, notes] = await Promise.all([
    readAll<CalendarCategory>((from, to) =>
      supabase
        .from("calendars")
        .select("*")
        .eq("user_id", userId)
        .order("sort_order")
        .order("id")
        .range(from, to),
    ),
    readAll<CalendarEvent>((from, to) =>
      supabase
        .from("calendar_events")
        .select("*")
        .eq("user_id", userId)
        .order("id")
        .range(from, to),
    ),
    readAll<CalendarNote>((from, to) =>
      supabase.from("calendar_notes").select("*").eq("user_id", userId).order("id").range(from, to),
    ),
  ]);
  return {
    calendars,
    events: events.map((event) => normalizeCalendarEntry(event, calendars)),
    notes,
  };
}
export async function ensureCalendars(userId: string) {
  const { error } = await supabase.from("calendars").upsert(
    DEFAULT_CALENDARS.map((cal, sort_order) => ({ ...cal, user_id: userId, sort_order })),
    { onConflict: "user_id,name", ignoreDuplicates: true },
  );
  if (error) throw error;
}
export async function saveCategory(category: CalendarCategory) {
  const { data, error } = await supabase.from("calendars").upsert(category).select("*").single();
  if (error) throw error;
  return data;
}
export async function saveEvent(event: CalendarEvent) {
  const { data, error } = await supabase.from("calendar_events").upsert(event).select("*").single();
  if (error) throw error;
  return data;
}
export async function saveScheduleAppearance(event: CalendarEvent, relatedIds: string[]) {
  const { data, error } = await supabase.rpc("save_calendar_schedule_appearance", {
    replacement: event as unknown as Json,
    related_event_ids: relatedIds,
  });
  if (error) throw error;
  return data;
}
export async function removeEvent(id: string) {
  const { error } = await supabase.from("calendar_events").delete().eq("id", id);
  if (error) throw error;
}
export async function saveOccurrence(
  seriesId: string,
  occurrenceDate: string,
  event: CalendarEvent,
) {
  const { error } = await supabase.rpc("save_calendar_occurrence", {
    series_id: seriesId,
    occurrence_date: occurrenceDate,
    replacement: event as unknown as Json,
  });
  if (error) throw error;
}
export async function saveNote(note: Omit<CalendarNote, "id">) {
  const { data, error } = await supabase
    .from("calendar_notes")
    .upsert(note, { onConflict: "user_id,scope,period_start" })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}
export async function importCalendar(payload: CalendarImport) {
  const { data, error } = await supabase.rpc("import_calendar", {
    payload: { ...payload, image_assets: undefined } as unknown as Json,
  });
  if (error) throw error;
  return data as { events: number; notes: number };
}
export function calendarError(error: unknown) {
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "PGRST202" &&
    "message" in error &&
    String(error.message).includes("save_calendar_schedule_appearance")
  )
    return "Matching workday appearance needs the schedule appearance database update. Your edits are still here.";
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "PGRST204" &&
    "message" in error &&
    String(error.message).includes("display")
  )
    return "Calendar highlights need the calendar display database update. Your draft is still here.";
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "PGRST204" &&
    "message" in error &&
    String(error.message).includes("images")
  )
    return "Poster storage needs the calendar images database update. Your draft is still here.";
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    ["42P01", "PGRST205", "PGRST202"].includes(String(error.code))
  )
    return "Calendar storage needs its database update. Apply the calendar migration, then retry.";
  return error && typeof error === "object" && "message" in error
    ? String(error.message)
    : "The calendar couldn't save. Please try again.";
}
