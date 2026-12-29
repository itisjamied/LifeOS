import { formatCalendarTime } from "@/lib/calendar-time";
import { useMemo, type CSSProperties, type ReactNode } from "react";
import {
  addDays,
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfMonth,
  endOfYear,
  format,
  isToday,
  parseISO,
  startOfYear,
} from "date-fns";
import { ArrowUpRight, MapPin, Plus, Repeat2 } from "lucide-react";
import { CalendarPoster, CalendarMediaCredit } from "./calendar-poster";
import {
  iso,
  calendarEventColors,
  calendarEventDisplay,
  calendarDayHighlights,
  isBirthdayMarker,
  birthdayName,
  layoutSegments,
  monday,
  type CalendarCategory,
  type Occurrence,
} from "@/lib/calendar-model";

type ViewProps = {
  date: Date;
  occurrences: Occurrence[];
  calendars: CalendarCategory[];
  selected: string;
  onDate: (date: string) => void;
  onEvent: (event: Occurrence) => void;
};
function eventStyle(event: Occurrence, calendars: CalendarCategory[]): CSSProperties {
  const { entry: color, calendar } = calendarEventColors(event, calendars);
  const channels = [1, 3, 5]
    .map((index) => parseInt(color.slice(index, index + 2), 16) / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  return {
    "--entry-color": color,
    "--entry-calendar-color": calendar,
    "--entry-ink": color.startsWith("var(")
      ? "var(--foreground)"
      : luminance > 0.179
        ? "#111827"
        : "#ffffff",
  } as CSSProperties;
}
function highlightGradient(colors: string[], tint: number) {
  if (!colors.length) return undefined;
  return `linear-gradient(to right, ${colors
    .map(
      (color, index) =>
        `color-mix(in srgb, ${color} ${tint}%, transparent) ${(index * 100) / colors.length}% ${((index + 1) * 100) / colors.length}%`,
    )
    .join(", ")})`;
}
export function DateStrip({
  dates,
  occurrences,
  calendars,
  selected,
  onDate,
  onEvent,
  year,
  compact = false,
  columns,
}: Omit<ViewProps, "date"> & {
  dates: string[];
  year?: number;
  compact?: boolean;
  columns?: number;
}) {
  const segments = layoutSegments(
    occurrences.filter((event) => calendarEventDisplay(event, calendars) === "event"),
    dates,
  );
  const highlights = dates.map((date) => calendarDayHighlights(date, occurrences, calendars));
  const laneCount = Math.max(2, ...segments.map((segment) => segment.lane + 1));
  const laneHeights = Array.from({ length: laneCount }, (_, lane) =>
    segments.some((segment) => segment.lane === lane && segment.event.images?.length)
      ? "var(--calendar-poster-row-height)"
      : "var(--calendar-entry-row-height)",
  ).join(" ");
  return (
    <div
      className={`calendar-strip ${compact ? "calendar-strip-compact" : ""}`}
      style={{ "--days": columns ?? dates.length } as CSSProperties}
    >
      <div className="calendar-day-backgrounds" aria-hidden="true">
        {dates.map((date, index) => (
          <div
            key={date}
            data-weekend={[0, 6].includes(parseISO(date).getDay())}
            style={{ backgroundImage: highlightGradient(highlights[index].backgroundColors, 10) }}
          />
        ))}
      </div>
      <div className="calendar-date-headers">
        {dates.map((date, index) => {
          const day = parseISO(date);
          const disabled = year !== undefined && day.getFullYear() !== year;
          const { headerColors, markers } = highlights[index];
          const birthdays = markers.filter((event) => isBirthdayMarker(event, calendars));
          const birthdayColors = [
            ...new Set(birthdays.map((event) => calendarEventColors(event, calendars).entry)),
          ];
          const otherColors = headerColors.filter((color) => !birthdayColors.includes(color));
          const orderedColors = birthdays.length
            ? [...(otherColors.length ? otherColors : [birthdayColors[0]]), ...birthdayColors]
            : headerColors;
          const firstBirthdayColumn = otherColors.length || 1;

          const label = `Open ${format(day, "EEEE, MMMM d, yyyy")}${markers.length ? ` · ${markers.map((event) => (isBirthdayMarker(event, calendars) ? `Birthday: ${birthdayName(event.title)}` : event.title)).join(" · ")}` : ""}`;
          return (
            <button
              type="button"
              key={date}
              disabled={disabled}
              data-weekend={day.getDay() === 0 || day.getDay() === 6}
              data-selected={selected === date}
              data-today={isToday(day)}
              className="calendar-date"
              data-birthday={birthdays.length > 0}
              data-highlighted={headerColors.length > 0}
              style={
                {
                  "--header-segments": orderedColors.length,
                  "--day-highlight": highlightGradient(orderedColors, 22),
                  "--day-stripe": highlightGradient(orderedColors, 100),
                } as CSSProperties
              }
              onClick={() => onDate(date)}
              title={label}
              aria-label={label}
            >
              <span className="calendar-date-number">
                {format(day, compact || birthdays.length ? "d" : "MMM d")}
              </span>
              {compact && <span className="calendar-tiny-weekday">{format(day, "EEEEE")}</span>}
              {birthdays.length > 0 && (
                <span className="calendar-header-segments">
                  {birthdayColors.map((color, index) => (
                    <span
                      key={color}
                      className="calendar-header-birthdays"
                      style={{ gridColumn: firstBirthdayColumn + index + 1 }}
                    >
                      {birthdays
                        .filter((event) => calendarEventColors(event, calendars).entry === color)
                        .map((event) => (
                          <span key={event.key}>🎂 {birthdayName(event.title)}</span>
                        ))}
                    </span>
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div
        className="calendar-event-lanes"
        style={{
          gridTemplateRows: laneHeights,
        }}
      >
        {segments.map(({ event, start, end, lane }) => (
          <div
            key={event.key}
            className={`calendar-entry ${event.images?.length ? "calendar-entry-with-poster" : ""}`}
            style={{
              ...eventStyle(event, calendars),
              gridColumn: `${start + 1} / ${end + 2}`,
              gridRow: lane + 1,
            }}
          >
            <button
              type="button"
              className="calendar-entry-open"
              onClick={() => onEvent(event)}
              title={`${event.title}${event.start_time ? ` · ${formatCalendarTime(event.start_time)}` : ""}`}
            >
              {event.images?.[0] && (
                <span className="calendar-entry-poster-frame">
                  <CalendarPoster image={event.images[0]} showCredit={false} />
                </span>
              )}
              <span className="calendar-entry-title">
                {event.occurrence_date < dates[0] && "‹ "}
                {event.start_time && `${formatCalendarTime(event.start_time)} `}
                {event.title}
                {event.occurrence_end > dates.at(-1)! && " ›"}
                {(event.images?.length ?? 0) > 1 && (
                  <span className="calendar-image-count"> +{event.images!.length - 1}</span>
                )}
              </span>
            </button>
            {event.images?.[0] && <CalendarMediaCredit image={event.images[0]} />}
          </div>
        ))}
      </div>
    </div>
  );
}

export function YearView(
  props: ViewProps & { monthNotes: (date: Date) => ReactNode; showMonthNotes?: boolean },
) {
  const showMonthNotes = props.showMonthNotes ?? true;
  const year = props.date.getFullYear();
  const first = monday(startOfYear(props.date));
  const weeks = useMemo(
    () =>
      eachDayOfInterval({
        start: monday(new Date(year, 0, 1)),
        end: endOfYear(new Date(year, 0, 1)),
      }).filter((_, index) => index % 7 === 0),
    [year],
  );
  const noteRows = Array.from({ length: 12 }, (_, month) =>
    Math.floor(differenceInCalendarDays(new Date(year, month, 1), first) / 7),
  );
  const byWeek = useMemo(
    () =>
      weeks.map((start) => {
        const from = iso(start);
        const to = iso(addDays(start, 6));
        return props.occurrences.filter(
          (event) => event.occurrence_date <= to && event.occurrence_end >= from,
        );
      }),
    [props.occurrences, weeks],
  );
  return (
    <div
      className="calendar-scroll calendar-year-scroll"
      tabIndex={0}
      role="region"
      aria-label="Continuous year calendar"
    >
      <table
        className={`calendar-year-table ${showMonthNotes ? "" : "calendar-year-without-notes"}`}
      >
        <caption className="sr-only">
          {year} continuous Monday to Sunday calendar{showMonthNotes ? " with monthly notes" : ""}
        </caption>
        <colgroup>
          <col span={7} />
          {showMonthNotes && <col className="calendar-month-notes-column" />}
        </colgroup>
        <thead>
          <tr>
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <th key={d} scope="col">
                {d}
              </th>
            ))}
            {showMonthNotes && <th scope="col">Monthly planning</th>}
          </tr>
        </thead>
        <tbody>
          {weeks.map((start, index) => {
            const month = noteRows.indexOf(index);
            return (
              <tr
                key={iso(start)}
                id={month >= 0 ? `calendar-month-${month}` : `calendar-week-${index}`}
                data-calendar-context-date={iso(
                  new Date(
                    Math.max(
                      new Date(year, 0, 1).getTime(),
                      Math.min(addDays(start, 3).getTime(), new Date(year, 11, 31).getTime()),
                    ),
                  ),
                )}
              >
                <td colSpan={7} className="calendar-week-cell">
                  <DateStrip
                    {...props}
                    occurrences={byWeek[index]}
                    dates={Array.from({ length: 7 }, (_, i) => iso(addDays(start, i)))}
                    year={year}
                  />
                </td>
                {showMonthNotes && month >= 0 && (
                  <td
                    rowSpan={(noteRows[month + 1] ?? weeks.length) - index}
                    className="calendar-month-notes"
                  >
                    <div>{props.monthNotes(new Date(year, month, 1))}</div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function HorizontalView(props: ViewProps) {
  const year = props.date.getFullYear();
  return (
    <div
      className="calendar-scroll calendar-horizontal-scroll"
      tabIndex={0}
      role="region"
      aria-label="Horizontal year calendar, January through December"
    >
      <div className="calendar-horizontal">
        {Array.from({ length: 12 }, (_, month) => {
          const date = new Date(year, month, 1);
          const dates = eachDayOfInterval({ start: date, end: endOfMonth(date) }).map(iso);
          const events = props.occurrences.filter(
            (e) => e.occurrence_date <= dates.at(-1)! && e.occurrence_end >= dates[0],
          );
          return (
            <section
              key={month}
              className="calendar-horizontal-month"
              data-calendar-context-date={iso(date)}
            >
              <h2 aria-label={format(date, "MMMM")} title={format(date, "MMMM")}>
                {format(date, "MMMM").slice(0, 1)}
              </h2>
              <DateStrip
                {...props}
                dates={dates}
                occurrences={events}
                year={year}
                compact
                columns={31}
              />
            </section>
          );
        })}
      </div>
    </div>
  );
}

export function WeekView(props: ViewProps & { onAdd: (date: string) => void }) {
  const start = monday(props.date);
  const dates = Array.from({ length: 7 }, (_, i) => iso(addDays(start, i)));
  return (
    <div className="calendar-scroll" tabIndex={0} role="region" aria-label="Weekly calendar">
      <div className="calendar-week-view">
        <div className="grid grid-cols-7">
          {dates.map((date) => (
            <div
              key={date}
              className="calendar-weekday-label p-3 text-center text-xs font-semibold text-muted-foreground"
            >
              <span className="calendar-weekday-full">{format(parseISO(date), "EEEE")}</span>
              <span className="calendar-weekday-short">{format(parseISO(date), "EEE")}</span>
            </div>
          ))}
        </div>
        <DateStrip {...props} dates={dates} />
        <div className="grid grid-cols-7 divide-x divide-border">
          {dates.map((date) => (
            <section
              key={date}
              className="min-h-52 p-2"
              style={{
                backgroundImage: highlightGradient(
                  calendarDayHighlights(date, props.occurrences, props.calendars).backgroundColors,
                  10,
                ),
              }}
            >
              <button
                type="button"
                className="calendar-add-day"
                onClick={() => props.onAdd(date)}
                aria-label={`Add entry on ${date}`}
              >
                <Plus className="h-3 w-3" />
                <span className="calendar-add-day-label">Add</span>
              </button>
              <button
                type="button"
                className="calendar-day-notes-link mt-3 flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => props.onDate(date)}
              >
                Day & notes <ArrowUpRight className="h-3 w-3" />
              </button>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
export function DayView(props: ViewProps & { onAdd: (date: string) => void }) {
  const date = iso(props.date);
  const events = props.occurrences
    .filter((e) => e.occurrence_date <= date && e.occurrence_end >= date)
    .sort(
      (a, b) =>
        Number(!!a.habit && !a.start_time) - Number(!!b.habit && !b.start_time) ||
        (a.start_time ?? "").localeCompare(b.start_time ?? "") ||
        a.title.localeCompare(b.title),
    );
  return (
    <section
      className="calendar-day-view surface p-5 sm:p-6"
      style={{
        backgroundImage: highlightGradient(
          calendarDayHighlights(date, events, props.calendars).backgroundColors,
          10,
        ),
      }}
    >
      <div className="mb-5 flex items-center justify-between">
        <div>
          <p className="text-xs uppercase tracking-widest text-muted-foreground">
            {format(props.date, "EEEE")}
          </p>
          <h2 className="mt-1 text-2xl font-bold">{format(props.date, "MMMM d")}</h2>
        </div>
        <button type="button" className="calendar-button" onClick={() => props.onAdd(date)}>
          <Plus className="h-4 w-4" /> Add entry
        </button>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        🌷 routine time budget:{" "}
        {events.reduce((sum, e) => sum + (e.habit?.skipped ? 0 : (e.habit?.duration ?? 0)), 0)} min
        · timed and flexible
      </p>
      {!events.length && (
        <div className="rounded-xl border border-dashed border-border py-12 text-center">
          <p className="font-medium">Room for something good.</p>
          <p className="mt-1 text-sm text-muted-foreground">Nothing planned for this day.</p>
        </div>
      )}
      <div className="space-y-3">
        {events.map((event, index) => (
          <div key={event.key}>
            {(index === 0 ||
              (!!event.habit && !event.start_time) !==
                (!!events[index - 1].habit && !events[index - 1].start_time)) && (
              <h3 className="mb-2 mt-4 text-xs text-muted-foreground">
                {event.habit && !event.start_time
                  ? "🌷 flexible routines"
                  : "🗓️ scheduled & all-day"}
              </h3>
            )}
            <div className="calendar-agenda-entry" style={eventStyle(event, props.calendars)}>
              <button
                type="button"
                className="calendar-agenda-open"
                onClick={() => props.onEvent(event)}
              >
                <span className="w-16 shrink-0 text-xs font-semibold">
                  {formatCalendarTime(event.start_time) || (event.habit ? "flexible" : "All day")}
                  {event.end_time && (
                    <span className="mt-1 block text-muted-foreground">
                      {formatCalendarTime(event.end_time)}
                    </span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">
                    {isBirthdayMarker(event, props.calendars)
                      ? `🎂 ${birthdayName(event.title)}`
                      : event.title}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    {props.calendars.find((c) => c.id === event.calendar_id)?.name}
                    {event.recurrence && <Repeat2 className="h-3 w-3" />}
                    {event.occurrence_date !== event.occurrence_end && (
                      <span>
                        {event.occurrence_date} – {event.occurrence_end}
                      </span>
                    )}
                  </span>
                  {event.location && (
                    <span className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                      <MapPin className="h-3 w-3" />
                      {event.location}
                    </span>
                  )}
                  {event.notes && (
                    <span className="mt-2 block whitespace-pre-wrap text-sm text-muted-foreground line-clamp-3">
                      {event.notes}
                    </span>
                  )}
                  {!!event.images?.length && (
                    <span className="calendar-agenda-posters">
                      {event.images.map((image) => (
                        <span key={image.id} className="calendar-agenda-poster">
                          <CalendarPoster image={image} showCredit={false} />
                        </span>
                      ))}
                    </span>
                  )}
                </span>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
              {event.images?.some((image) => "source" in image) && (
                <div className="flex flex-wrap gap-3">
                  {event.images.map((image) => (
                    <CalendarMediaCredit key={image.id} image={image} />
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
