import { useId, type CSSProperties } from "react";
import { Check } from "lucide-react";
import {
  calendarEventColors,
  calendarEventDisplay,
  type CalendarCategory,
  type CalendarEvent,
} from "@/lib/calendar-model";

const choices = [
  { value: "event", label: "Event", description: "A labeled bar inside the day." },
  {
    value: "header",
    label: "Header",
    description: "Color the date header. Keep the rest of the day clear.",
  },
  {
    value: "background",
    label: "Tint",
    description: "Lightly shade the day and color its date header.",
  },
] as const;

export function CalendarAppearancePicker({
  event,
  calendars,
  hasImages,
  onChange,
}: {
  event: CalendarEvent;
  calendars: CalendarCategory[];
  hasImages: boolean;
  onChange: (display: NonNullable<CalendarEvent["display"]>) => void;
}) {
  const id = useId();
  const suggested = !event.display || event.display === "auto";
  const selected = suggested && hasImages ? "event" : calendarEventDisplay(event, calendars);
  const colors = calendarEventColors(event, calendars);
  return (
    <fieldset
      className="calendar-appearance-picker"
      aria-describedby={`${id}-description`}
      style={
        {
          "--appearance-color": colors.entry,
          "--appearance-calendar-color": colors.calendar,
        } as CSSProperties
      }
    >
      <legend className="mb-2 text-xs font-semibold">Show entry</legend>
      <div className="calendar-appearance-choices">
        {choices.map((choice) => (
          <label
            key={choice.value}
            className="calendar-appearance-choice"
            data-selected={selected === choice.value}
          >
            <input
              type="radio"
              className="sr-only"
              name={id}
              value={choice.value}
              checked={selected === choice.value}
              onChange={() => onChange(choice.value)}
            />
            <span
              className="calendar-appearance-preview"
              data-placement={choice.value}
              aria-hidden="true"
            >
              {[12, 13, 14].map((day) => (
                <span key={day} className="calendar-appearance-day" data-active={day === 13}>
                  <span className="calendar-appearance-date">{day}</span>
                  {day === 13 && choice.value === "event" && (
                    <span className="calendar-appearance-bar">Entry</span>
                  )}
                </span>
              ))}
            </span>
            <span className="calendar-appearance-label">
              {choice.label}
              {selected === choice.value && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
            </span>
          </label>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <p id={`${id}-description`}>
          {choices.find((choice) => choice.value === selected)?.description}
        </p>
        {suggested ? (
          <span>Suggested</span>
        ) : (
          <button type="button" className="underline" onClick={() => onChange("auto")}>
            Use suggested
          </button>
        )}
      </div>
    </fieldset>
  );
}
