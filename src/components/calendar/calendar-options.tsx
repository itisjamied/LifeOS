import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { ChevronDown, FileUp, Flag, Settings2 } from "lucide-react";
import { format } from "date-fns";
import type { CalendarCategory } from "@/lib/calendar-model";

export function CalendarOptions({
  calendars,
  hidden,
  disabled,
  onToggle,
  onManage,
  onImport,
  reviewCount,
  reviewOnly,
  onReviewToggle,
  year,
  onJump,
}: {
  calendars: CalendarCategory[];
  hidden: Set<string>;
  disabled: boolean;
  onToggle: (id: string, visible: boolean) => void;
  onManage: () => void;
  onImport: () => void;
  reviewCount: number;
  reviewOnly: boolean;
  onReviewToggle: () => void;
  year: number;
  onJump?: (month: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const act = (action: () => void) => {
    setOpen(false);
    trigger.current?.focus();
    action();
  };
  return (
    <div
      ref={root}
      className="calendar-options"
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node))
          setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="calendar-button calendar-options-trigger"
        disabled={disabled}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
      >
        <Settings2 className="h-4 w-4" />
        <span>Calendars</span>
        <ChevronDown className="h-3 w-3" />
      </button>
      {open && (
        <div id={id} role="region" aria-label="Calendar options" className="calendar-options-panel">
          <fieldset>
            <legend className="mb-2 text-xs font-semibold text-muted-foreground">
              Show calendars
            </legend>
            {calendars.map((calendar) => (
              <label
                key={calendar.id}
                className="calendar-options-calendar"
                style={{ "--entry-color": calendar.color } as CSSProperties}
              >
                <input
                  type="checkbox"
                  checked={!hidden.has(calendar.id)}
                  onChange={(event) => onToggle(calendar.id, event.target.checked)}
                />
                <span>{calendar.name}</span>
              </label>
            ))}
          </fieldset>
          <div className="calendar-options-actions">
            <button type="button" onClick={() => act(onManage)}>
              <Settings2 className="h-4 w-4" /> Edit calendars
            </button>
            <button type="button" onClick={() => act(onImport)}>
              <FileUp className="h-4 w-4" /> Import calendar
            </button>
            {reviewCount > 0 && (
              <label className="calendar-options-review">
                <Flag className="h-4 w-4" />
                <span>{reviewCount} items to review</span>
                <input type="checkbox" checked={reviewOnly} onChange={onReviewToggle} />
              </label>
            )}
          </div>
          {onJump && (
            <label className="calendar-field border-t border-border pt-3">
              Jump to month
              <select
                aria-label="Jump to month"
                value=""
                onChange={(event) => {
                  const month = Number(event.target.value);
                  act(() => onJump(month));
                }}
              >
                <option value="" disabled>
                  Choose month
                </option>
                {Array.from({ length: 12 }, (_, month) => (
                  <option key={month} value={month}>
                    {format(new Date(year, month, 1), "MMMM")}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
    </div>
  );
}
