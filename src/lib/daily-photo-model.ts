import {
  addDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  endOfYear,
  format,
  startOfWeek,
  startOfYear,
} from "date-fns";

export type DailyPhoto = {
  id: string;
  user_id: string;
  photo_date: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  caption: string;
};
export const DAILY_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
export const DAILY_PHOTO_MAX_BYTES = 10 * 1024 * 1024;
export function validateDailyPhoto(file: { type: string; size: number; name: string }) {
  if (!DAILY_PHOTO_TYPES.includes(file.type)) return "Choose a JPG, PNG, WebP or GIF photo.";
  if (file.size <= 0 || file.size > DAILY_PHOTO_MAX_BYTES)
    return "Choose a photo smaller than 10 MB.";
  if (!file.name || file.name.length > 255) return "Choose a photo with a shorter filename.";
  return null;
}
export function photoYearWeeks(date: Date) {
  const start = startOfWeek(startOfYear(date), { weekStartsOn: 1 });
  const end = endOfWeek(endOfYear(date), { weekStartsOn: 1 });
  return eachDayOfInterval({ start, end })
    .filter((_, index) => index % 7 === 0)
    .map((week) => Array.from({ length: 7 }, (_, index) => addDays(week, index)));
}
export function photoMonthDays(year: number, month: number) {
  const start = new Date(year, month, 1);
  return eachDayOfInterval({ start, end: endOfMonth(start) });
}
export const photoDateKey = (date: Date) => format(date, "yyyy-MM-dd");
