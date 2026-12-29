import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

export type LifeRecord<T = Record<string, unknown>> = {
  id: string;
  user_id: string;
  kind: string;
  key: string;
  date: string | null;
  payload: T;
  updated_at: string;
};
export async function records<T = Record<string, unknown>>(
  userId: string,
  kind: string | string[],
  from?: string,
  to?: string,
): Promise<LifeRecord<T>[]> {
  let query = supabase
    .from("lifeos_records")
    .select("*")
    .eq("user_id", userId)
    .order("date")
    .order("id");
  query = Array.isArray(kind) ? query.in("kind", kind) : query.eq("kind", kind);
  if (from) query = query.gte("date", from);
  if (to) query = query.lte("date", to);
  const all: LifeRecord<T>[] = [];
  for (let page = 0; ; page++) {
    const { data, error } = await query.range(page * 1000, page * 1000 + 999);
    if (error) throw error;
    all.push(...((data ?? []) as unknown as LifeRecord<T>[]));
    if (!data || data.length < 1000) return all;
  }
}
export async function putRecord<T extends object>(
  userId: string,
  kind: string,
  key: string,
  payload: T,
  date: string | null = null,
) {
  if (kind === "day") {
    const { data, error } = await supabase
      .rpc("patch_lifeos_day", { day: date ?? key, patch: payload as unknown as Json })
      .single();
    if (error) throw error;
    return data as unknown as LifeRecord<T>;
  }
  const { data, error } = await supabase
    .from("lifeos_records")
    .upsert(
      { user_id: userId, kind, key, date, payload: payload as unknown as Json },
      { onConflict: "user_id,kind,key" },
    )
    .select()
    .single();
  if (error) throw error;
  return data as unknown as LifeRecord<T>;
}
export async function removeRecord(id: string) {
  const { error } = await supabase.from("lifeos_records").delete().eq("id", id);
  if (error) throw error;
}
export function reportError(error: unknown) {
  return error instanceof Error
    ? error.message
    : typeof error === "object" && error && "message" in error
      ? String(error.message)
      : "couldn't save changes";
}
