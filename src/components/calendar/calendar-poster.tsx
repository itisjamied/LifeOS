import { useEffect, useState } from "react";
import { Image as ImageIcon } from "lucide-react";
import { calendarImageUrl } from "@/lib/calendar-images";
import { resolveGiphy } from "@/lib/calendar-media-library";
import type { CalendarImage } from "@/lib/calendar-model";

export function CalendarPoster({
  image,
  className = "",
  linked = false,
  showCredit = true,
}: {
  image: CalendarImage;
  className?: string;
  linked?: boolean;
  showCredit?: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setUrl(null);
    setFailed(false);
    const refresh = async () => {
      try {
        const next =
          "storage_path" in image
            ? await calendarImageUrl(image.storage_path, retry > 0)
            : image.source === "unsplash"
              ? image.url
              : await resolveGiphy(image.source_id, controller.signal);
        if (!cancelled) {
          setUrl(next);
          setFailed(false);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    };
    void refresh();
    const timer =
      "storage_path" in image
        ? window.setInterval(() => void refresh(), 45 * 60 * 1000 + 1000)
        : null;
    return () => {
      cancelled = true;
      controller.abort();
      if (timer) window.clearInterval(timer);
    };
  }, [image, retry]);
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
  const content = linked ? (
    <a
      href={
        "source" in image
          ? image.source === "giphy"
            ? `https://giphy.com/gifs/${image.source_id}`
            : image.page_url
          : url
      }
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
  if (!("source" in image) || !showCredit) return content;
  return (
    <span className="calendar-library-poster">
      {content}
      <CalendarMediaCredit image={image} />
    </span>
  );
}

export function CalendarMediaCredit({ image }: { image: CalendarImage }) {
  if (!("source" in image)) return null;
  return (
    <span className="calendar-library-credit">
      {image.source === "giphy" ? (
        <a
          href={`https://giphy.com/gifs/${image.source_id}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <img
            src="/powered-by-giphy.png"
            alt="Powered by GIPHY"
            className="calendar-giphy-credit"
          />
        </a>
      ) : (
        <>
          Photo by{" "}
          <a href={image.author_url} target="_blank" rel="noopener noreferrer">
            {image.author}
          </a>{" "}
          on{" "}
          <a href={image.page_url} target="_blank" rel="noopener noreferrer">
            Unsplash
          </a>
        </>
      )}
    </span>
  );
}
