import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { parseISO } from "date-fns";
import { Check, ImagePlus, Repeat2, Trash2 } from "lucide-react";
import { CalendarDialog } from "./calendar-dialog";
import { CalendarPoster } from "./calendar-poster";
import { CalendarDatePicker } from "./calendar-date-picker";
import { CalendarColorPicker } from "./calendar-color-picker";
import { CalendarMediaPicker } from "./calendar-media-picker";
import { CalendarAppearancePicker } from "./calendar-appearance-picker";
import { uploadCalendarImage, removeUnusedCalendarImages } from "@/lib/calendar-images";
import { toast } from "sonner";
import {
  calendarEventColors,
  calendarDraftScope,
  calendarScheduleGroup,
  CALENDAR_IMAGE_LIMIT,
  CALENDAR_IMAGE_TYPES,
  validateCalendarImageFile,
  type CalendarImage,
  validateEvent,
  type CalendarCategory,
  type CalendarEvent,
  type Occurrence,
} from "@/lib/calendar-model";

type ImageChoice = { key: string; image?: CalendarImage; file?: File; preview?: string };

export function EventEditor({
  event,
  occurrence,
  calendars,
  events,
  userId,
  existing,
  onSave,
  onDelete,
  onClose,
  contextNotes,
}: {
  event: CalendarEvent;
  occurrence?: Occurrence;
  calendars: CalendarCategory[];
  events: CalendarEvent[];
  userId: string;
  existing: boolean;
  onSave: (draft: CalendarEvent, single: boolean, appearanceIds: string[]) => Promise<void>;
  onDelete: (single: boolean) => Promise<void>;
  onClose: () => void;
  contextNotes: ReactNode;
}) {
  const [single, setSingle] = useState(false);
  const [matchSchedule, setMatchSchedule] = useState(false);
  const [draft, setDraft] = useState(event);
  const schedule = calendarScheduleGroup(event, events);
  const canMatchSchedule =
    existing &&
    !single &&
    !draft.start_time &&
    draft.calendar_id === event.calendar_id &&
    (schedule?.events.length ?? 0) > 1;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [images, setImages] = useState<ImageChoice[]>(() =>
    (event.images ?? []).map((image) => ({ key: image.id, image })),
  );
  const [uploadLabel, setUploadLabel] = useState("");
  const fileId = useId();
  const uploaded = useRef<CalendarImage[]>([]);
  const previews = useRef<string[]>([]);
  const committed = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const stagedPreviews = previews.current;
    const stagedUploads = uploaded.current;
    return () => {
      alive.current = false;
      for (const url of stagedPreviews) URL.revokeObjectURL(url);
      if (!committed.current) void removeUnusedCalendarImages(stagedUploads).catch(() => {});
    };
  }, []);
  const chooseImages = (files: File[]) => {
    if (busy) return;
    if (images.length + files.length > CALENDAR_IMAGE_LIMIT) {
      setError(`You can attach up to ${CALENDAR_IMAGE_LIMIT} images to an entry.`);
      return;
    }
    for (const file of files) {
      const message = validateCalendarImageFile(file);
      if (message) {
        setError(message);
        return;
      }
    }
    setError("");
    setImages((current) => [
      ...current,
      ...files.map((file) => {
        const preview = URL.createObjectURL(file);
        previews.current.push(preview);
        return { key: crypto.randomUUID(), file, preview };
      }),
    ]);
  };
  const saveWithImages = async () => {
    const attached: CalendarImage[] = [];
    let completed = 0;
    for (const choice of images) {
      if (choice.image) {
        attached.push(choice.image);
        continue;
      }
      if (!choice.file) continue;
      setUploadLabel(`Uploading image ${++completed}…`);
      const image = await uploadCalendarImage(userId, event.id, choice.file);
      if (!alive.current) {
        await removeUnusedCalendarImages([image]);
        return;
      }
      uploaded.current.push(image);
      setImages((current) =>
        current.map((item) => (item.key === choice.key ? { ...item, image } : item)),
      );
      attached.push(image);
    }
    setUploadLabel("");
    await onSave(
      { ...draft, images: attached },
      single,
      matchSchedule && canMatchSchedule ? schedule!.events.map((member) => member.id) : [],
    );
    committed.current = true;
    const kept = new Set(attached.map((image) => image.id));
    const unused = [...(event.images ?? []), ...uploaded.current].filter(
      (image) => !kept.has(image.id),
    );
    void removeUnusedCalendarImages(unused).catch(() =>
      toast.error("Entry saved. An unused image couldn't be removed from storage."),
    );
  };
  const update = (patch: Partial<CalendarEvent>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setConfirmDelete(false);
  };
  const requestClose = () => {
    if (
      (matchSchedule && canMatchSchedule) ||
      JSON.stringify(draft) !== JSON.stringify(event) ||
      images.map((item) => item.key).join() !== (event.images ?? []).map((image) => image.id).join()
    )
      setConfirmClose(true);
    else onClose();
  };
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save this entry. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <CalendarDialog
      title={existing ? "Edit calendar entry" : "New calendar entry"}
      onClose={requestClose}
      busy={busy}
      wide
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const message = validateEvent(draft);
          if (message) {
            setError(message);
            return;
          }
          void run(saveWithImages);
        }}
      >
        <fieldset disabled={busy} className="space-y-4">
          {existing && event.recurrence && occurrence && (
            <div className="rounded-xl bg-muted/70 p-3 text-sm">
              <p className="mb-2 flex items-center gap-2 font-semibold">
                <Repeat2 className="h-4 w-4" /> Repeating entry
              </p>
              <label className="calendar-field">
                Apply changes to
                <select
                  value={single ? "one" : "series"}
                  onChange={(e) => {
                    const one = e.target.value === "one";
                    setSingle(one);
                    if (one) setMatchSchedule(false);
                    setDraft((current) => calendarDraftScope(current, event, occurrence, one));
                  }}
                >
                  <option value="series">This series</option>
                  <option value="one">Only this occurrence ({occurrence.occurrence_date})</option>
                </select>
              </label>
              {(schedule?.events.length ?? 0) > 1 && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Shortened and exception weeks are separate entries. Use “all {schedule!.label}”
                  below to match their appearance too.
                </p>
              )}
            </div>
          )}
          <label className="calendar-field">
            Title
            <input
              autoComplete="off"
              required
              maxLength={300}
              value={draft.title}
              onChange={(e) => update({ title: e.target.value })}
              placeholder="What are you planning?"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="calendar-field">
              Calendar
              <select
                value={draft.calendar_id}
                onChange={(e) => update({ calendar_id: e.target.value })}
              >
                {calendars.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="calendar-field">
              Type
              <select
                value={draft.kind}
                onChange={(e) => update({ kind: e.target.value as CalendarEvent["kind"] })}
              >
                <option value="event">Event</option>
                <option value="plan">Multi-day plan</option>
                <option value="observance">Observance</option>
              </select>
            </label>
          </div>
          <CalendarAppearancePicker
            event={draft}
            calendars={calendars}
            hasImages={images.length > 0}
            onChange={(display) => {
              update({
                display,
                ...(display === "header" || display === "background"
                  ? { start_time: null, end_time: null }
                  : {}),
              });
            }}
          />
          {canMatchSchedule && (
            <label className="calendar-appearance-scope">
              <input
                type="checkbox"
                checked={matchSchedule}
                onChange={(e) => setMatchSchedule(e.target.checked)}
              />
              <span>
                <span className="block font-semibold">Apply to all {schedule!.label}</span>
                <span className="block text-xs text-muted-foreground">
                  Match placement across {schedule!.events.length} entries, including exception
                  weeks. Other entries keep their dates, titles, times, and images.
                </span>
              </span>
            </label>
          )}
          <div className="grid grid-cols-2 gap-3">
            <CalendarDatePicker
              label="Start date"
              value={draft.start_date}
              onChange={(value) =>
                update({
                  start_date: value,
                  end_date: draft.end_date < value ? value : draft.end_date,
                })
              }
            />
            <CalendarDatePicker
              label="End date (inclusive)"
              align="right"
              min={draft.start_date}
              value={draft.end_date}
              onChange={(value) => update({ end_date: value })}
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={!draft.start_time}
              disabled={draft.display === "header" || draft.display === "background"}
              onChange={(e) =>
                update({
                  start_time: e.target.checked ? null : "09:00",
                  end_time: e.target.checked ? null : "10:00",
                })
              }
            />{" "}
            All day / no set time
          </label>
          {draft.start_time !== null && (
            <div className="grid grid-cols-2 gap-3">
              <label className="calendar-field">
                Start time
                <input
                  type="time"
                  required
                  value={draft.start_time}
                  onChange={(e) => update({ start_time: e.target.value })}
                />
              </label>
              <label className="calendar-field">
                End time (optional)
                <input
                  type="time"
                  value={draft.end_time ?? ""}
                  onChange={(e) => update({ end_time: e.target.value || null })}
                />
              </label>
              <p className="col-span-2 text-xs text-muted-foreground">
                Local wall-clock times; these stay at the same local time when clocks change.
              </p>
            </div>
          )}
          {!single && (
            <label className="calendar-field">
              Repeats
              <select
                value={draft.recurrence?.frequency ?? "none"}
                onChange={(e) =>
                  update({
                    recurrence:
                      e.target.value === "none"
                        ? null
                        : {
                            frequency: e.target.value as "daily",
                            interval: 1,
                            until: null,
                            weekdays: [parseISO(draft.start_date).getDay()],
                          },
                  })
                }
              >
                <option value="none">Does not repeat</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
            </label>
          )}
          {draft.recurrence && (
            <div className="rounded-xl border border-border p-3 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="calendar-field">
                  Every
                  <input
                    type="number"
                    min={1}
                    max={365}
                    required
                    value={draft.recurrence.interval}
                    onChange={(e) =>
                      update({
                        recurrence: { ...draft.recurrence!, interval: Number(e.target.value) },
                      })
                    }
                  />
                  <span className="text-xs text-muted-foreground">
                    {draft.recurrence.frequency === "daily"
                      ? "day(s)"
                      : draft.recurrence.frequency === "weekly"
                        ? "week(s)"
                        : draft.recurrence.frequency === "monthly"
                          ? "month(s)"
                          : "year(s)"}
                  </span>
                </label>
                <CalendarDatePicker
                  label="Until (optional)"
                  optional
                  align="right"
                  min={draft.start_date}
                  value={draft.recurrence.until ?? ""}
                  onChange={(value) =>
                    update({
                      recurrence: { ...draft.recurrence!, until: value || null },
                    })
                  }
                />
              </div>
              {draft.recurrence.frequency === "weekly" && (
                <div className="flex flex-wrap gap-2" role="group" aria-label="Repeat weekdays">
                  {[1, 2, 3, 4, 5, 6, 0].map((day) => (
                    <label key={day} className="flex items-center gap-1 text-xs">
                      <input
                        type="checkbox"
                        checked={draft.recurrence!.weekdays.includes(day)}
                        onChange={(e) =>
                          update({
                            recurrence: {
                              ...draft.recurrence!,
                              weekdays: e.target.checked
                                ? [...draft.recurrence!.weekdays, day]
                                : draft.recurrence!.weekdays.filter((d) => d !== day),
                            },
                          })
                        }
                      />
                      {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][day]}
                    </label>
                  ))}
                </div>
              )}
              {["monthly", "yearly"].includes(draft.recurrence.frequency) && (
                <p className="text-xs text-muted-foreground">
                  Dates that don't exist in a month or year are skipped.
                </p>
              )}
            </div>
          )}
          <label className="calendar-field">
            Location
            <input
              value={draft.location}
              onChange={(e) => update({ location: e.target.value })}
              placeholder="Optional"
            />
          </label>
          <label className="calendar-field">
            Event notes
            <textarea
              rows={4}
              value={draft.notes}
              onChange={(e) => update({ notes: e.target.value })}
              placeholder="Details, ideas, links, anything to remember…"
            />
          </label>
          <section aria-label="Posters and images" className="calendar-image-editor">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Posters & photos</h3>
              <span className="text-xs text-muted-foreground">
                {images.length} / {CALENDAR_IMAGE_LIMIT}
              </span>
            </div>
            <p className="mb-3 text-xs text-muted-foreground">
              The cover appears on the calendar across this entry's dates. Open any image for a
              full-size preview. Delete an image below, then save the entry to keep the change.
            </p>
            <div className="calendar-image-gallery">
              {images.map((item, index) => (
                <div key={item.key} className="calendar-image-choice">
                  <div className="calendar-image-choice-preview">
                    {item.image ? (
                      <CalendarPoster image={item.image} linked />
                    ) : (
                      <a
                        href={item.preview}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="calendar-poster-link"
                      >
                        <img
                          src={item.preview}
                          alt={item.file?.name ?? "New poster"}
                          className="calendar-poster"
                        />
                      </a>
                    )}
                  </div>
                  <span
                    className="calendar-image-name"
                    title={item.image?.file_name ?? item.file?.name}
                  >
                    {item.image?.file_name ?? item.file?.name}
                  </span>
                  <div className="calendar-image-choice-actions">
                    {index === 0 ? (
                      <span className="calendar-cover-label">Calendar cover</span>
                    ) : (
                      <button
                        type="button"
                        className="calendar-note-save text-xs"
                        onClick={() =>
                          setImages((current) => [
                            current[index],
                            ...current.filter((_, i) => i !== index),
                          ])
                        }
                      >
                        Make cover
                      </button>
                    )}
                    <button
                      type="button"
                      className="calendar-image-remove"
                      aria-label={`Delete ${item.image?.file_name ?? item.file?.name} from this event`}
                      onClick={() =>
                        setImages((current) => current.filter((image) => image.key !== item.key))
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <label
              htmlFor={fileId}
              className="calendar-image-upload"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                chooseImages(Array.from(e.dataTransfer.files));
              }}
            >
              <ImagePlus className="h-5 w-5" />
              <span>
                Add posters or photos
                <span className="block text-xs font-normal text-muted-foreground">
                  Choose images or drop them here · JPG, PNG, WebP, GIF · up to 10 MB each
                </span>
              </span>
              <input
                id={fileId}
                type="file"
                multiple
                accept={CALENDAR_IMAGE_TYPES.join(",")}
                className="sr-only"
                disabled={busy || images.length >= CALENDAR_IMAGE_LIMIT}
                onChange={(e) => {
                  chooseImages(Array.from(e.target.files ?? []));
                  e.target.value = "";
                }}
              />
            </label>
            <CalendarMediaPicker
              disabled={busy || images.length >= CALENDAR_IMAGE_LIMIT}
              onSelect={(image) => {
                setImages((current) =>
                  current.length < CALENDAR_IMAGE_LIMIT &&
                  !current.some(
                    (choice) =>
                      choice.image &&
                      "source" in choice.image &&
                      choice.image.source === image.source &&
                      choice.image.source_id === image.source_id,
                  )
                    ? [...current, { key: image.id, image }]
                    : current,
                );
              }}
            />
          </section>
          <CalendarColorPicker
            label="Entry color"
            value={calendarEventColors(draft, calendars).entry}
            onChange={(color) => update({ color })}
          />
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span
              aria-hidden="true"
              className="h-7 w-16 shrink-0 rounded border-l-4"
              style={{
                background: calendarEventColors(draft, calendars).entry,
                borderColor: calendarEventColors(draft, calendars).calendar,
              }}
            />
            <span>The stripe follows the calendar; the fill uses your entry color.</span>
            {draft.color && (
              <button
                type="button"
                className="shrink-0 underline"
                onClick={() => update({ color: null })}
              >
                Use calendar color
              </button>
            )}
          </div>
          {draft.source && (
            <div className="rounded-xl bg-muted/60 p-3 text-xs text-muted-foreground">
              <p>Source: {draft.source}</p>
              <label className="mt-2 flex items-center gap-2 text-foreground">
                <input
                  type="checkbox"
                  checked={draft.needs_review}
                  onChange={(e) => update({ needs_review: e.target.checked })}
                />{" "}
                Needs review
              </label>
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {confirmDelete && (
            <div className="rounded-xl border border-destructive/40 p-3 text-sm">
              <p>
                Delete {event.recurrence && !single ? "the entire series" : "this entry"}? This
                can't be undone.
              </p>
              <button
                type="button"
                className="calendar-button mt-2 text-destructive"
                onClick={() => void run(() => onDelete(single))}
              >
                Confirm delete
              </button>
              <button
                type="button"
                className="calendar-button ml-2"
                onClick={() => setConfirmDelete(false)}
              >
                Keep entry
              </button>
            </div>
          )}
          {confirmClose && (
            <div className="rounded-xl border border-border p-3 text-sm">
              <p>You have unsaved event changes.</p>
              <button type="button" className="calendar-button mt-2" onClick={onClose}>
                Discard changes
              </button>
              <button
                type="button"
                className="calendar-button ml-2"
                onClick={() => setConfirmClose(false)}
              >
                Keep editing
              </button>
            </div>
          )}
          <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
            {existing ? (
              <button
                type="button"
                className="calendar-button text-destructive"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="h-4 w-4" /> Delete
              </button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <button type="button" className="calendar-button" onClick={requestClose}>
                Cancel
              </button>
              <button type="submit" className="calendar-button calendar-primary">
                <Check className="h-4 w-4" /> {busy ? uploadLabel || "Saving…" : "Save entry"}
              </button>
            </div>
          </div>
        </fieldset>
      </form>
      <details className="mt-5 border-t border-border pt-4">
        <summary className="cursor-pointer text-sm font-semibold">
          Monthly, weekly & daily notes for this date
        </summary>
        <div className="mt-3">{contextNotes}</div>
      </details>
    </CalendarDialog>
  );
}
