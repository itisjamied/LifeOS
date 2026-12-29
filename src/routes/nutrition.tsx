import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { addDays, format, parseISO, startOfMonth, startOfWeek, subDays } from "date-fns";
import { useAuth } from "@/lib/auth-context";
import { records, putRecord, removeRecord, reportError, type LifeRecord } from "@/lib/lifeos-data";
import {
  DEFAULT_TARGETS,
  EMPTY_FOOD,
  NUTRIENTS,
  averageKnown,
  nutritionTotals,
  validateFood,
  type Food,
  type Recipe,
  type Targets,
} from "@/lib/nutrition-model";
import { PageHeader } from "@/components/page-header";
import { ThemeToggle } from "@/components/theme-toggle";
import { toast } from "sonner";

export const Route = createFileRoute("/nutrition")({ component: NutritionPage });
const iso = (d: Date) => format(d, "yyyy-MM-dd");
function NutritionPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [date, setDate] = useState(() => iso(new Date()));
  const [foods, setFoods] = useState<LifeRecord<Food>[]>([]);
  const [waters, setWaters] = useState<LifeRecord<{ ml: number }>[]>([]);
  const [recipes, setRecipes] = useState<LifeRecord<Recipe>[]>([]);
  const [targets, setTargets] = useState<Targets>(DEFAULT_TARGETS);
  const [targetDraft, setTargetDraft] = useState<Targets>(DEFAULT_TARGETS);
  const [draft, setDraft] = useState<Food>(EMPTY_FOOD);
  const [editing, setEditing] = useState<string | null>(null);
  const [copyDate, setCopyDate] = useState("");
  const [copyMeal, setCopyMeal] = useState("all");
  const [amount, setAmount] = useState(250);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [plans, setPlans] = useState<
    LifeRecord<{ recipeKey: string; meal: string; notes: string }>[]
  >([]);
  const [groceries, setGroceries] = useState("");
  const [days, setDays] = useState<LifeRecord<Record<string, unknown>>[]>([]);
  const [wellness, setWellness] = useState<Record<string, unknown>>({});
  const [recipeDraft, setRecipeDraft] = useState<Recipe>({
    ...EMPTY_FOOD,
    ingredients: "",
    instructions: "",
    favorite: false,
    status: "to try",
  });
  const [editingRecipe, setEditingRecipe] = useState<string | null>(null);
  const from = iso(subDays(startOfMonth(parseISO(date)), 7));
  const week = iso(startOfWeek(parseISO(date), { weekStartsOn: 1 }));
  useEffect(() => {
    if (!loading && !user) void navigate({ to: "/auth" });
  }, [loading, user, navigate]);
  useEffect(() => {
    if (!user) return;
    let active = true;
    setReady(false);
    setError("");
    void Promise.all([
      records<Food>(user.id, "food", from, date),
      records<{ ml: number }>(user.id, "water", from, date),
      records<Recipe>(user.id, "recipe"),
      records<Targets>(user.id, "preferences"),
      records<{ recipeKey: string; meal: string; notes: string }>(
        user.id,
        "meal_plan",
        week,
        iso(addDays(parseISO(week), 6)),
      ),
      records<{ text: string }>(user.id, "grocery", week, week),
      records<Record<string, unknown>>(user.id, "day", from, date),
    ])
      .then(([f, w, r, p, m, g, d]) => {
        if (!active) return;
        setFoods(f);
        setWaters(w);
        setRecipes(r);
        const t = p.find((r) => r.key === "nutrition")?.payload ?? DEFAULT_TARGETS;
        setTargets(t);
        setTargetDraft(t);
        setPlans(m);
        setGroceries(g[0]?.payload.text ?? "");
        setDays(d);
        setWellness(d.find((r) => r.date === date)?.payload ?? {});
        setReady(true);
      })
      .catch((e) => {
        if (active) setError(reportError(e));
      });
    return () => {
      active = false;
    };
  }, [user, date, from, week, refresh]);
  const run = async (action: () => Promise<unknown>) => {
    if (busy || !ready) return;
    setBusy(true);
    try {
      await action();
      setRefresh((n) => n + 1);
    } catch (e) {
      toast.error(reportError(e));
    } finally {
      setBusy(false);
    }
  };
  const daily = foods.filter((f) => f.date === date),
    waterToday = waters.filter((w) => w.date === date);
  const totals = nutritionTotals(daily.map((f) => f.payload));
  const water = waterToday.length
    ? waterToday.reduce((s, w) => s + w.payload.ml, 0)
    : wellness.waterRecordedZero
      ? 0
      : null;
  const history = useMemo(
    () =>
      Array.from({ length: Math.max(31, Number(date.slice(8))) }, (_, i) =>
        iso(subDays(parseISO(date), i)),
      )
        .reverse()
        .filter((d) => d >= from)
        .map((d) => ({
          date: d,
          food: nutritionTotals(foods.filter((f) => f.date === d).map((f) => f.payload)),
          water: waters.some((w) => w.date === d)
            ? waters.filter((w) => w.date === d).reduce((s, w) => s + w.payload.ml, 0)
            : days.some((r) => r.date === d && r.payload.waterRecordedZero)
              ? 0
              : null,
        })),
    [date, from, foods, waters, days],
  );
  const saveFood = () =>
    run(async () => {
      const invalid = validateFood(draft);
      if (invalid) throw new Error(invalid);
      await putRecord(user!.id, "food", editing ?? crypto.randomUUID(), draft, date);
      setDraft(EMPTY_FOOD);
      setEditing(null);
    });
  return (
    <div className="px-5 pt-8">
      <PageHeader title="🍓 nutrition" actions={<ThemeToggle />} />
      <label className="calendar-field mb-4">
        date
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      {error && <p role="alert">{error}</p>}
      {!ready && !error && <p>loading nutrition…</p>}
      <fieldset disabled={busy || !ready} className="space-y-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {(["calories", "protein", "fiber", "water", "fruit", "vegetables"] as const).map(
            (key) => {
              const value = key === "water" ? water : totals[key].value;
              const [min, max] = targets[key];
              return (
                <div className="surface p-4" key={key}>
                  <p className="text-xs text-muted-foreground">{key}</p>
                  <p className="my-1 text-xl">
                    {value === null ? "—" : Math.round(value * 10) / 10}
                    {key === "water"
                      ? " ml"
                      : key === "calories"
                        ? " kcal"
                        : ["protein", "fiber"].includes(key)
                          ? " g"
                          : " servings"}
                  </p>
                  <p className="text-xs">
                    target {min}
                    {min !== max ? `–${max}` : ""}
                  </p>
                  <progress
                    aria-label={`${key} progress`}
                    className="mt-2 w-full accent-primary"
                    max={Math.max(1, max)}
                    value={value ?? 0}
                  />
                  <p className="text-xs text-muted-foreground">
                    {value === null
                      ? "no recorded value"
                      : key !== "water" && totals[key].partial
                        ? "partial information"
                        : "recorded"}
                    {key === "water" && value !== null ? ` · ${(value / 1000).toFixed(2)} l` : ""}
                  </p>
                </div>
              );
            },
          )}
        </div>
        <details className="surface p-4">
          <summary>daily targets & bottle</summary>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {(["calories", "protein", "fiber", "water", "fruit", "vegetables"] as const).map(
              (key) => (
                <div key={key}>
                  <p className="text-xs">{key}</p>
                  {[0, 1].map((i) => (
                    <label className="calendar-field" key={i}>
                      {i === 0 ? "minimum" : "maximum"}
                      <input
                        type="number"
                        min={0}
                        value={targetDraft[key][i]}
                        onChange={(e) =>
                          setTargetDraft({
                            ...targetDraft,
                            [key]: targetDraft[key].map((v, j) =>
                              j === i ? Number(e.target.value) : v,
                            ),
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
              ),
            )}
            <label className="calendar-field">
              bottle capacity (ml)
              <input
                type="number"
                min={1}
                value={targetDraft.bottle}
                onChange={(e) => setTargetDraft({ ...targetDraft, bottle: Number(e.target.value) })}
              />
            </label>
          </div>
          <button
            className="calendar-button mt-3"
            onClick={() =>
              void run(async () => {
                if (
                  targetDraft.bottle <= 0 ||
                  Object.entries(targetDraft).some(
                    ([, v]) =>
                      Array.isArray(v) &&
                      (v.some((n) => !Number.isFinite(n) || n < 0) || v[1] < v[0]),
                  )
                )
                  throw new Error("check target ranges and bottle size");
                await putRecord(user!.id, "preferences", "nutrition", targetDraft);
              })
            }
          >
            save targets
          </button>
          <p className="mt-2 text-xs text-muted-foreground">
            editable personal planning targets. progress is information, not a daily pass or fail.
          </p>
        </details>
        <section className="surface space-y-3 p-4">
          <h2>💧 water</h2>
          <div className="flex flex-wrap gap-2">
            {[250, 500, targets.bottle]
              .filter((x, i, a) => a.indexOf(x) === i)
              .map((ml) => (
                <button
                  key={ml}
                  className="calendar-button"
                  onClick={() =>
                    void run(() => putRecord(user!.id, "water", crypto.randomUUID(), { ml }, date))
                  }
                >
                  + {ml} ml
                </button>
              ))}
          </div>
          <label className="calendar-field">
            custom amount (ml)
            <input
              type="number"
              min={1}
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
            />
          </label>
          <button
            className="calendar-button"
            onClick={() =>
              void run(async () => {
                if (!Number.isFinite(amount) || amount <= 0)
                  throw new Error("enter a positive amount");
                return putRecord(user!.id, "water", crypto.randomUUID(), { ml: amount }, date);
              })
            }
          >
            add water
          </button>
          {!waterToday.length && (
            <button
              className="calendar-button"
              onClick={() =>
                void run(() =>
                  putRecord(
                    user!.id,
                    "day",
                    date,
                    { waterRecordedZero: !wellness.waterRecordedZero },
                    date,
                  ),
                )
              }
            >
              {wellness.waterRecordedZero ? "clear recorded zero" : "record 0 ml today"}
            </button>
          )}
          <ul className="text-xs">
            {waterToday.map((w) => (
              <li className="flex justify-between py-1" key={w.id}>
                {w.payload.ml} ml
                <button className="underline" onClick={() => void run(() => removeRecord(w.id))}>
                  undo / delete
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section className="surface space-y-3 p-4">
          <h2>🥪 {editing ? "edit entry" : "food log"}</h2>
          <FoodFields food={draft} onChange={setDraft} />
          <div className="flex gap-2">
            <button className="calendar-button" onClick={() => void saveFood()}>
              save entry
            </button>
            {editing && (
              <button
                className="calendar-button"
                onClick={() => {
                  setEditing(null);
                  setDraft(EMPTY_FOOD);
                }}
              >
                cancel
              </button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            nutrition values are per serving; quantity multiplies them. leave unknown values blank.
          </p>
          {daily.map((f) => (
            <div className="border-t border-border py-3" key={f.id}>
              <p>
                {f.payload.name} · {f.payload.meal} · {f.payload.quantity} ×{" "}
                {f.payload.serving || "serving"}
              </p>
              <div className="mt-1 flex flex-wrap gap-3 text-xs">
                <button
                  className="underline"
                  onClick={() => {
                    setDraft(f.payload);
                    setEditing(f.key);
                  }}
                >
                  edit
                </button>
                <button
                  className="underline"
                  onClick={() =>
                    void run(() =>
                      putRecord(user!.id, "food", crypto.randomUUID(), f.payload, date),
                    )
                  }
                >
                  duplicate
                </button>
                <button
                  className="underline"
                  onClick={() =>
                    void run(() =>
                      putRecord(user!.id, "recipe", crypto.randomUUID(), {
                        ...f.payload,
                        ingredients: "",
                        instructions: "",
                        favorite: true,
                        status: "favorite",
                      }),
                    )
                  }
                >
                  save food / meal
                </button>
                <button className="underline" onClick={() => void run(() => removeRecord(f.id))}>
                  delete
                </button>
              </div>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2">
            <label className="calendar-field">
              copy from date
              <input type="date" value={copyDate} onChange={(e) => setCopyDate(e.target.value)} />
            </label>
            <label className="calendar-field">
              meal
              <select value={copyMeal} onChange={(e) => setCopyMeal(e.target.value)}>
                {["all", "breakfast", "lunch", "dinner", "snacks"].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
          </div>
          <button
            className="calendar-button"
            onClick={() =>
              void run(async () => {
                if (!copyDate) throw new Error("choose a date");
                const previous = await records<Food>(user!.id, "food", copyDate, copyDate);
                for (const f of previous.filter(
                  (f) => copyMeal === "all" || f.payload.meal === copyMeal,
                ))
                  await putRecord(user!.id, "food", crypto.randomUUID(), f.payload, date);
              })
            }
          >
            copy meals to this day
          </button>
        </section>
        <details className="surface space-y-3 p-4">
          <summary>📈 history & trends</summary>
          <div className="my-3 grid grid-cols-2 gap-3">
            {(["calories", "protein", "fiber", "water"] as const).map((key) => (
              <NutritionTrend
                key={key}
                label={key}
                points={history.map((h) => ({
                  date: h.date,
                  value: key === "water" ? h.water : h.food[key].value,
                }))}
              />
            ))}
          </div>
          <div className="overflow-x-auto">
            <table className="mt-3 w-full text-left text-xs">
              <thead>
                <tr>
                  <th>period</th>
                  {["calories", "protein", "fiber", "water"].map((k) => (
                    <th className="p-2" key={k}>
                      {k}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[7, 31].map((days) => {
                  const rows = history.filter((h) =>
                    days === 7
                      ? h.date >= iso(subDays(parseISO(date), 6))
                      : h.date >= iso(startOfMonth(parseISO(date))),
                  );
                  return (
                    <tr key={days}>
                      <td>{days === 7 ? "7-day average" : "month average"}</td>
                      {(["calories", "protein", "fiber", "water"] as const).map((k) => (
                        <td className="p-2" key={k}>
                          {display(
                            averageKnown(
                              rows.map((h) => (k === "water" ? h.water : h.food[k].value)),
                            ),
                          )}
                        </td>
                      ))}
                    </tr>
                  );
                })}
                {history.map((h) => (
                  <tr key={h.date}>
                    <td className="whitespace-nowrap py-2">{h.date}</td>
                    {(["calories", "protein", "fiber", "water"] as const).map((k) => (
                      <td className="p-2" key={k}>
                        {display(k === "water" ? h.water : h.food[k].value)}
                        {k !== "water" && h.food[k].partial ? "*" : ""}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            — means unknown, 0 means recorded zero. * partial data. averages use recorded values
            only.
          </p>
        </details>
        <details className="surface space-y-3 p-4">
          <summary>🍳 cookbook & reusable meals</summary>
          <FoodFields
            food={recipeDraft}
            onChange={(f) => setRecipeDraft({ ...recipeDraft, ...f })}
          />
          <label className="calendar-field">
            ingredients
            <textarea
              value={recipeDraft.ingredients}
              onChange={(e) => setRecipeDraft({ ...recipeDraft, ingredients: e.target.value })}
            />
          </label>
          <label className="calendar-field">
            preparation instructions
            <textarea
              value={recipeDraft.instructions}
              onChange={(e) => setRecipeDraft({ ...recipeDraft, instructions: e.target.value })}
            />
          </label>
          <label className="calendar-field">
            collection
            <select
              value={recipeDraft.status}
              onChange={(e) =>
                setRecipeDraft({
                  ...recipeDraft,
                  status: e.target.value as Recipe["status"],
                  favorite: e.target.value === "favorite",
                })
              }
            >
              {["saved", "favorite", "to try"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <button
            className="calendar-button"
            onClick={() =>
              void run(async () => {
                const invalid = validateFood(recipeDraft);
                if (invalid) throw new Error(invalid);
                await putRecord(
                  user!.id,
                  "recipe",
                  editingRecipe ?? crypto.randomUUID(),
                  recipeDraft,
                );
                setRecipeDraft({
                  ...EMPTY_FOOD,
                  ingredients: "",
                  instructions: "",
                  favorite: false,
                  status: "to try",
                });
                setEditingRecipe(null);
              })
            }
          >
            save recipe / food
          </button>
          {recipes.map((r) => (
            <div className="border-t border-border py-3" key={r.id}>
              <p>
                {r.payload.favorite ? "♡ " : ""}
                {r.payload.name} · {r.payload.status}
              </p>
              <p className="whitespace-pre-wrap text-xs">{r.payload.ingredients}</p>
              <p className="whitespace-pre-wrap text-xs">{r.payload.instructions}</p>
              <div className="mt-2 flex gap-3 text-xs">
                <button
                  className="underline"
                  onClick={() =>
                    void run(() =>
                      putRecord(user!.id, "food", crypto.randomUUID(), r.payload, date),
                    )
                  }
                >
                  log today
                </button>
                <button
                  className="underline"
                  onClick={() => {
                    setRecipeDraft(r.payload);
                    setEditingRecipe(r.key);
                  }}
                >
                  edit
                </button>
                <button className="underline" onClick={() => void run(() => removeRecord(r.id))}>
                  delete
                </button>
              </div>
            </div>
          ))}
        </details>
        <details className="surface space-y-3 p-4">
          <summary>🛒 weekly meal plan & groceries</summary>
          {Array.from({ length: 7 }, (_, i) => iso(addDays(parseISO(week), i))).map((d) => (
            <div key={d}>
              <p className="mt-2 text-sm">{d}</p>
              <div className="grid grid-cols-2 gap-2">
                {["breakfast", "lunch", "dinner", "snacks"].map((meal) => {
                  const key = `${d}:${meal}`;
                  const plan = plans.find((p) => p.key === key);
                  return (
                    <label className="calendar-field" key={meal}>
                      {meal}
                      <select
                        value={plan?.payload.recipeKey ?? ""}
                        onChange={(e) =>
                          void run(() =>
                            putRecord(
                              user!.id,
                              "meal_plan",
                              key,
                              { recipeKey: e.target.value, meal, notes: "" },
                              d,
                            ),
                          )
                        }
                      >
                        <option value="">unplanned</option>
                        {recipes.map((r) => (
                          <option key={r.key} value={r.key}>
                            {r.payload.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
          <label className="calendar-field">
            grocery list
            <textarea rows={6} value={groceries} onChange={(e) => setGroceries(e.target.value)} />
          </label>
          <button
            className="calendar-button"
            onClick={() =>
              void run(() => putRecord(user!.id, "grocery", week, { text: groceries }, week))
            }
          >
            save groceries
          </button>
          <button
            className="calendar-button ml-2"
            onClick={() =>
              setGroceries(
                [
                  ...new Set(
                    plans.flatMap(
                      (p) =>
                        recipes
                          .find((r) => r.key === p.payload.recipeKey)
                          ?.payload.ingredients.split("\n") ?? [],
                    ),
                  ),
                ].join("\n"),
              )
            }
          >
            gather planned ingredients
          </button>
        </details>
        <details className="surface space-y-3 p-4">
          <summary>🧸 optional daily check-in</summary>
          <div className="grid grid-cols-2 gap-2">
            {["mood", "energy", "social connection", "sleep hours", "screen minutes"].map((k) => (
              <label className="calendar-field" key={k}>
                {k}
                <input
                  type="number"
                  min={k.includes("hours") || k.includes("minutes") ? 0 : 1}
                  max={k.includes("hours") ? 24 : k.includes("minutes") ? 1440 : 10}
                  step="any"
                  value={wellness[k] === undefined ? "" : String(wellness[k] ?? "")}
                  onChange={(e) =>
                    setWellness({
                      ...wellness,
                      [k]: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                />
              </label>
            ))}
          </div>
          <label className="calendar-field">
            journal notes
            <textarea
              value={String(wellness.notes ?? "")}
              onChange={(e) => setWellness({ ...wellness, notes: e.target.value })}
            />
          </label>
          <button
            className="calendar-button"
            onClick={() =>
              void run(() =>
                putRecord(
                  user!.id,
                  "day",
                  date,
                  Object.fromEntries(
                    Object.entries(wellness).filter(
                      ([k]) => k !== "intensity" && k !== "waterRecordedZero",
                    ),
                  ),
                  date,
                ),
              )
            }
          >
            save check-in
          </button>
        </details>
      </fieldset>
    </div>
  );
}
function display(n: number | null) {
  return n === null ? "—" : Math.round(n * 10) / 10;
}
function FoodFields({ food, onChange }: { food: Food; onChange: (food: Food) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="calendar-field">
        food / meal name
        <input value={food.name} onChange={(e) => onChange({ ...food, name: e.target.value })} />
      </label>
      <label className="calendar-field">
        meal
        <select
          value={food.meal}
          onChange={(e) => onChange({ ...food, meal: e.target.value as Food["meal"] })}
        >
          {["breakfast", "lunch", "dinner", "snacks"].map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <label className="calendar-field">
        serving size
        <input
          value={food.serving}
          onChange={(e) => onChange({ ...food, serving: e.target.value })}
        />
      </label>
      <label className="calendar-field">
        quantity
        <input
          type="number"
          min={0.01}
          step="any"
          value={food.quantity}
          onChange={(e) => onChange({ ...food, quantity: Number(e.target.value) })}
        />
      </label>
      {NUTRIENTS.map((k) => (
        <label key={k} className="calendar-field">
          {k}
          {k === "calories"
            ? " (kcal)"
            : k === "fruit" || k === "vegetables"
              ? " (servings)"
              : " (g)"}
          <input
            type="number"
            min={0}
            step="any"
            value={food[k] ?? ""}
            onChange={(e) =>
              onChange({ ...food, [k]: e.target.value === "" ? null : Number(e.target.value) })
            }
          />
        </label>
      ))}
      <label className="calendar-field">
        notes
        <textarea
          value={food.notes}
          onChange={(e) => onChange({ ...food, notes: e.target.value })}
        />
      </label>
    </div>
  );
}

function NutritionTrend({
  label,
  points,
}: {
  label: string;
  points: { date: string; value: number | null }[];
}) {
  const max = Math.max(1, ...points.map((p) => p.value ?? 0));
  let path = "",
    previous = false;
  points.forEach((p, i) => {
    if (p.value === null) {
      previous = false;
      return;
    }
    const x = 4 + (i / Math.max(1, points.length - 1)) * 192,
      y = 56 - (p.value / max) * 48;
    path += `${previous ? "L" : "M"}${x},${y} `;
    previous = true;
  });
  return (
    <figure className="rounded-xl border border-border p-2">
      <figcaption className="text-xs">{label}</figcaption>
      <svg
        className="h-20 w-full text-primary"
        viewBox="0 0 200 64"
        role="img"
        aria-label={`${label} trend; gaps mean unknown intake`}
      >
        <path d={path} fill="none" stroke="currentColor" strokeWidth="2" />
        {points.map((p, i) =>
          p.value === null ? null : (
            <circle
              key={p.date}
              cx={4 + (i / Math.max(1, points.length - 1)) * 192}
              cy={56 - (p.value / max) * 48}
              r="2"
              fill="currentColor"
            >
              <title>
                {p.date}: {p.value}
              </title>
            </circle>
          ),
        )}
      </svg>
    </figure>
  );
}
