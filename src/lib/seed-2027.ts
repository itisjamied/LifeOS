import { records, putRecord } from "./lifeos-data";
import type { RoutineTransition } from "./habit-model";
import library from "./seed-2027-library.json";
import { DEFAULT_TARGETS } from "./nutrition-model";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

type Plan = { kind: string; key: string; date: string; payload: Record<string, unknown> };
const project = (
  key: string,
  name: string,
  tasks: string[],
  extra: Record<string, unknown> = {},
): Plan => ({
  kind: "project",
  key: `2027-${key}`,
  date: "2027-01-01",
  payload: {
    name,
    tasks: tasks.map((text) => ({ text, done: false, date: null, url: "" })),
    notes: "",
    archived: false,
    ...extra,
  },
});
const goal = (key: string, name: string, target: number, period: string, unit: string): Plan => ({
  kind: "goal",
  key: `2027-${key}`,
  date: "2027-01-01",
  payload: { name, target, period, unit, start: "2027-01-01", end: "2027-12-31", progress: {} },
});
export const PLANS_2027: Plan[] = [
  goal("books", "📚 read 12 books in 2027", 12, "year", "books"),
  goal("movies", "🎬 watch and review 52 movies in 2027", 52, "year", "movies"),
  goal("social", "💌 make 4 social plans per calendar month", 4, "month", "plans"),
  goal("photos", "📸 capture a photo every day", 365, "year", "photos"),
  goal("monthly-savings", "💸 monthly savings", 500, "month", "usd"),
  goal("quarterly-savings", "🌱 quarterly savings", 1500, "quarter", "usd"),
  goal("annual-savings", "✨ annual savings", 6000, "year", "usd"),
  project("community", "🫂 find my community", [
    "explore recurring social clubs",
    "explore dance groups",
    "explore book clubs",
    "explore pole dancing groups",
    "explore running clubs",
    "attend an introductory activity",
    "choose a recurring community to join",
  ]),
  project(
    "license",
    "🚗 get my driver's license",
    [
      "review licensing requirements",
      "choose next learning step",
      "practice driving",
      "prepare for required tests",
    ],
    { quarter: 1 },
  ),
  project(
    "closet",
    "👗 closet revamp and jewelry",
    [
      "review wardrobe",
      "choose pieces to keep",
      "plan wardrobe gaps",
      "organize closet and jewelry",
    ],
    { quarter: 3 },
  ),
  project("professional-lashes", "👁️ learn professional lash application", [
    "research training options",
    "learn safe application techniques",
    "practice skills",
    "document progress",
  ]),
  ...["french curl braids", "body wave miracle knots", "sew-in", "sew-in with color"].map(
    (style, i) =>
      project(
        `hairstyle-${i + 1}`,
        `🎀 ${style}`,
        [
          "choose hairstyle",
          "purchase supplies",
          "prepare natural hair",
          "install hairstyle or attend appointment",
          "maintain hairstyle",
          "safely remove hairstyle",
        ],
        { month: i + 1, style },
      ),
  ),
  ...[
    ["🍳 cooking and personal cookbook", "🖨️ 3d printing"],
    ["🎀 hair styling", "📷 professional photography", "🪴 plants and gardening"],
    ["🇪🇸 spanish", "💃🏽 pole dancing"],
    ["🧵 sewing", "🧶 knitting", "🪡 crochet"],
  ].flatMap((names, i) =>
    names.map(
      (name, j): Plan => ({
        kind: "curriculum",
        key: `2027-q${i + 1}-${j}`,
        date: `2027-${String(i * 3 + 1).padStart(2, "0")}-01`,
        payload: { name, quarter: i + 1, active: false, notes: "", sessions: [], projectKey: null },
      }),
    ),
  ),
  { kind: "preferences", key: "nutrition", date: "2027-01-01", payload: DEFAULT_TARGETS },
  { kind: "preferences", key: "curriculum", date: "2027-01-01", payload: { maxActive: 2 } },
];
export const LIBRARY_2027 = library;
export async function initialize2027() {
  const { data, error } = await supabase.rpc("initialize_2027", {
    library: library as unknown as Json,
    plans: PLANS_2027 as unknown as Json,
  });
  if (error) throw error;
  return data;
}

/** Explicit account action. Retire old definitions by date; never delete them or their history. */
export async function start2027Warmup(userId: string) {
  const { data: tasks, error } = await supabase
    .from("tasks")
    .select("id,name,seed_key")
    .eq("user_id", userId);
  if (error) throw error;
  const previous = (await records<RoutineTransition>(userId, "preferences")).find(
    (r) => r.key === "routine-transition-2027",
  )?.payload;
  const retiredTaskIds =
    previous?.retiredTaskIds ??
    (tasks ?? []).filter((t) => !t.seed_key?.startsWith("2027-")).map((t) => t.id);
  const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const replacement = library.map((h) => ({
    ...h,
    aliases: [],
    name: (tasks ?? []).some(
      (t) => retiredTaskIds.includes(t.id) && normalize(t.name) === normalize(h.name),
    )
      ? `${h.name} (2027)`
      : h.name,
  }));
  const { data: added, error: importError } = await supabase.rpc("initialize_2027", {
    library: replacement as unknown as Json,
    plans: PLANS_2027 as unknown as Json,
  });
  if (importError) throw importError;
  // Persist the transition only after the atomic library import succeeds.
  await putRecord(
    userId,
    "preferences",
    "routine-transition-2027",
    previous ??
      ({
        retireFrom: "2026-12-28",
        retiredTaskIds,
        warmupFrom: "2026-12-28",
        warmupThrough: "2027-01-03",
      } satisfies RoutineTransition),
  );
  return added;
}
