import { defaultRule, type HabitRule } from "@/lib/habit-model";

export function RecurrenceEditor({
  value,
  onChange,
  legacy = false,
}: {
  value: HabitRule | null;
  onChange: (value: HabitRule | null) => void;
  legacy?: boolean;
}) {
  const rule = value ?? defaultRule();
  const update = (patch: Partial<HabitRule>) => onChange({ ...rule, ...patch });
  return (
    <fieldset className="min-w-0 space-y-3 rounded-xl border border-border p-3">
      <legend className="px-1 text-sm">🗓️ recurrence</legend>
      <label className="calendar-field">
        repeat
        <select
          value={value?.frequency ?? "legacy"}
          onChange={(e) =>
            onChange(
              e.target.value === "legacy"
                ? null
                : {
                    ...rule,
                    frequency: e.target.value as HabitRule["frequency"],
                    ...(e.target.value === "cycle" ? { cycleLength: 28, cycleDays: [1] } : {}),
                  },
            )
          }
        >
          <option value="legacy">
            {legacy ? "existing 28-day schedule / manual variant" : "does not repeat"}
          </option>
          <option value="once">one-time</option>
          <option value="daily">daily</option>
          <option value="weekly">selected weekdays / weekly / biweekly</option>
          <option value="cycle">custom cycle</option>
          <option value="monthly">monthly</option>
          <option value="quarterly">quarterly</option>
          <option value="yearly">annually / yearly</option>
          <option value="interval">custom day interval</option>
        </select>
      </label>
      {value && (
        <>
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="calendar-field">
              start date
              <input
                required
                type="date"
                value={rule.start}
                onChange={(e) => update({ start: e.target.value })}
              />
            </label>
            <label className="calendar-field">
              end date (optional)
              <input
                type="date"
                min={rule.start}
                value={rule.until ?? ""}
                onChange={(e) => update({ until: e.target.value || null })}
              />
            </label>
            {!["once", "cycle"].includes(rule.frequency) && (
              <label className="calendar-field">
                every (in selected units)
                <input
                  type="number"
                  min={1}
                  max={365}
                  required
                  value={rule.interval}
                  onChange={(e) => update({ interval: Number(e.target.value) })}
                />
              </label>
            )}
          </div>
          {rule.frequency === "weekly" && (
            <div className="flex flex-wrap gap-3">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <label key={d} className="text-xs">
                  <input
                    type="checkbox"
                    checked={rule.weekdays.includes(d)}
                    onChange={(e) =>
                      update({
                        weekdays: e.target.checked
                          ? [...rule.weekdays, d]
                          : rule.weekdays.filter((x) => x !== d),
                      })
                    }
                  />{" "}
                  {["sun", "mon", "tue", "wed", "thu", "fri", "sat"][d]}
                </label>
              ))}
            </div>
          )}
          {rule.frequency === "cycle" && (
            <>
              <label className="calendar-field">
                cycle length
                <input
                  type="number"
                  min={1}
                  max={366}
                  value={rule.cycleLength ?? 28}
                  onChange={(e) =>
                    update({
                      cycleLength: Number(e.target.value),
                      cycleDays: (rule.cycleDays ?? [1]).filter((d) => d <= Number(e.target.value)),
                    })
                  }
                />
              </label>
              <div className="flex flex-wrap gap-2">
                {Array.from(
                  { length: Math.min(366, Math.max(1, rule.cycleLength ?? 28)) },
                  (_, i) => i + 1,
                ).map((d) => (
                  <label key={d} className="text-xs">
                    <input
                      type="checkbox"
                      checked={(rule.cycleDays ?? [1]).includes(d)}
                      onChange={(e) =>
                        update({
                          cycleDays: e.target.checked
                            ? [...(rule.cycleDays ?? [1]), d]
                            : (rule.cycleDays ?? [1]).filter((x) => x !== d),
                        })
                      }
                    />
                    {d}
                  </label>
                ))}
              </div>
            </>
          )}
          {["monthly", "quarterly", "yearly"].includes(rule.frequency) && (
            <>
              <label className="calendar-field">
                monthly pattern
                <select
                  value={rule.ordinal ? "ordinal" : "date"}
                  onChange={(e) =>
                    update(
                      e.target.value === "ordinal"
                        ? { ordinal: 1, weekday: 6 }
                        : { ordinal: undefined, weekday: undefined },
                    )
                  }
                >
                  <option value="date">specific day</option>
                  <option value="ordinal">weekday occurrence</option>
                </select>
              </label>
              {rule.ordinal ? (
                <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="calendar-field">
                    occurrence
                    <select
                      value={rule.ordinal}
                      onChange={(e) => update({ ordinal: Number(e.target.value) })}
                    >
                      {[1, 2, 3, 4, -1].map((x, i) => (
                        <option key={x} value={x}>
                          {["first", "second", "third", "fourth", "last"][i]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="calendar-field">
                    weekday
                    <select
                      value={rule.weekday}
                      onChange={(e) => update({ weekday: Number(e.target.value) })}
                    >
                      {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                        <option key={d} value={d}>
                          {
                            [
                              "sunday",
                              "monday",
                              "tuesday",
                              "wednesday",
                              "thursday",
                              "friday",
                              "saturday",
                            ][d]
                          }
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              ) : (
                <label className="calendar-field">
                  day of month
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={rule.monthDay ?? Number(rule.start.slice(8))}
                    onChange={(e) => update({ monthDay: Number(e.target.value) })}
                  />
                </label>
              )}
              <div className="flex flex-wrap gap-2">
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <label className="text-xs" key={m}>
                    <input
                      type="checkbox"
                      checked={(rule.months ?? []).includes(m)}
                      onChange={(e) =>
                        update({
                          months: e.target.checked
                            ? [...(rule.months ?? []), m]
                            : (rule.months ?? []).filter((x) => x !== m),
                        })
                      }
                    />
                    {m}
                  </label>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                months are optional; annual month follows the start date. missing month days are
                skipped.
              </p>
            </>
          )}
        </>
      )}
    </fieldset>
  );
}
