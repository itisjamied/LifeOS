import { supabase } from "@/integrations/supabase/client";
import {
  validateCalendarImageFile,
  CALENDAR_IMAGE_LIMIT,
  type CalendarImage,
  type UploadedCalendarImage,
  type CalendarImport,
} from "./calendar-model";

export const CALENDAR_IMAGES_BUCKET = "calendar-images";
const urlCache = new Map<string, { until: number; promise: Promise<string> }>();
export function calendarImageUrl(path: string, force = false) {
  if (force) urlCache.delete(path);
  const cached = urlCache.get(path);
  if (cached && cached.until > Date.now()) return cached.promise;
  const promise = (async () => {
    const { data, error } = await supabase.storage
      .from(CALENDAR_IMAGES_BUCKET)
      .createSignedUrl(path, 3600);
    if (error) throw error;
    return data.signedUrl;
  })();
  urlCache.set(path, { until: Date.now() + 45 * 60 * 1000, promise });
  void promise.catch(() => urlCache.delete(path));
  return promise;
}
export async function uploadCalendarImage(
  userId: string,
  eventId: string,
  file: File,
  importImageId?: string,
): Promise<UploadedCalendarImage> {
  const message = validateCalendarImageFile(file);
  if (message) throw new Error(message);
  const id = importImageId ?? crypto.randomUUID();
  const extensions: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
  };
  const ext = extensions[file.type];
  const storage_path = `${userId}/${eventId}/${id}.${ext}`;
  const { error } = await supabase.storage
    .from(CALENDAR_IMAGES_BUCKET)
    .upload(storage_path, file, { contentType: file.type, upsert: false });
  if (error && !(importImageId && /already exists|duplicate/i.test(error.message))) {
    const detail = error.message.toLowerCase();
    if (detail.includes("bucket") || detail.includes("policy"))
      throw new Error(
        "Image storage needs its calendar images database update. Your entry and chosen image are still here.",
      );
    throw error;
  }
  return { id, storage_path, file_name: file.name, mime_type: file.type, file_size: file.size };
}
// The storage policy also protects images still used by other events or occurrences.
export async function removeUnusedCalendarImages(images: CalendarImage[]) {
  const uploads = images.filter((image): image is UploadedCalendarImage => "storage_path" in image);
  if (!uploads.length) return;
  const { error } = await supabase.storage
    .from(CALENDAR_IMAGES_BUCKET)
    .remove(uploads.map((image) => image.storage_path));
  if (error) throw error;
  for (const image of uploads) urlCache.delete(image.storage_path);
}

export async function importCalendarImages(
  payload: CalendarImport,
  userId: string,
  onProgress?: (done: number, total: number) => void,
) {
  let imported = 0;
  const assets = payload.image_assets ?? [];
  for (const [index, asset] of assets.entries()) {
    onProgress?.(index, assets.length);
    const { data: event, error } = await supabase
      .from("calendar_events")
      .select("id, images")
      .eq("user_id", userId)
      .eq("source", payload.source)
      .eq("import_key", asset.event_key)
      .single();
    if (error) throw error;
    if ((event.images ?? []).some((image) => image.id === asset.id)) continue;
    if ((event.images?.length ?? 0) >= CALENDAR_IMAGE_LIMIT)
      throw new Error(
        "An imported entry already has 12 images. Remove an image from that entry before retrying the import.",
      );
    const binary = atob(asset.data_base64);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const file = new File([bytes], asset.file_name, { type: asset.mime_type });
    const image = await uploadCalendarImage(userId, event.id, file, asset.id);
    try {
      const { error: saveError } = await supabase
        .from("calendar_events")
        .update({ images: [...(event.images ?? []), image] })
        .eq("id", event.id)
        .eq("user_id", userId);
      if (saveError) throw saveError;
      imported++;
    } catch (saveError) {
      await removeUnusedCalendarImages([image]).catch(() => {});
      throw saveError;
    }
  }
  onProgress?.(assets.length, assets.length);
  return imported;
}
