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
  const closeButton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const wasOpen = useRef(false);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const restoreFocus = wasOpen.current;
    wasOpen.current = open;
    if (!open) {
      if (restoreFocus) trigger.current?.focus({ preventScroll: true });
      return;
    }
    closeButton.current?.focus({ preventScroll: true });
    const escape = (event: KeyboardEvent) => {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        (!panel.current?.contains(document.activeElement) &&
          document.activeElement !== trigger.current)
      )
        return;
      close.current();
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
        data-open={open}
        inert={open}
        disabled={disabled}
        aria-label={open ? "Close calendar notes" : "Open calendar notes"}
        aria-expanded={open}
        aria-controls="calendar-mobile-notes"
        onClick={onToggle}
      >
        <NotebookPen className="h-4 w-4" />
        <span>Notes</span>
      </button>
      <section
        ref={panel}
        id="calendar-mobile-notes"
        className="calendar-notes-sheet"
        data-open={open}
        inert={!open}
        aria-hidden={!open}
        aria-labelledby="calendar-mobile-notes-title"
      >
        <header className="calendar-notes-sheet-header">
          <h2 id="calendar-mobile-notes-title">
            <NotebookPen className="h-4 w-4" /> Notes
          </h2>
          <button
            ref={closeButton}
            type="button"
            className="icon-button"
            aria-label="Close calendar notes"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="calendar-notes-sheet-body">{children}</div>
      </section>
    </>,
    document.body,
  );
}
