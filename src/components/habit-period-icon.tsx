import { Sunrise, Sun, Sparkles, Sunset, Moon } from "lucide-react";
import type { HabitPeriod } from "@/lib/habit-flow";

const ICONS = {
  morning: Sunrise,
  midday: Sun,
  flexible: Sparkles,
  evening: Sunset,
  night: Moon,
};

export function HabitPeriodIcon({ period }: { period: HabitPeriod }) {
  const Icon = ICONS[period];
  return <Icon className="h-[18px] w-[18px]" aria-hidden="true" />;
}
