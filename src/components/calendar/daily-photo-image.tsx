import { useEffect, useRef, useState } from "react";
import { Camera, ImageOff } from "lucide-react";
import { dailyPhotoUrl } from "@/lib/daily-photo-data";
import type { DailyPhoto } from "@/lib/daily-photo-model";

export function DailyPhotoImage({
  photo,
  eager = false,
  contain = false,
}: {
  photo: DailyPhoto;
  eager?: boolean;
  contain?: boolean;
}) {
  const root = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(eager);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (eager || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px" },
    );
    if (root.current) observer.observe(root.current);
    return () => observer.disconnect();
  }, [eager]);
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setUrl(null);
    setFailed(false);
    const refresh = async (force = false) => {
      try {
        const next = await dailyPhotoUrl(photo.storage_path, force);
        if (!cancelled) {
          setUrl(next);
          setFailed(false);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    };
    void refresh(eager || retry > 0);
    const timer = window.setInterval(() => void refresh(true), 45 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [photo.storage_path, visible, eager, retry]);
  return (
    <span ref={root} className="daily-photo-image" data-contain={contain}>
      {url && !failed ? (
        <img
          src={url}
          alt={photo.caption || photo.file_name}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : failed ? (
        <span className="daily-photo-image-status">
          <ImageOff className="h-5 w-5" />
          {eager ? (
            <button
              type="button"
              className="underline"
              onClick={() => setRetry((value) => value + 1)}
            >
              Retry preview
            </button>
          ) : (
            <span>Open to retry</span>
          )}
        </span>
      ) : (
        <Camera className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
      )}
    </span>
  );
}
