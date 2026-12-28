import { useEffect, useId, useRef, useState } from "react";
import { format, parseISO } from "date-fns";
import { Camera, ImagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { CalendarDialog } from "./calendar-dialog";
import { DailyPhotoImage } from "./daily-photo-image";
import { DAILY_PHOTO_TYPES, validateDailyPhoto, type DailyPhoto } from "@/lib/daily-photo-model";
import { dailyPhotoError, saveDailyPhoto, removeDailyPhoto } from "@/lib/daily-photo-data";

export function DailyPhotoDialog({
  date,
  photo,
  userId,
  onClose,
  onSaved,
}: {
  date: string;
  photo?: DailyPhoto;
  userId: string;
  onClose: () => void;
  onSaved: (photo: DailyPhoto | null) => void;
}) {
  const id = useId();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState(photo?.caption ?? "");
  const [removed, setRemoved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmClose, setConfirmClose] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const dirty = !!file || (removed && !!photo) || caption !== (photo?.caption ?? "");
  const hasPhoto = !removed && (!!file || !!photo);
  const choose = (next?: File) => {
    if (!next || busy) return;
    const message = validateDailyPhoto(next);
    if (message) {
      setError(message);
      return;
    }
    setFile(next);
    setRemoved(false);
    setError("");
    setConfirmClose(false);
  };
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      if (removed && photo) {
        const result = await removeDailyPhoto(photo);
        if (!alive.current) return;
        onSaved(null);
        if (result.cleanupPending)
          toast.info("Photo removed. The old file couldn’t be cleaned up yet.");
        else toast.success("Photo removed");
      } else {
        const result = await saveDailyPhoto({ userId, date, file, caption, previous: photo });
        if (!alive.current) return;
        onSaved(result.photo);
        if (result.cleanupPending)
          toast.info("Photo saved. The old file couldn’t be cleaned up yet.");
        else toast.success("Photo saved");
      }
      onClose();
    } catch (error) {
      if (alive.current) setError(dailyPhotoError(error));
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  return (
    <CalendarDialog
      title={format(parseISO(date), "EEEE, MMMM d, yyyy")}
      onClose={() => (dirty ? setConfirmClose(true) : onClose())}
      busy={busy}
      wide
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={busy} className="space-y-4">
          <p className="text-sm text-muted-foreground">Your photo for the day</p>
          <div className="daily-photo-preview">
            {hasPhoto ? (
              preview && file ? (
                <img src={preview} alt="Selected photo for this day" />
              ) : photo ? (
                <DailyPhotoImage key={photo.storage_path} photo={photo} eager contain />
              ) : (
                <Camera className="h-8 w-8" />
              )
            ) : (
              <div className="daily-photo-empty">
                <Camera className="h-9 w-9" />
                <p>
                  {removed
                    ? "Photo will be removed when you save."
                    : "A little moment worth keeping."}
                </p>
              </div>
            )}
          </div>
          <div className="daily-photo-actions">
            <label className="calendar-button" htmlFor={`${id}-upload`}>
              <ImagePlus className="h-4 w-4" />
              {hasPhoto ? "Replace photo" : "Upload photo"}
              <input
                id={`${id}-upload`}
                className="sr-only"
                type="file"
                accept={DAILY_PHOTO_TYPES.join(",")}
                onChange={(event) => {
                  choose(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </label>
            <label className="calendar-button" htmlFor={`${id}-camera`}>
              <Camera className="h-4 w-4" />
              Take photo
              <input
                id={`${id}-camera`}
                className="sr-only"
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(event) => {
                  choose(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </label>
            {hasPhoto && (
              <button
                type="button"
                className="calendar-button text-destructive"
                onClick={() => {
                  setFile(null);
                  setRemoved(true);
                  setError("");
                }}
              >
                <Trash2 className="h-4 w-4" />
                Delete photo
              </button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            One photo per day · JPG, PNG, WebP or GIF · up to 10 MB. Camera capture is available on
            supported phones; other devices open the file chooser.
          </p>
          {hasPhoto && (
            <label className="calendar-field">
              A note for this day (optional)
              <textarea
                rows={2}
                maxLength={1000}
                value={caption}
                onChange={(event) => setCaption(event.target.value)}
                placeholder="What do you want to remember?"
              />
            </label>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {confirmClose && (
            <div className="rounded-xl border border-border p-3 text-sm">
              <p>Discard your unsaved photo changes?</p>
              <div className="mt-2 flex gap-2">
                <button type="button" className="calendar-button" onClick={onClose}>
                  Discard changes
                </button>
                <button
                  type="button"
                  className="calendar-button"
                  onClick={() => setConfirmClose(false)}
                >
                  Keep editing
                </button>
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <button
              type="button"
              className="calendar-button"
              onClick={() => (dirty ? setConfirmClose(true) : onClose())}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="calendar-button calendar-primary"
              disabled={!dirty || (!hasPhoto && !photo)}
            >
              {busy ? "Saving…" : removed ? "Save removal" : "Save photo"}
            </button>
          </div>
        </fieldset>
      </form>
    </CalendarDialog>
  );
}
