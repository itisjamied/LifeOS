import { useEffect, useState, type RefObject } from "react";
import { visibleCalendarDate } from "./calendar-visible-period";

export function useCalendarVisibleDate({
  root,
  enabled,
  contextKey,
  notesOpen,
}: {
  root: RefObject<HTMLDivElement | null>;
  enabled: boolean;
  contextKey: string;
  notesOpen: boolean;
}) {
  const [visible, setVisible] = useState<{ key: string; date: string } | null>(null);
  useEffect(() => {
    const board = root.current;
    if (!enabled || !board) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      // Keyboard panning and note scrolling must not replace the note being typed.
      if (
        document.activeElement?.matches(
          "#calendar-mobile-notes input, #calendar-mobile-notes textarea",
        )
      )
        return;
      let bottom = window.innerHeight;
      const sheet = document.getElementById("calendar-mobile-notes");
      if (sheet && notesOpen) bottom = Math.min(bottom, sheet.getBoundingClientRect().top);
      else {
        const nav = document.querySelector("nav")?.getBoundingClientRect();
        if (nav && nav.height > 0) bottom = Math.min(bottom, nav.top);
      }
      const periods = Array.from(
        board.querySelectorAll<HTMLElement>("[data-calendar-context-date]"),
      ).map((element) => {
        const rect = element.getBoundingClientRect();
        return { date: element.dataset.calendarContextDate!, top: rect.top, bottom: rect.bottom };
      });
      const date = visibleCalendarDate(periods, Math.max(1, bottom));
      if (date)
        setVisible((current) =>
          current?.key === contextKey && current.date === date
            ? current
            : { key: contextKey, date },
        );
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    const resumeCalendar = (event: PointerEvent) => {
      const field = document.activeElement;
      if (!(event.target instanceof Node) || sheetContains(event.target)) return;
      if (
        field instanceof HTMLElement &&
        field.matches("#calendar-mobile-notes input, #calendar-mobile-notes textarea")
      )
        field.blur();
      schedule();
    };
    const sheetContains = (target: Node) =>
      document.getElementById("calendar-mobile-notes")?.contains(target);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("resize", schedule);
    document.addEventListener("focusout", schedule);
    document.addEventListener("pointerdown", resumeCalendar, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    observer?.observe(board);
    schedule();
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
      document.removeEventListener("focusout", schedule);
      document.removeEventListener("pointerdown", resumeCalendar);
      observer?.disconnect();
    };
  }, [root, enabled, contextKey, notesOpen]);
  return enabled && visible?.key === contextKey ? visible.date : null;
}
