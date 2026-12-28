import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { NotebookPen, X } from "lucide-react";

// Non-modal: the visible calendar stays scrollable and interactive above the panel.
export function CalendarNotesDrawer({
  open,
  disabled,
  onToggle,
  onClose,
  children,
}: {
  open: boolean;
  disabled: boolean;
  onToggle: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        (!panel.current?.contains(document.activeElement) &&
          document.activeElement !== trigger.current)
      )
        return;
      close.current();
      trigger.current?.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [open]);
  return createPortal(
    <>
      <button
        ref={trigger}
        type="button"
        className="calendar-notes-edge-tab"
        disabled={disabled}
        aria-label={open ? "Close calendar notes" : "Open calendar notes"}
        aria-expanded={open}
        aria-controls="calendar-mobile-notes"
        onClick={onToggle}
      >
        <NotebookPen className="h-4 w-4" />
        <span>Notes</span>
      </button>
      {open && (
        <section
          ref={panel}
          id="calendar-mobile-notes"
          className="calendar-notes-sheet"
          aria-labelledby="calendar-mobile-notes-title"
        >
          <header className="calendar-notes-sheet-header">
            <h2 id="calendar-mobile-notes-title">
              <NotebookPen className="h-4 w-4" /> Notes
            </h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Close calendar notes"
              onClick={() => {
                onClose();
                trigger.current?.focus({ preventScroll: true });
              }}
            >
              <X className="h-4 w-4" />
            </button>
          </header>
          <div className="calendar-notes-sheet-body">{children}</div>
        </section>
      )}
    </>,
    document.body,
  );
}
