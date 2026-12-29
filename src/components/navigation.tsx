import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { records, putRecord, reportError } from "@/lib/lifeos-data";
import { toast } from "sonner";

const ITEMS = [
  ["/home", "🏡 home"],
  ["/today", "🌷 today"],
  ["/calendar", "🗓️ calendar"],
  ["/nutrition", "🍓 nutrition"],
  ["/goals", "🎯 goals"],
  ["/projects", "🪴 projects"],
  ["/journal", "📓 journal"],
  ["/grid", "🔄 cycle"],
  ["/stats", "📊 progress"],
  ["/manage", "✏️ edit routines"],
  ["/settings", "🧭 settings"],
] as const;
type Layout = { top: string[]; bottom: string[] };
const DEFAULT: Layout = {
  top: ["/today", "/calendar", "/nutrition", "/goals"],
  bottom: ["/home", "/today", "/goals", "/journal", "/calendar"],
};
const Ctx = createContext<{
  layout: Layout;
  save: (layout: Layout) => Promise<void>;
  ready: boolean;
}>({ layout: DEFAULT, save: async () => {}, ready: false });
export function NavigationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [layout, setLayout] = useState<Layout>(DEFAULT);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    setReady(false);
    setLayout(DEFAULT);
    if (user)
      records<Layout>(user.id, "preferences")
        .then((rows) => {
          if (active) {
            const saved = rows.find((r) => r.key === "navigation")?.payload;
            if (saved)
              setLayout({
                top: saved.top
                  .map((p) => (p === "/" ? "/home" : p))
                  .filter((p) => ITEMS.some((i) => i[0] === p)),
                bottom: saved.bottom
                  .map((p) => (p === "/" ? "/home" : p))
                  .filter((p) => ITEMS.some((i) => i[0] === p)),
              });
            setReady(true);
          }
        })
        .catch((e) => toast.error(reportError(e)));
    return () => {
      active = false;
    };
  }, [user]);
  return (
    <Ctx.Provider
      value={{
        layout,
        ready,
        save: async (next) => {
          if (!user) return;
          await putRecord(user.id, "preferences", "navigation", next);
          setLayout(next);
        },
      }}
    >
      {children}
    </Ctx.Provider>
  );
}
export function AppNavigation({ position }: { position: "top" | "bottom" }) {
  const { user } = useAuth();
  const { layout } = useContext(Ctx);
  if (!user) return null;
  return (
    <nav
      aria-label={`${position} navigation`}
      className={
        position === "bottom"
          ? "fixed inset-x-0 z-40 mx-auto flex h-16 w-[calc(100%-1rem)] max-w-2xl items-center gap-1 rounded-full border border-border bg-card/95 p-2 shadow-xl backdrop-blur"
          : "mx-auto flex max-w-6xl items-center gap-2 px-5 pt-3"
      }
      style={
        position === "bottom" ? { bottom: "calc(1rem + env(safe-area-inset-bottom))" } : undefined
      }
    >
      <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
        {layout[position]
          .filter((p) => p !== "/settings")
          .map((path) => (
            <Link
              key={path}
              to={path}
              activeProps={{ className: "bg-primary/15 text-primary" }}
              className="inline-flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-full px-3 py-2 text-xs text-muted-foreground"
            >
              {ITEMS.find((i) => i[0] === path)?.[1]}
            </Link>
          ))}
      </div>
      <details className="relative shrink-0">
        <summary className="flex min-h-11 min-w-14 cursor-pointer list-none items-center justify-center rounded-full px-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
          more
        </summary>
        <div
          className={`absolute right-0 z-50 max-h-[calc(100dvh-8rem)] w-56 max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain rounded-xl border border-border bg-card p-2 shadow-xl ${position === "bottom" ? "bottom-[calc(100%+0.75rem)]" : "top-[calc(100%+0.75rem)]"}`}
        >
          {ITEMS.map(([path, label]) => (
            <Link
              key={path}
              to={path}
              className="flex min-h-11 items-center rounded-lg px-3 py-2 text-sm hover:bg-muted"
            >
              {label}
            </Link>
          ))}
        </div>
      </details>
      <Link
        to="/settings"
        aria-label="settings"
        className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full p-2 text-sm"
      >
        🧭
      </Link>
    </nav>
  );
}
export function NavigationSettings() {
  const { layout, save, ready } = useContext(Ctx);
  const [busy, setBusy] = useState(false);
  const apply = async (next: Layout) => {
    setBusy(true);
    try {
      await save(next);
    } catch (e) {
      toast.error(reportError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="surface mt-5 space-y-4 p-5">
      <h2>🧭 navigation</h2>
      <p className="text-xs text-muted-foreground">
        choose items for the bottom bar. every view stays in more; settings is always accessible.
      </p>
      <fieldset disabled={busy || !ready} className="space-y-4">
        {(["bottom"] as const).map((bar) => (
          <div key={bar}>
            <h3 className="mb-2 text-sm">{bar}</h3>
            {[...layout[bar], ...ITEMS.map((i) => i[0]).filter((p) => !layout[bar].includes(p))]
              .filter((p) => p !== "/settings")
              .map((path) => {
                const index = layout[bar].indexOf(path);
                return (
                  <div key={path} className="mb-2 flex items-center gap-2 text-xs">
                    <label className="flex-1">
                      <input
                        type="checkbox"
                        checked={index >= 0}
                        onChange={(e) =>
                          void apply({
                            ...layout,
                            [bar]: e.target.checked
                              ? [...layout[bar], path]
                              : layout[bar].filter((p) => p !== path),
                          })
                        }
                      />{" "}
                      {ITEMS.find((i) => i[0] === path)?.[1]}
                    </label>
                    {index >= 0 &&
                      [-1, 1].map((direction) => (
                        <button
                          type="button"
                          key={direction}
                          disabled={
                            index + direction < 0 || index + direction >= layout[bar].length
                          }
                          aria-label={`${direction === -1 ? "move up" : "move down"} ${path} in ${bar}`}
                          onClick={() => {
                            const next = [...layout[bar]];
                            [next[index], next[index + direction]] = [
                              next[index + direction],
                              next[index],
                            ];
                            void apply({ ...layout, [bar]: next });
                          }}
                        >
                          {direction === -1 ? "↑" : "↓"}
                        </button>
                      ))}
                  </div>
                );
              })}
          </div>
        ))}
      </fieldset>
      <button
        className="calendar-button"
        disabled={busy || !ready}
        onClick={() => void apply(DEFAULT)}
      >
        restore defaults
      </button>
    </section>
  );
}
