import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import {
  addDays,
  addMonths,
  format,
  isSameMonth,
  isToday,
  parseISO,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";

export function CalendarDatePicker({
  label,
  value,
  min,
  onChange,
  optional = false,
  align = "left",
}: {
  label: string;
  value: string;
  min?: string;
  onChange: (value: string) => void;
  optional?: boolean;
  align?: "left" | "right";
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => startOfMonth(value ? parseISO(value) : new Date()));
  const first = startOfWeek(month, { weekStartsOn: 1 });
  const dates = Array.from({ length: 42 }, (_, index) => addDays(first, index));
  const today = format(new Date(), "yyyy-MM-dd");
  const candidate = value || today;
  const initial = min && candidate < min ? min : candidate;
  const [focusedDate, setFocusedDate] = useState(initial);
  const activeDate = dates.some((day) => format(day, "yyyy-MM-dd") === focusedDate)
    ? focusedDate
    : format(min && min > format(month, "yyyy-MM-dd") ? parseISO(min) : month, "yyyy-MM-dd");

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  useEffect(() => {
    if (!open || !pendingFocus.current) return;
    root.current
      ?.querySelector<HTMLButtonElement>(`[data-date="${pendingFocus.current}"]`)
      ?.focus();
    pendingFocus.current = null;
  }, [open, month]);
  useEffect(() => {
    if (open)
      root.current?.querySelector(".calendar-date-popover")?.scrollIntoView({ block: "nearest" });
  }, [open]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  const choose = (date: string) => {
    onChange(date);
    close();
  };
  const keyboardDate = (event: KeyboardEvent<HTMLButtonElement>, day: Date) => {
    const offsets: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    let next: Date;
    if (event.key in offsets) next = addDays(day, offsets[event.key]);
    else if (event.key === "Home") next = startOfWeek(day, { weekStartsOn: 1 });
    else if (event.key === "End") next = addDays(startOfWeek(day, { weekStartsOn: 1 }), 6);
    else if (event.key === "PageUp" || event.key === "PageDown")
      next = addMonths(day, event.key === "PageUp" ? -1 : 1);
    else return;
    event.preventDefault();
    const date = format(next, "yyyy-MM-dd");
    if (min && date < min) return;
    if (isSameMonth(next, month))
      root.current?.querySelector<HTMLButtonElement>(`[data-date="${date}"]`)?.focus();
    else {
      pendingFocus.current = date;
      setMonth(startOfMonth(next));
    }
  };

  return (
    <div
      ref={root}
      className="calendar-field calendar-date-picker"
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node))
          setOpen(false);
      }}
    >
      <span id={`${id}-label`}>{label}</span>
      <button
        ref={trigger}
        type="button"
        className="calendar-date-picker-trigger"
        aria-labelledby={`${id}-label ${id}-value`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={`${id}-picker`}
        onClick={() => {
          if (open) close();
          else {
            setMonth(startOfMonth(parseISO(initial)));
            setFocusedDate(initial);
            pendingFocus.current = initial;
            setOpen(true);
          }
        }}
      >
        <span id={`${id}-value`}>
          {value ? format(parseISO(value), "MMM d, yyyy") : "Choose date"}
        </span>
        <CalendarDays className="h-4 w-4 shrink-0" />
      </button>
      {open && (
        <div
          id={`${id}-picker`}
          role="dialog"
          aria-label={`Choose ${label.toLowerCase()}`}
          className="calendar-date-popover"
          data-align={align}
        >
          <div className="calendar-date-picker-navigation">
            <button
              type="button"
              className="icon-button"
              aria-label="Previous month"
              disabled={!!min && format(addDays(month, -1), "yyyy-MM-dd") < min}
              onClick={() => setMonth(addMonths(month, -1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <select
              aria-label="Month"
              value={month.getMonth()}
              onChange={(event) =>
                setMonth(new Date(month.getFullYear(), Number(event.target.value), 1))
              }
            >
              {Array.from({ length: 12 }, (_, index) => (
                <option
                  key={index}
                  value={index}
                  disabled={
                    !!min && format(new Date(month.getFullYear(), index + 1, 0), "yyyy-MM-dd") < min
                  }
                >
                  {format(new Date(2027, index, 1), "MMMM")}
                </option>
              ))}
            </select>
            <select
              aria-label="Year"
              value={month.getFullYear()}
              onChange={(event) => {
                const next = new Date(Number(event.target.value), month.getMonth(), 1);
                setMonth(
                  min && format(next, "yyyy-MM-dd") < min ? startOfMonth(parseISO(min)) : next,
                );
              }}
            >
              {Array.from(
                {
                  length:
                    Math.max(2100, month.getFullYear() + 10) -
                    Math.min(1900, month.getFullYear()) +
                    1,
                },
                (_, index) => Math.min(1900, month.getFullYear()) + index,
              ).map((year) => (
                <option
                  key={year}
                  value={year}
                  disabled={!!min && year < parseISO(min).getFullYear()}
                >
                  {year}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="icon-button"
              aria-label="Next month"
              onClick={() => setMonth(addMonths(month, 1))}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="calendar-date-picker-grid">
            {["M", "T", "W", "T", "F", "S", "S"].map((label, index) => (
              <span key={index} className="calendar-date-picker-weekday" aria-hidden="true">
                {label}
              </span>
            ))}
            {dates.map((day) => {
              const date = format(day, "yyyy-MM-dd");
              return (
                <button
                  key={date}
                  type="button"
                  data-date={date}
                  data-outside={!isSameMonth(day, month)}
                  aria-pressed={date === value}
                  aria-current={isToday(day) ? "date" : undefined}
                  aria-label={format(day, "EEEE, MMMM d, yyyy")}
                  disabled={!!min && date < min}
                  tabIndex={date === activeDate ? 0 : -1}
                  onFocus={() => setFocusedDate(date)}
                  onKeyDown={(event) => keyboardDate(event, day)}
                  onClick={() => choose(date)}
                >
                  {format(day, "d")}
                </button>
              );
            })}
          </div>
          <div className="calendar-date-picker-footer">
            <button type="button" disabled={!!min && today < min} onClick={() => choose(today)}>
              Today
            </button>
            {optional && (
              <button type="button" onClick={() => choose("")}>
                Clear
              </button>
            )}
            <button type="button" aria-label="Close date picker" onClick={close}>
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
