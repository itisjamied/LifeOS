import { addDays, format, isToday, startOfWeek } from "date-fns";
import { Camera, Plus } from "lucide-react";
import type { CalendarView } from "@/lib/calendar-model";
import {
  photoDateKey,
  photoMonthDays,
  photoYearWeeks,
  type DailyPhoto,
} from "@/lib/daily-photo-model";
import { DailyPhotoImage } from "./daily-photo-image";

function PhotoTile({
  day,
  photo,
  onPhoto,
  short = false,
}: {
  day: Date;
  photo?: DailyPhoto;
  onPhoto: (date: string) => void;
  short?: boolean;
}) {
  const date = photoDateKey(day);
  return (
    <button
      type="button"
      className="daily-photo-tile"
      data-filled={!!photo}
      data-today={isToday(day)}
      aria-label={`${photo ? "View photo" : "Add photo"} for ${format(day, "EEEE, MMMM d, yyyy")}${photo?.caption ? `: ${photo.caption}` : ""}`}
      onClick={() => onPhoto(date)}
    >
      {photo ? (
        <DailyPhotoImage key={photo.storage_path} photo={photo} />
      ) : (
        <Plus className="daily-photo-plus" aria-hidden="true" />
      )}
      <span className="daily-photo-date">
        {format(day, short || day.getDate() !== 1 ? "d" : "MMM d")}
      </span>
      {photo && (
        <span className="daily-photo-edit" aria-hidden="true">
          <Camera className="h-3 w-3" />
        </span>
      )}
    </button>
  );
}
function Weekdays() {
  return (
    <div className="daily-photo-weekdays">
      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label) => (
        <span key={label}>{label}</span>
      ))}
    </div>
  );
}
export function PhotoCalendar({
  date,
  view,
  photos,
  onPhoto,
}: {
  date: Date;
  view: CalendarView;
  photos: DailyPhoto[];
  onPhoto: (date: string) => void;
}) {
  const byDate = new Map(photos.map((photo) => [photo.photo_date, photo]));
  const tile = (day: Date, short = false) => (
    <PhotoTile
      key={photoDateKey(day)}
      day={day}
      short={short}
      photo={byDate.get(photoDateKey(day))}
      onPhoto={onPhoto}
    />
  );
  const year = date.getFullYear();
  return (
    <section
      className="daily-photo-calendar"
      aria-label={`Photo a day ${view === "day" ? format(date, "MMMM d, yyyy") : year}`}
    >
      <div className="daily-photo-intro">
        <div>
          <h2>Photo a day</h2>
          <p>One photo. One little piece of your life. Tap a day to add a memory.</p>
        </div>
        <span className="daily-photo-count">
          {photos.length} photo{photos.length === 1 ? "" : "s"} in this view
        </span>
      </div>
      {view === "year" && (
        <div className="daily-photo-year">
          <Weekdays />
          {photoYearWeeks(date).map((days) => {
            const monthStart = days.find(
              (day) => day.getFullYear() === year && day.getDate() === 1,
            );
            const context =
              days.find((day) => day.getDay() === 4 && day.getFullYear() === year) ??
              days.find((day) => day.getFullYear() === year)!;
            return (
              <div
                key={photoDateKey(days[0])}
                className="daily-photo-week"
                id={monthStart ? `calendar-month-${monthStart.getMonth()}` : undefined}
                data-calendar-context-date={photoDateKey(context)}
              >
                {days.map((day) =>
                  day.getFullYear() === year ? (
                    tile(day)
                  ) : (
                    <span
                      key={photoDateKey(day)}
                      className="daily-photo-outside"
                      aria-hidden="true"
                    />
                  ),
                )}
              </div>
            );
          })}
        </div>
      )}
      {view === "horizontal" && (
        <div
          className="daily-photo-wide-scroll"
          tabIndex={0}
          role="region"
          aria-label="Horizontal photo year, scroll for more days"
        >
          <div className="daily-photo-wide">
            {Array.from({ length: 12 }, (_, month) => (
              <div
                key={month}
                className="daily-photo-month"
                data-calendar-context-date={photoDateKey(new Date(year, month, 1))}
              >
                <h3
                  aria-label={format(new Date(year, month, 1), "MMMM")}
                  title={format(new Date(year, month, 1), "MMMM")}
                >
                  {format(new Date(year, month, 1), "MMMM").slice(0, 1)}
                </h3>
                {photoMonthDays(year, month).map((day) => tile(day, true))}
                {Array.from({ length: 31 - photoMonthDays(year, month).length }, (_, index) => (
                  <span key={`empty-${index}`} className="daily-photo-outside" aria-hidden="true" />
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
      {view === "week" && (
        <div>
          <Weekdays />
          <div className="daily-photo-week">
            {Array.from({ length: 7 }, (_, index) =>
              tile(addDays(startOfWeek(date, { weekStartsOn: 1 }), index)),
            )}
          </div>
        </div>
      )}
      {view === "day" && <div className="daily-photo-single">{tile(date)}</div>}
    </section>
  );
}
