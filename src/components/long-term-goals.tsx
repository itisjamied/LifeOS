import { useEffect, useState } from "react";
import { format, parseISO } from "date-fns";
import { useAuth } from "@/lib/auth-context";
import { records, putRecord, removeRecord, reportError, type LifeRecord } from "@/lib/lifeos-data";
import { toast } from "sonner";

type Goal = {
  name: string;
  target: number;
  period: "year" | "quarter" | "month";
  unit: string;
  start: string;
  end: string;
  progress: Record<string, number>;
  notes?: string;
  link?: string;
};
function goalPeriod(date: string, period: Goal["period"]) {
  return period === "year"
    ? date.slice(0, 4)
    : period === "month"
      ? date.slice(0, 7)
      : `${date.slice(0, 4)}-q${Math.ceil(Number(date.slice(5, 7)) / 3)}`;
}
export function LongTermGoals() {
  const { user } = useAuth();
  const [goals, setGoals] = useState<LifeRecord<Goal>[]>([]);
  const [date, setDate] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const [error, setError] = useState("");
  useEffect(() => {
    if (!user) return;
    let active = true;
    records<Goal>(user.id, "goal")
      .then((rows) => {
        if (active) setGoals(rows);
      })
      .catch((e) => setError(reportError(e)));
    return () => {
      active = false;
    };
  }, [user]);
  const save = async (row: LifeRecord<Goal>, payload: Goal) => {
    if (!user) return;
    try {
      const saved = await putRecord(user.id, "goal", row.key, payload, row.date);
      setGoals((prev) => prev.map((g) => (g.id === row.id ? saved : g)));
    } catch (e) {
      toast.error(reportError(e));
    }
  };
  return (
    <details className="surface mb-5 p-4">
      <summary className="cursor-pointer">🌱 cumulative goals & savings plans</summary>
      {error && <p role="alert">{error}</p>}
      <label className="calendar-field my-3">
        view period
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <button
        className="calendar-button mb-3"
        onClick={async () => {
          if (!user) return;
          try {
            const saved = await putRecord(
              user.id,
              "goal",
              crypto.randomUUID(),
              {
                name: "🌱 new goal",
                target: 1,
                period: "year",
                unit: "",
                start: date,
                end: `${date.slice(0, 4)}-12-31`,
                progress: {},
              } as Goal,
              date,
            );
            setGoals((p) => [...p, saved]);
          } catch (e) {
            toast.error(reportError(e));
          }
        }}
      >
        add goal
      </button>
      {goals.map((row) => {
        const g = row.payload;
        const period = goalPeriod(date, g.period);
        return (
          <GoalEditor
            key={row.id + row.updated_at}
            goal={g}
            period={period}
            onSave={(payload) => save(row, payload)}
            onDelete={async () => {
              try {
                await removeRecord(row.id);
                setGoals((p) => p.filter((g) => g.id !== row.id));
              } catch (e) {
                toast.error(reportError(e));
              }
            }}
          />
        );
      })}
    </details>
  );
}
function GoalEditor({
  goal,
  period,
  onSave,
  onDelete,
}: {
  goal: Goal;
  period: string;
  onSave: (goal: Goal) => void;
  onDelete: () => void;
}) {
  const [g, setG] = useState(goal);
  return (
    <details className="mb-3 rounded-xl border border-border p-3">
      <summary>
        {goal.name} · {goal.progress[period] ?? "—"} / {goal.target} {goal.unit} · {period}
      </summary>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="calendar-field">
          name
          <input value={g.name} onChange={(e) => setG({ ...g, name: e.target.value })} />
        </label>
        <label className="calendar-field">
          target
          <input
            type="number"
            min={0}
            value={g.target}
            onChange={(e) => setG({ ...g, target: Number(e.target.value) })}
          />
        </label>
        <label className="calendar-field">
          period
          <select
            value={g.period}
            onChange={(e) => setG({ ...g, period: e.target.value as Goal["period"] })}
          >
            {["year", "quarter", "month"].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label className="calendar-field">
          unit
          <input value={g.unit} onChange={(e) => setG({ ...g, unit: e.target.value })} />
        </label>
        <label className="calendar-field">
          start
          <input
            type="date"
            value={g.start}
            onChange={(e) => setG({ ...g, start: e.target.value })}
          />
        </label>
        <label className="calendar-field">
          end
          <input type="date" value={g.end} onChange={(e) => setG({ ...g, end: e.target.value })} />
        </label>
        <label className="calendar-field">
          recorded progress for {period}
          <input
            type="number"
            min={0}
            step="any"
            value={g.progress[period] ?? ""}
            onChange={(e) => {
              const progress = { ...g.progress };
              if (e.target.value === "") delete progress[period];
              else progress[period] = Number(e.target.value);
              setG({ ...g, progress });
            }}
          />
        </label>
        <label className="calendar-field">
          optional link
          <input
            type="url"
            value={g.link ?? ""}
            onChange={(e) => setG({ ...g, link: e.target.value })}
          />
        </label>
        <label className="calendar-field col-span-2">
          notes
          <textarea value={g.notes ?? ""} onChange={(e) => setG({ ...g, notes: e.target.value })} />
        </label>
      </div>
      <button
        className="calendar-button mt-3"
        onClick={() => {
          if (!g.name.trim() || g.target < 0 || g.end < g.start)
            return toast.error("check name, target and dates");
          onSave(g);
        }}
      >
        save goal
      </button>
      <button className="calendar-button ml-2" onClick={onDelete}>
        delete goal
      </button>
    </details>
  );
}
