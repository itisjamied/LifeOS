import { useEffect, useId, useRef, useState } from "react";
import { COLORS } from "@/lib/calendar-model";
import { parseCalendarColor } from "@/lib/calendar-color";

export function CalendarColorPicker({
  label,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (color: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState({ color: value, text: value });
  const text = draft.color === value ? draft.text : value;
  useEffect(() => {
    input.current?.setCustomValidity(
      parseCalendarColor(text) ? "" : "Enter a hex, RGB or HSL color.",
    );
  }, [text]);
  const choose = (color: string) => {
    setDraft({ color, text: color });
    onChange(color);
  };
  return (
    <fieldset className="calendar-field" disabled={disabled}>
      <legend className="mb-2">{label}</legend>
      <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label={`${label} presets`}>
        {COLORS.map((color, index) => (
          <button
            key={color}
            type="button"
            className="calendar-color-swatch"
            style={{ background: color }}
            aria-label={`${["Blue", "Light blue", "Purple", "Pink", "Green", "Amber", "Slate", "Red"][index]} ${label.toLowerCase()}`}
            aria-pressed={value.toLowerCase() === color}
            onClick={() => choose(color)}
          />
        ))}
      </div>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value}
          aria-label={`Choose ${label.toLowerCase()}`}
          onChange={(event) => choose(event.target.value)}
        />
        <input
          ref={input}
          type="text"
          aria-label={`${label} value`}
          aria-describedby={`${id}-help`}
          value={text}
          spellCheck={false}
          autoComplete="off"
          placeholder="#8b5cf6 or rgb(139, 92, 246)"
          onChange={(event) => {
            const text = event.target.value;
            const color = parseCalendarColor(text);
            event.currentTarget.setCustomValidity(color ? "" : "Enter a hex, RGB or HSL color.");
            setDraft({ color: color ?? value, text });
            if (color) onChange(color);
          }}
        />
      </div>
      <p id={`${id}-help`} className="text-xs font-normal text-muted-foreground">
        Use the color picker, or enter a hex, RGB or HSL value.
      </p>
    </fieldset>
  );
}
