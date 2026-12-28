import { supabase } from "@/integrations/supabase/client";
import { validateDailyPhoto, type DailyPhoto } from "./daily-photo-model";

const BUCKET = "daily-photos";
const urls = new Map<string, { until: number; promise: Promise<string> }>();
export function dailyPhotoUrl(path: string, refresh = false) {
  if (refresh) urls.delete(path);
  const cached = urls.get(path);
  if (cached && cached.until > Date.now()) return cached.promise;
  const promise = (async () => {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
    if (error) throw error;
    return data.signedUrl;
  })();
  urls.set(path, { until: Date.now() + 45 * 60 * 1000, promise });
  void promise.catch(() => urls.delete(path));
  return promise;
}
export async function fetchDailyPhotos(
  userId: string,
  from: string,
  to: string,
): Promise<DailyPhoto[]> {
  const { data, error } = await supabase
    .from("daily_photos")
    .select("*")
    .eq("user_id", userId)
    .gte("photo_date", from)
    .lte("photo_date", to)
    .order("photo_date");
  if (error) throw error;
  return data;
}
async function cleanPhoto(path: string) {
  const { error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error) throw error;
  urls.delete(path);
}
export async function saveDailyPhoto({
  userId,
  date,
  file,
  caption,
  previous,
}: {
  userId: string;
  date: string;
  file: File | null;
  caption: string;
  previous?: DailyPhoto;
}): Promise<{ photo: DailyPhoto; cleanupPending: boolean }> {
  if (!file && !previous) throw new Error("Choose a photo for this day.");
  if (caption.length > 1000) throw new Error("Keep the caption under 1,000 characters.");
  const previousPath = previous?.storage_path;
  let path = previousPath;
  if (file) {
    const message = validateDailyPhoto(file);
    if (message) throw new Error(message);
    const extension = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/gif": "gif",
    }[file.type];
    path = `${userId}/${date}/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw error;
  }
  let photo: DailyPhoto;
  try {
    const metadata = {
      user_id: userId,
      photo_date: date,
      storage_path: path!,
      file_name: file?.name ?? previous!.file_name,
      mime_type: file?.type ?? previous!.mime_type,
      file_size: file?.size ?? previous!.file_size,
      caption: caption.trim(),
    };
    const query = previous
      ? supabase
          .from("daily_photos")
          .update(metadata)
          .eq("user_id", userId)
          .eq("photo_date", date)
          .eq("storage_path", previousPath!)
      : supabase.from("daily_photos").insert(metadata);
    const { data, error } = await query.select("*").single();
    if (error) throw error;
    photo = data;
  } catch (error) {
    if (file && path) await cleanPhoto(path).catch(() => {});
    throw error;
  }
  let cleanupPending = false;
  if (file && previousPath && previousPath !== path) {
    try {
      await cleanPhoto(previousPath);
    } catch {
      cleanupPending = true;
    }
  }
  return { photo, cleanupPending };
}
export async function removeDailyPhoto(photo: DailyPhoto) {
  const { data, error } = await supabase
    .from("daily_photos")
    .delete()
    .eq("user_id", photo.user_id)
    .eq("photo_date", photo.photo_date)
    .eq("storage_path", photo.storage_path)
    .select("id");
  if (error) throw error;
  if (!data.length)
    throw new Error(
      "This photo changed on another screen. Reload the calendar before trying again.",
    );
  try {
    await cleanPhoto(photo.storage_path);
    return { cleanupPending: false };
  } catch {
    return { cleanupPending: true };
  }
}
export function dailyPhotoError(error: unknown) {
  if (error && typeof error === "object" && "code" in error) {
    if (["42P01", "PGRST205"].includes(String(error.code)))
      return "Photo a day needs its database update. Apply the daily photos migration, then retry.";
    if (["23505", "PGRST116"].includes(String(error.code)))
      return "A photo was added or changed on another screen. Reload the calendar to see it.";
  }
  return error && typeof error === "object" && "message" in error
    ? String(error.message)
    : "Couldn’t save your photo. Please try again.";
}
