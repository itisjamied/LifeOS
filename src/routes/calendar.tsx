import { useHabitCalendar } from "@/lib/use-habit-calendar";
import { habitOnDate, type HabitOccurrence } from "@/lib/habit-model";
import { HabitOccurrenceDialog } from "@/components/habit-occurrence-dialog";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { addDays, addWeeks, addYears, endOfYear, format, parseISO, startOfYear } from "date-fns";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  NotebookPen,
  Plus,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { useCalendarVisibleDate } from "@/lib/use-calendar-visible-date";
import { ThemeToggle } from "@/components/theme-toggle";
import { PageHeader } from "@/components/page-header";
import { CalendarDialog } from "@/components/calendar/calendar-dialog";
import { CalendarOptions } from "@/components/calendar/calendar-options";
import { CalendarNotesDrawer } from "@/components/calendar/calendar-notes-drawer";
import { CalendarColorPicker } from "@/components/calendar/calendar-color-picker";
import { DayView, HorizontalView, WeekView, YearView } from "@/components/calendar/calendar-views";
import { EventEditor } from "@/components/calendar/event-editor";
import { PhotoCalendar } from "@/components/calendar/photo-calendar";
import { DailyPhotoDialog } from "@/components/calendar/daily-photo-dialog";
import { dailyPhotoError, fetchDailyPhotos } from "@/lib/daily-photo-data";
import type { DailyPhoto } from "@/lib/daily-photo-model";
import { importCalendarImages, removeUnusedCalendarImages } from "@/lib/calendar-images";
import {
  calendarError,
  ensureCalendars,
  fetchCalendar,
  importCalendar,
  removeEvent,
  saveCategory,
  saveEvent,
  saveNote,
  saveOccurrence,
  saveScheduleAppearance,
} from "@/lib/calendar-data";
import {
  COLORS,
  expandEvents,
  iso,
  monday,
  newEvent,
  notePeriod,
  parseCalendarImport,
  type CalendarCategory,
  type CalendarData,
  type CalendarEvent,
  type CalendarImport,
  type CalendarNote,
  type CalendarView,
  type Occurrence,
} from "@/lib/calendar-model";

