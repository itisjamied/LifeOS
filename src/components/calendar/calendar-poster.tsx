import { useEffect, useState } from "react";
import { Image as ImageIcon } from "lucide-react";
import { calendarImageUrl } from "@/lib/calendar-images";
import type { CalendarImage } from "@/lib/calendar-model";

export function CalendarPoster({
  image,
  className = "",
  linked = false,
}: {
  image: CalendarImage;
  className?: string;
  linked?: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setUrl(null);
    setFailed(false);
    const refresh = async () => {
      try {
        const next = await calendarImageUrl(image.storage_path, retry > 0);
        if (!cancelled) {
          setUrl(next);
          setFailed(false);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 45 * 60 * 1000 + 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [image.storage_path, retry]);
  if (!url || failed)
    return (
      <span
        className={`calendar-poster-placeholder ${className}`}
        role="img"
        aria-label={
          failed ? `Preview unavailable: ${image.file_name}` : `Loading ${image.file_name}`
        }
      >
        <ImageIcon className="h-5 w-5" />
        <span>{failed ? "Preview unavailable" : "Loading image…"}</span>
        {linked && failed && (
          <button
            type="button"
            onClick={() => setRetry((value) => value + 1)}
            className="underline"
          >
            Retry preview
          </button>
        )}
      </span>
    );
  const img = (
    <img
      className={`calendar-poster ${className}`}
      src={url}
      alt={image.file_name}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
  return linked ? (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="calendar-poster-link"
      title={`Open full image: ${image.file_name}`}
    >
      {img}
    </a>
  ) : (
    img
  );
}
