export const NUTRIENTS = [
  "calories",
  "protein",
  "carbohydrates",
  "fat",
  "fiber",
  "fruit",
  "vegetables",
] as const;
export type Nutrient = (typeof NUTRIENTS)[number];
export type Food = {
  name: string;
  meal: "breakfast" | "lunch" | "dinner" | "snacks";
  serving: string;
  quantity: number;
  calories: number | null;
  protein: number | null;
  carbohydrates: number | null;
  fat: number | null;
  fiber: number | null;
  fruit: number | null;
  vegetables: number | null;
  notes: string;
};
export type Recipe = Food & {
  ingredients: string;
  instructions: string;
  favorite: boolean;
  status: "favorite" | "to try" | "saved";
};
export type Targets = {
  calories: [number, number];
  protein: [number, number];
  fiber: [number, number];
  water: [number, number];
  fruit: [number, number];
  vegetables: [number, number];
  bottle: number;
};
export const DEFAULT_TARGETS: Targets = {
  calories: [1750, 1750],
  protein: [100, 120],
  fiber: [25, 30],
  water: [2000, 2500],
  fruit: [2, 2],
  vegetables: [3, 3],
  bottle: 1000,
};
export const EMPTY_FOOD: Food = {
  name: "",
  meal: "breakfast",
  serving: "",
  quantity: 1,
  calories: null,
  protein: null,
  carbohydrates: null,
  fat: null,
  fiber: null,
  fruit: null,
  vegetables: null,
  notes: "",
};
export function nutritionTotals(entries: Food[]) {
  return Object.fromEntries(
    NUTRIENTS.map((key) => {
      const known = entries.filter((e) => e[key] !== null && Number.isFinite(e[key]));
      return [
        key,
        {
          value: known.length ? known.reduce((sum, e) => sum + e[key]! * e.quantity, 0) : null,
          partial: known.length < entries.length,
          logged: entries.length,
        },
      ];
    }),
  ) as Record<Nutrient, { value: number | null; partial: boolean; logged: number }>;
}
export function averageKnown(values: (number | null)[]) {
  const known = values.filter((n): n is number => n !== null);
  return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
}
export function validateFood(food: Food) {
  if (!food.name.trim()) return "add a food or meal name";
  if (!Number.isFinite(food.quantity) || food.quantity <= 0) return "quantity must be positive";
  if (NUTRIENTS.some((k) => food[k] !== null && (!Number.isFinite(food[k]) || food[k]! < 0)))
    return "nutrition values must be nonnegative or left unknown";
  return null;
}