export const Route = createFileRoute("/calendar")({
  head: () => ({
    meta: [
      { title: "Calendar - LifeOS" },
      { name: "description", content: "Your year, week and day, with space to plan." },
    ],
  }),
  component: CalendarPage,
});
function CalendarPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (!loading && !user) void navigate({ to: "/auth" });
  }, [user, loading, navigate]);
  if (loading || !user)
    return <div className="p-12 text-center text-muted-foreground">Loading calendar…</div>;
  return <CalendarWorkspace key={user.id} userId={user.id} />;
}
const EMPTY: CalendarData = { calendars: [], events: [], notes: [] };
function readDrafts(userId: string): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(`lifeos-calendar-note-drafts:${userId}`) ?? "{}");
  } catch {
    return {};
  }
}
const mobileCalendarQuery = "(max-width: 767px)";
function subscribeMobileCalendar(onChange: () => void) {
  const media = window.matchMedia(mobileCalendarQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}
const mobileCalendarSnapshot = () => window.matchMedia(mobileCalendarQuery).matches;
const serverCalendarSnapshot = () => false;

function CalendarWorkspace({ userId }: { userId: string }) {
  const isMobile = useSyncExternalStore(
    subscribeMobileCalendar,
    mobileCalendarSnapshot,
    serverCalendarSnapshot,
  );
  const [data, setData] = useState<CalendarData>(EMPTY);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [view, setView] = useState<CalendarView>("year");
  const [photoMode, setPhotoMode] = useState(false);
  const [photos, setPhotos] = useState<DailyPhoto[]>([]);
  const [photosLoading, setPhotosLoading] = useState(true);
  const [photoError, setPhotoError] = useState("");
  const [photoReload, setPhotoReload] = useState(0);
  const [photoDate, setPhotoDate] = useState<string | null>(null);
  const [date, setDate] = useState(() => new Date(2027, 0, 1));
  const [showHabits, setShowHabits] = useState(true);
  const [habitCategory, setHabitCategory] = useState("");
  const [habitEditor, setHabitEditor] = useState<HabitOccurrence | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [noteScope, setNoteScope] = useState<CalendarNote["scope"]>("month");
  const [drafts, setDrafts] = useState<Record<string, string>>(() => readDrafts(userId));
  const [editor, setEditor] = useState<{
    event: CalendarEvent;
    occurrence?: Occurrence;
    existing: boolean;
  } | null>(null);
  const [manage, setManage] = useState(false);
  const [pendingImport, setPendingImport] = useState<CalendarImport | null>(null);
  const [icsImport, setIcsImport] = useState<{ text: string; year: number } | null>(null);
  const [icsError, setIcsError] = useState("");
  const [importBusy, setImportBusy] = useState(false);
  const [importProgress, setImportProgress] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const calendarBoard = useRef<HTMLDivElement>(null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    setError("");
    void (async () => {
      try {
        let result = await fetchCalendar(userId);
        if (!result.calendars.length) {
          await ensureCalendars(userId);
          result = await fetchCalendar(userId);
        }
        if (!cancelled) setData(result);
      } catch (e) {
        if (!cancelled) setError(calendarError(e));
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, reload]);
  useEffect(() => {
    try {
      localStorage.setItem(`lifeos-calendar-note-drafts:${userId}`, JSON.stringify(drafts));
    } catch {
      /* The draft remains editable in memory. */
    }
  }, [drafts, userId]);
  const year = date.getFullYear();
  const overview = view === "year" || view === "horizontal";
  const visibleDate = useCalendarVisibleDate({
    root: calendarBoard,
    enabled: isMobile && overview && (photoMode ? !photosLoading && !photoError : !busy && !error),
    contextKey: `${view}:${year}:${photoMode}`,
    notesOpen,
  });
  const notesDate = visibleDate ? parseISO(visibleDate) : date;
  const from =
    view === "day" ? iso(date) : view === "week" ? iso(monday(date)) : iso(startOfYear(date));
  const to =
    view === "day"
      ? iso(date)
      : view === "week"
        ? iso(addDays(monday(date), 6))
        : iso(endOfYear(date));
  useEffect(() => {
    if (!photoMode) return;
    let cancelled = false;
    setPhotosLoading(true);
    setPhotoError("");
    void fetchDailyPhotos(userId, from, to)
      .then((photos) => {
        if (!cancelled) setPhotos(photos);
      })
      .catch((error) => {
        if (!cancelled) setPhotoError(dailyPhotoError(error));
      })
      .finally(() => {
        if (!cancelled) setPhotosLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [photoMode, userId, from, to, photoReload]);
  const boardBusy = photoMode ? photosLoading : busy;
  const boardError = photoMode ? photoError : error;
  const filtered = useMemo(
    () =>
      data.events.filter(
        (event) =>
          !hidden.has(event.calendar_id) &&
          (!query ||
            `${event.title} ${event.notes} ${event.location}`
              .toLowerCase()
              .includes(query.toLowerCase())),
      ),
    [data.events, hidden, query],
  );
  const habits = useHabitCalendar(userId, from, to, reload);
  const occurrences = useMemo(
    () => [
      ...expandEvents(filtered, from, to),
      ...(showHabits
        ? habits.occurrences.filter(
            (o) =>
              (!habitCategory || o.calendar_id === habitCategory) &&
              (!query || o.title.toLowerCase().includes(query.toLowerCase())),
          )
        : []),
    ],
    [filtered, from, to, showHabits, habits.occurrences, habitCategory, query],
  );
  const updateDataEvent = (event: CalendarEvent) =>
    setData((current) => ({
      ...current,
      events: [...current.events.filter((e) => e.id !== event.id), event],
    }));
  const add = (day = iso(isMobile && overview ? notesDate : date)) => {
    const calendar = data.calendars.find((c) => !hidden.has(c.id)) ?? data.calendars[0];
    if (!calendar) return;
    setEditor({ event: newEvent(day, calendar.id), existing: false });
  };
  const openDate = (day: string) => {
    setDate(parseISO(day));
    setView("day");
    setNoteScope("day");
  };
  const openEvent = (event: Occurrence) => {
    if (event.habit) {
      const ft = habits.routine.find((ft) => ft.task.id === event.habit!.taskId);
      const o = ft && habitOnDate(ft, event.occurrence_date, habits.start);
      if (o) setHabitEditor(o);
      return;
    }
    setDate(parseISO(event.occurrence_date));
    const original = data.events.find((e) => e.id === event.id);
    if (original) setEditor({ event: original, occurrence: event, existing: true });
  };
  const changeView = (value: CalendarView) => {
    if (isMobile && overview && visibleDate && (value === "week" || value === "day"))
      setDate(parseISO(visibleDate));
    setView(value);
  };
  const move = (direction: number) =>
    setDate((current) =>
      view === "day"
        ? addDays(current, direction)
        : view === "week"
          ? addWeeks(current, direction)
          : addYears(current, direction),
    );
  const updateDraft = (key: string, content: string) =>
    setDrafts((current) => ({ ...current, [key]: content }));
  const renderNote = (scope: CalendarNote["scope"], day: Date) => {
    const period = notePeriod(scope, day);
    const key = `${scope}:${period}`;
    const note = data.notes.find((n) => n.scope === scope && n.period_start === period);
    return (
      <NoteEditor
        key={key}
        label={
          scope === "month"
            ? format(day, "MMMM yyyy")
            : scope === "week"
              ? `Week of ${format(parseISO(period), "MMM d, yyyy")}`
              : format(day, "EEEE, MMM d")
        }
        note={note}
        draft={drafts[key]}
        onChange={(content) => updateDraft(key, content)}
        onSave={async (content, needs_review) => {
          try {
            const saved = await saveNote({
              user_id: userId,
              scope,
              period_start: period,
              content,
              needs_review,
              source: note?.source ?? null,
            });
            if (!active.current) return;
            setData((current) => ({
              ...current,
              notes: [...current.notes.filter((n) => n.id !== saved.id), saved],
            }));
            setDrafts((current) => {
              if (current[key] !== content) return current;
              const next = { ...current };
              delete next[key];
              return next;
            });
          } catch (e) {
            throw new Error(calendarError(e));
          }
        }}
      />
    );
  };
  const contextNotes = (day: Date) => (
    <div className="space-y-4">
      {(["month", "week", "day"] as const).map((scope) => (
        <details key={scope} open={scope === noteScope}>
          <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {scope} notes
          </summary>
          <div className="mt-2">{renderNote(scope, day)}</div>
        </details>
      ))}
    </div>
  );
  const viewProps = {
    date,
    occurrences,
    calendars: [...data.calendars, ...habits.calendars],
    selected: iso(date),
    onDate: openDate,
    onEvent: openEvent,
  };

  const notesContent = (
    <>
      {!isMobile && (
        <>
          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            Space to think
          </p>
          <p className="mt-1 mb-4 text-sm">{format(date, "MMMM d, yyyy")}</p>
          <label className="calendar-field mb-4">
            Notes for date
            <input
              type="date"
              value={iso(date)}
              onChange={(e) => {
                if (e.target.value) setDate(parseISO(e.target.value));
              }}
            />
          </label>
        </>
      )}
      {isMobile && !overview && (
        <label className="calendar-field calendar-notes-mobile-date">
          Notes for date
          <input
            type="date"
            value={iso(date)}
            onChange={(event) => {
              if (event.target.value) setDate(parseISO(event.target.value));
            }}
          />
        </label>
      )}
      <div
        className={`calendar-view-switch ${isMobile ? "calendar-notes-scopes" : "mb-4"}`}
        role="group"
        aria-label="Notes period"
      >
        {(["month", "week", "day"] as const).map((scope) => (
          <button
            type="button"
            key={scope}
            aria-pressed={noteScope === scope}
            onClick={() => setNoteScope(scope)}
            className="capitalize"
          >
            {scope}
          </button>
        ))}
      </div>
      {renderNote(noteScope, isMobile ? notesDate : date)}
    </>
  );

  return (
    <div
      className="calendar-page pt-8 animate-fade-up"
      data-mobile-notes-open={
        isMobile && notesOpen && !editor && !manage && !pendingImport && !photoDate
      }
    >
      <PageHeader title="Calendar" actions={<ThemeToggle />} className="calendar-header mb-4" />
      <div className="calendar-toolbar">
        <div className="calendar-date-navigation">
          <button
            type="button"
            className="icon-button"
            onClick={() => move(-1)}
            aria-label={`Previous ${view === "year" || view === "horizontal" ? "year" : view}`}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <h2 className="calendar-period">
            <span className="calendar-period-full">
              {view === "year" || view === "horizontal"
                ? year
                : view === "day"
                  ? format(date, "MMM d, yyyy")
                  : `${format(monday(date), "MMM d")} – ${format(addDays(monday(date), 6), "MMM d, yyyy")}`}
            </span>
            <span className="calendar-period-mobile">
              <span>
                {view === "year" || view === "horizontal"
                  ? year
                  : view === "day"
                    ? format(date, "EEE, MMM d")
                    : `${format(monday(date), "MMM d")} – ${format(addDays(monday(date), 6), "MMM d")}`}
              </span>
              {view !== "year" && view !== "horizontal" && (
                <small>
                  {view === "week" &&
                  monday(date).getFullYear() !== addDays(monday(date), 6).getFullYear()
                    ? `${format(monday(date), "yyyy")} / ${format(addDays(monday(date), 6), "yyyy")}`
                    : year}
                </small>
              )}
            </span>
          </h2>
          <button
            type="button"
            className="icon-button"
            onClick={() => move(1)}
            aria-label={`Next ${view === "year" || view === "horizontal" ? "year" : view}`}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button type="button" className="calendar-button" onClick={() => setDate(new Date())}>
            Today
          </button>
        </div>
        <div className="calendar-view-switch" role="group" aria-label="Calendar view">
          {(
            [
              ["year", "Year"],
              ["horizontal", "Horizontal"],
              ["week", "Week"],
              ["day", "Day"],
            ] as const
          ).map(([key, label]) => (
            <button
              type="button"
              key={key}
              aria-pressed={view === key}
              aria-label={isMobile && key === "horizontal" ? "Wide year" : label}
              onClick={() => changeView(key)}
            >
              {key === "horizontal" ? (
                <>
                  <span className="calendar-horizontal-label">Horizontal</span>
                  <span className="calendar-wide-label">Wide</span>
                </>
              ) : (
                label
              )}
            </button>
          ))}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={photoMode}
          aria-label="Photo a day"
          title="Photo a day"
          className="calendar-button calendar-photo-toggle"
          onClick={() => setPhotoMode((enabled) => !enabled)}
        >
          <Camera className="h-4 w-4" />
          <span className="sr-only">Photo a day</span>
          <span className="calendar-photo-switch" aria-hidden="true">
            <span />
          </span>
        </button>
        <button
          type="button"
          className="calendar-button calendar-primary calendar-new-entry"
          aria-label={photoMode ? "Add a photo" : "New entry"}
          title={photoMode ? "Add a photo" : "New entry"}
          disabled={boardBusy || !!boardError}
          onClick={() =>
            photoMode ? setPhotoDate(iso(isMobile && overview ? notesDate : date)) : add()
          }
        >
          {photoMode ? <Camera className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          <span>{photoMode ? "Add photo" : "New entry"}</span>
        </button>
      </div>
      <div className={`calendar-utilities ${searchOpen ? "calendar-search-open" : ""}`}>
        {!photoMode &&
          (searchOpen ? (
            <div
              className="calendar-search calendar-search-expanded"
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setQuery("");
                  setSearchOpen(false);
                  requestAnimationFrame(() => searchTrigger.current?.focus());
                }
              }}
            >
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
              <input
                id="calendar-search-input"
                autoFocus
                aria-label="Search calendar entries"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find an entry…"
              />
              <button
                type="button"
                aria-label="Close search"
                className="shrink-0 p-1"
                onClick={() => {
                  setQuery("");
                  setSearchOpen(false);
                  requestAnimationFrame(() => searchTrigger.current?.focus());
                }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              ref={searchTrigger}
              type="button"
              className="calendar-button"
              aria-label="Search calendar"
              title="Search calendar"
              aria-expanded={false}
              aria-controls="calendar-search-input"
              onClick={() => setSearchOpen(true)}
            >
              <Search className="h-4 w-4" />
            </button>
          ))}
        <button
          type="button"
          className="calendar-button calendar-desktop-notes-toggle"
          aria-controls="calendar-desktop-notes"
          aria-expanded={notesOpen}
          onClick={() => setNotesOpen(!notesOpen)}
        >
          <NotebookPen className="h-4 w-4" /> Notes
        </button>
        {!photoMode && (
          <CalendarOptions
            calendars={data.calendars}
            habits={{
              visible: showHabits,
              onVisibilityChange: setShowHabits,
              category: habitCategory,
              onCategoryChange: setHabitCategory,
              categories: habits.calendars,
            }}
            hidden={hidden}
            disabled={busy || !!error}
            onToggle={(id, visible) =>
              setHidden((current) => {
                const next = new Set(current);
                if (visible) next.delete(id);
                else next.add(id);
                return next;
              })
            }
            onManage={() => setManage(true)}
            onImport={() => fileInput.current?.click()}
            year={year}
            onJump={
              view === "year"
                ? (month) => {
                    setDate(new Date(year, month, 1));
                    setNoteScope("month");
                    document
                      .getElementById(`calendar-month-${month}`)
                      ?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }
                : undefined
            }
          />
        )}
        <input
          ref={fileInput}
          type="file"
          accept=".json,.ics,application/json,text/calendar"
          className="hidden"
          aria-label="Choose a calendar JSON or ICS import"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              if (file.size > 10000000) throw new Error("Choose an import smaller than 10 MB.");
              const text = await file.text();
              setIcsError("");
              if (/\.ics$/i.test(file.name) || text.trimStart().startsWith("BEGIN:VCALENDAR")) {
                const { parseIcsImport } = await import("@/lib/ics-import");
                setPendingImport(parseIcsImport(text, year));
                setIcsImport({ text, year });
              } else {
                setIcsImport(null);
                if (/\.zip$/i.test(file.name))
                  throw new Error("Extract the ZIP first, then choose an .ics file inside it.");
                setPendingImport(parseCalendarImport(JSON.parse(text)));
              }
            } catch (error) {
              toast.error(calendarError(error));
            }
          }}
        />
      </div>
      {!photoMode && habits.error && (
        <p role="alert" className="calendar-filter-status mb-3 text-xs">
          {habits.error}
        </p>
      )}
      {habitEditor && (
        <HabitOccurrenceDialog
          key={habitEditor.key}
          userId={userId}
          full={habits.routine.find((ft) => ft.task.id === habitEditor.task.id)!}
          occurrence={habitEditor}
          done={habits.completions.some(
            (c) =>
              c.task_id === habitEditor.task.id && c.date === habitEditor.originalDate && c.done,
          )}
          onClose={() => setHabitEditor(null)}
          onSaved={() => setReload((n) => n + 1)}
        />
      )}
      {boardBusy ? (
        <div className="surface p-12 text-center text-muted-foreground">
          {photoMode ? "Loading your photos…" : "Loading your calendar…"}
        </div>
      ) : boardError ? (
        <div role="alert" className="surface p-6">
          <p>{boardError}</p>
          <button
            type="button"
            className="calendar-button mt-4"
            onClick={() => (photoMode ? setPhotoReload((n) => n + 1) : setReload((n) => n + 1))}
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {!photoMode && !data.events.length && (
            <div className="mb-4 rounded-2xl border border-dashed border-border bg-card/60 p-4 text-sm">
              <p className="font-semibold">A home for your whole year.</p>
              <p className="mt-1 text-muted-foreground">
                Add your first entry, or import your prepared LifeOS calendar file. Your PDF's
                content stays private to your account.
              </p>
            </div>
          )}
          {!photoMode && query && (
            <p className="calendar-filter-status mb-3 text-xs text-muted-foreground">
              Showing {occurrences.length} occurrence{occurrences.length === 1 ? "" : "s"} in this
              view.
              <button
                type="button"
                className="ml-2 underline"
                onClick={() => {
                  setQuery("");
                  setHidden(new Set());
                }}
              >
                Clear filters
              </button>
            </p>
          )}
          <div
            className={
              notesOpen && !isMobile
                ? `calendar-content-with-notes ${view === "horizontal" || view === "year" ? "calendar-notes-below" : ""}`
                : ""
            }
          >
            <div ref={calendarBoard} className="min-w-0">
              {photoMode ? (
                <PhotoCalendar date={date} view={view} photos={photos} onPhoto={setPhotoDate} />
              ) : (
                <>
                  {view === "year" && (
                    <YearView
                      {...viewProps}
                      monthNotes={(day) => renderNote("month", day)}
                      showMonthNotes={!isMobile}
                    />
                  )}
                  {view === "horizontal" && <HorizontalView {...viewProps} />}
                  {view === "week" && <WeekView {...viewProps} onAdd={add} />}
                  {view === "day" && <DayView {...viewProps} onAdd={add} />}
                </>
              )}
            </div>
            {notesOpen && !isMobile && (
              <aside id="calendar-desktop-notes" className="calendar-notes-panel surface p-4">
                {notesContent}
              </aside>
            )}
          </div>
        </>
      )}
      {isMobile && !boardBusy && !boardError && (
        <CalendarNotesDrawer
          open={notesOpen && !editor && !manage && !pendingImport && !photoDate}
          disabled={!!editor || manage || !!pendingImport || !!photoDate}
          onToggle={() => setNotesOpen((value) => !value)}
          onClose={() => setNotesOpen(false)}
        >
          {notesContent}
        </CalendarNotesDrawer>
      )}
      {photoDate && (
        <DailyPhotoDialog
          key={photoDate}
          date={photoDate}
          photo={photos.find((photo) => photo.photo_date === photoDate)}
          userId={userId}
          onClose={() => setPhotoDate(null)}
          onSaved={(photo) => {
            if (active.current)
              setPhotos((current) => [
                ...current.filter((entry) => entry.photo_date !== photoDate),
                ...(photo ? [photo] : []),
              ]);
          }}
        />
      )}
      {editor && (
        <EventEditor
          event={editor.event}
          occurrence={editor.occurrence}
          existing={editor.existing}
          calendars={data.calendars}
          events={data.events}
          userId={userId}
          onClose={() => setEditor(null)}
          contextNotes={contextNotes(
            parseISO(editor.occurrence?.occurrence_date ?? editor.event.start_date),
          )}
          onSave={async (draft, single, appearanceIds) => {
            try {
              if (single && editor.occurrence) {
                await saveOccurrence(editor.event.id, editor.occurrence.occurrence_date, {
                  ...draft,
                  user_id: userId,
                });
                try {
                  const latest = await fetchCalendar(userId);
                  if (active.current) setData(latest);
                } catch {
                  // The save already committed; a failed refresh must not invite a duplicate save.
                  toast.error("Entry saved. Reload the calendar to see the latest changes.");
                }
              } else if (appearanceIds.length > 1) {
                const saved = await saveScheduleAppearance(
                  { ...draft, title: draft.title.trim(), user_id: userId },
                  appearanceIds,
                );
                if (active.current) {
                  const changes = new Map(saved.map((entry) => [entry.id, entry]));
                  setData((current) => ({
                    ...current,
                    events: current.events.map((entry) => changes.get(entry.id) ?? entry),
                  }));
                }
              } else {
                const saved = await saveEvent({
                  ...draft,
                  title: draft.title.trim(),
                  user_id: userId,
                });
                if (active.current) updateDataEvent(saved);
              }
              toast.success("Entry saved");
            } catch (e) {
              throw new Error(calendarError(e));
            }
          }}
          onDelete={async (single) => {
            try {
              if (single && editor.occurrence) {
                const saved = await saveEvent({
                  ...editor.event,
                  excluded_dates: [
                    ...editor.event.excluded_dates,
                    editor.occurrence.occurrence_date,
                  ],
                });
                if (active.current) updateDataEvent(saved);
              } else {
                await removeEvent(editor.event.id);
                void removeUnusedCalendarImages(editor.event.images ?? []).catch(() => {});
                if (active.current)
                  setData((current) => ({
                    ...current,
                    events: current.events.filter((e) => e.id !== editor.event.id),
                  }));
              }
              toast.success("Entry deleted");
            } catch (e) {
              throw new Error(calendarError(e));
            }
          }}
        />
      )}
      {manage && (
        <CalendarManager
          calendars={data.calendars}
          userId={userId}
          onClose={() => setManage(false)}
          onSave={async (category) => {
            const saved = await saveCategory(category);
            if (active.current)
              setData((current) => ({
                ...current,
                calendars: [...current.calendars.filter((c) => c.id !== saved.id), saved].sort(
                  (a, b) => a.sort_order - b.sort_order,
                ),
              }));
          }}
        />
      )}
      {pendingImport && (
        <CalendarDialog
          title="Import your calendar"
          busy={importBusy}
          onClose={() => setPendingImport(null)}
        >
          <p className="text-sm text-muted-foreground">{pendingImport.source}</p>
          {icsImport && (
            <div className="mt-3 space-y-2">
              <label className="calendar-field">
                Year for repeating events
                <input
                  type="number"
                  min={1900}
                  max={2200}
                  disabled={importBusy}
                  value={icsImport.year}
                  onChange={async (event) => {
                    const next = Number(event.target.value);
                    setIcsImport({ ...icsImport, year: next });
                    try {
                      const { parseIcsImport } = await import("@/lib/ics-import");
                      setPendingImport(parseIcsImport(icsImport.text, next));
                      setIcsError("");
                    } catch (error) {
                      setIcsError(calendarError(error));
                    }
                  }}
                />
              </label>
              <p className="text-xs text-muted-foreground">
                Repeating events become individual dated entries for this year. One-time events keep
                their original dates. Times are converted to this device’s time zone. This imports a
                snapshot, not a live subscription.
              </p>
              {icsError && (
                <p role="alert" className="text-sm text-destructive">
                  {icsError}
                </p>
              )}
            </div>
          )}
          <div className="my-4 rounded-xl bg-muted/60 p-4 text-sm space-y-1">
            <p>
              {pendingImport.events.length} entries · {pendingImport.notes.length} notes ·{" "}
              {pendingImport.image_assets?.length ?? 0} images
            </p>
            <p>{pendingImport.calendars.map((c) => c.name).join(", ")}</p>
          </div>
          <p className="text-sm text-muted-foreground">
            Imports add missing entries and notes. Existing entries and notes are kept, including
            anything you've already edited. Nothing connects to Google Calendar.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              className="calendar-button"
              disabled={importBusy}
              onClick={() => setPendingImport(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="calendar-button calendar-primary"
              disabled={importBusy || !!icsError || !pendingImport.events.length}
              onClick={async () => {
                setImportBusy(true);
                setImportProgress("");
                try {
                  const result = await importCalendar(pendingImport);
                  const images = await importCalendarImages(
                    pendingImport,
                    userId,
                    (done, total) => {
                      if (active.current) setImportProgress(`Adding images ${done} / ${total}…`);
                    },
                  );
                  const latest = await fetchCalendar(userId);
                  if (active.current) {
                    setData(latest);
                    setPendingImport(null);
                    setDate(new Date(icsImport?.year ?? 2027, 0, 1));
                  }
                  toast.success(
                    `Imported ${result.events} entries, ${result.notes} notes and ${images} images`,
                  );
                } catch (e) {
                  toast.error(calendarError(e));
                } finally {
                  if (active.current) setImportBusy(false);
                }
              }}
            >
              <Download className="h-4 w-4" />
              {importBusy ? importProgress || "Importing…" : "Import into LifeOS"}
            </button>
          </div>
        </CalendarDialog>
      )}
    </div>
  );
}

function NoteEditor({
  label,
  note,
  draft,
  onChange,
  onSave,
}: {
  label: string;
  note?: CalendarNote;
  draft?: string;
  onChange: (content: string) => void;
  onSave: (content: string, needsReview: boolean) => Promise<void>;
}) {
  const content = draft ?? note?.content ?? "";
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dirty = draft !== undefined && draft !== (note?.content ?? "");
  const save = async () => {
    setSaving(true);
    setError("");
    try {
      await onSave(content, false);
    } catch (e) {
      setError(calendarError(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="calendar-note-editor">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold">{label}</h3>
      </div>
      <textarea
        aria-label={`${label} notes`}
        value={content}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Plans, possibilities, things to remember…"
        rows={6}
        className="calendar-notepaper"
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground" aria-live="polite">
          {saving
            ? "Saving…"
            : dirty
              ? "Draft on this device"
              : note
                ? "Saved to LifeOS"
                : "Your space to plan"}
        </span>
        <button
          type="button"
          disabled={saving || !dirty}
          className="calendar-note-save"
          onClick={() => void save()}
        >
          Save note
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {error} Your draft is still here.
        </p>
      )}
    </section>
  );
}
function CalendarManager({
  calendars,
  userId,
  onSave,
  onClose,
}: {
  calendars: CalendarCategory[];
  userId: string;
  onSave: (category: CalendarCategory) => Promise<void>;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState<CalendarCategory | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <CalendarDialog title="Your calendars" onClose={onClose} busy={busy}>
      <p className="mb-4 text-sm text-muted-foreground">
        Plan one part of life at a time. Use the calendar checkboxes to show or hide entries in
        every view.
      </p>
      <div className="space-y-2">
        {calendars.map((calendar) => (
          <button
            type="button"
            key={calendar.id}
            disabled={busy}
            onClick={() => {
              setEditing(calendar);
              setError("");
            }}
            className="flex w-full items-center gap-3 rounded-xl border border-border px-3 py-3 text-left text-sm"
          >
            <span className="h-3 w-3 rounded-full" style={{ background: calendar.color }} />
            <span className="flex-1">{calendar.name}</span>
            <span className="text-xs text-muted-foreground">Edit</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        disabled={busy}
        className="calendar-button mt-4"
        onClick={() => {
          setEditing({
            id: crypto.randomUUID(),
            user_id: userId,
            name: "",
            color: COLORS[0],
            sort_order: calendars.length,
          });
          setError("");
        }}
      >
        <Plus className="h-4 w-4" /> New calendar
      </button>
      {editing && (
        <form
          className="mt-4 space-y-3 border-t border-border pt-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              await onSave({ ...editing, name: editing.name.trim() });
              setEditing(null);
            } catch (e) {
              setError(calendarError(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="calendar-field">
            Calendar name
            <input
              required
              maxLength={100}
              disabled={busy}
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            />
          </label>
          <CalendarColorPicker
            label="Calendar color"
            disabled={busy}
            value={editing.color}
            onChange={(color) => setEditing({ ...editing, color })}
          />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy || !editing.name.trim()}
            className="calendar-button calendar-primary"
          >
            {busy ? "Saving…" : "Save calendar"}
          </button>
        </form>
      )}
    </CalendarDialog>
  );
}
