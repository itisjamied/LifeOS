import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { fetchAllRoutine, fetchProfile, type FullTask } from "@/lib/routine-data";
import { scheduleDayFor } from "@/lib/schedule";
import { glyphFor, colorValue, habitPresentation } from "@/lib/symbols";
import { parseISO, addDays, format } from "date-fns";
import { habitOnDate, isRetiredOn } from "@/lib/habit-model";
import { CalendarDays, Sparkles } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { PageHeader } from "@/components/page-header";

export const Route = createFileRoute("/grid")({
  head: () => ({
    meta: [
      { title: "Routine calendar - LifeOS" },
      { name: "description", content: "See your routine schedule at a glance." },
    ],
  }),
  component: GridPage,
});

function GridPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [windowDate, setWindowDate] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const [routine, setRoutine] = useState<FullTask[] | null>(null);
  const [scheduleStart, setScheduleStart] = useState<Date | null>(null);

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/auth" });
  }, [user, loading, navigate]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      const [data, profile] = await Promise.all([fetchAllRoutine(user.id), fetchProfile(user.id)]);
      setRoutine(data);
      setScheduleStart(
        profile?.routine_start_date ? parseISO(profile.routine_start_date) : new Date(),
      );
    })();
  }, [user]);

  const today = useMemo(() => {
    const transition = routine?.[0]?.transition;
    const anchor =
      transition && format(new Date(), "yyyy-MM-dd") > transition.warmupThrough
        ? addDays(parseISO(transition.warmupThrough), 1)
        : scheduleStart;
    return anchor ? scheduleDayFor(new Date(), anchor) : null;
  }, [scheduleStart, routine]);

  if (!routine) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-muted-foreground">
        <Sparkles className="mr-2 h-4 w-4 animate-pulse" /> loading…
      </div>
    );
  }

  return (
    <div className="px-5 pt-8 pb-6 animate-fade-up">
      <PageHeader eyebrow="Routine" title="Calendar" actions={<ThemeToggle />} />

      <label className="calendar-field mb-3">
        28-day look ahead, starting
        <input
          type="date"
          value={windowDate}
          onChange={(e) => e.target.value && setWindowDate(e.target.value)}
        />
      </label>
      <div className="surface overflow-hidden p-3">
        <div className="mb-3 flex items-center justify-center gap-2 text-muted-foreground">
          <CalendarDays className="h-4 w-4 text-primary" />
          <span className="text-xs font-bold text-foreground">cycle day {today ?? 1}</span>
          <span className="text-xs">schedule</span>
        </div>

        <div className="overflow-x-auto pb-2">
          <div
            className="grid min-w-max items-center gap-x-1.5 gap-y-2 text-xs"
            style={{ gridTemplateColumns: "10.5rem repeat(28, 2rem)" }}
          >
            <div className="sticky left-0 z-20 h-8 rounded-full bg-card/95 backdrop-blur" />
            {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
              <span
                key={d}
                className={`flex h-8 w-8 items-center justify-center rounded-full text-[11px] font-black ${
                  format(addDays(parseISO(windowDate), d - 1), "yyyy-MM-dd") ===
                  format(new Date(), "yyyy-MM-dd")
                    ? "bg-primary text-primary-foreground shadow-md"
                    : "bg-muted/60 text-muted-foreground"
                }`}
                aria-label={`Day ${d}`}
              >
                {format(addDays(parseISO(windowDate), d - 1), "M/d")}
              </span>
            ))}

            {routine
              .filter((ft) => !isRetiredOn(ft, windowDate))
              .map((ft) => (
                <div key={ft.task.id} className="contents">
                  <Link
                    to="/habit/$taskId"
                    params={{ taskId: ft.task.id }}
                    title={ft.task.name}
                    aria-label={ft.task.name}
                    className="sticky left-0 z-20 flex h-10 w-[10.5rem] items-center gap-2 rounded-full bg-card/95 px-2 text-left font-bold text-foreground shadow-sm backdrop-blur"
                  >
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-black text-white shadow-sm"
                      style={{ backgroundColor: colorValue(ft.task.color) }}
                      aria-hidden
                    >
                      {habitPresentation(ft.task.name, ft.variants[0]?.symbol).glyph}
                    </span>
                    <span className="truncate">
                      {habitPresentation(ft.task.name, ft.variants[0]?.symbol).name}
                    </span>
                  </Link>
                  {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => {
                    const date = addDays(parseISO(windowDate), d - 1);
                    const occurrence = habitOnDate(
                      ft,
                      format(date, "yyyy-MM-dd"),
                      scheduleStart ? format(scheduleStart, "yyyy-MM-dd") : windowDate,
                    );
                    const variant = occurrence?.variant;
                    const isToday = format(date, "yyyy-MM-dd") === format(new Date(), "yyyy-MM-dd");
                    return (
                      <span
                        key={d}
                        title={`${ft.task.name}, day ${d}${variant ? `: ${variant.label}` : ""}`}
                        className={`flex h-8 w-8 items-center justify-center rounded-full ${
                          isToday ? "bg-primary/10 ring-2 ring-primary/30" : ""
                        }`}
                      >
                        {variant ? (
                          <span
                            className="flex h-[1.625rem] w-[1.625rem] items-center justify-center rounded-full text-[11px] font-black leading-none text-white shadow-sm"
                            style={{ backgroundColor: colorValue(ft.task.color) }}
                            aria-label={variant.label}
                          >
                            {habitPresentation(ft.task.name, variant.symbol).glyph}
                          </span>
                        ) : (
                          <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/20" />
                        )}
                      </span>
                    );
                  })}
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
