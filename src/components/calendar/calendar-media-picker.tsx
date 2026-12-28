import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import {
  searchGiphy,
  searchPhotos,
  selectLibraryImage,
  type MediaSearchResult,
} from "@/lib/calendar-media-library";
import type { LibraryCalendarImage } from "@/lib/calendar-model";

export function CalendarMediaPicker({
  disabled,
  onSelect,
}: {
  disabled: boolean;
  onSelect: (image: LibraryCalendarImage) => void;
}) {
  const [provider, setProvider] = useState<"giphy" | "unsplash" | null>(null);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [results, setResults] = useState<MediaSearchResult[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selecting, setSelecting] = useState<string | null>(null);
  const [error, setError] = useState("");
  const alive = useRef(true);
  const generation = useRef(0);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    const current = ++generation.current;
    if (!provider) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setResults([]);
    void (provider === "giphy" ? searchGiphy : searchPhotos)(search, page, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted && current === generation.current) {
          setResults(data.results);
          setHasMore(data.hasMore);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setError(error instanceof Error ? error.message : "Couldn’t load images.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [provider, search, page, revision]);
  const runSearch = () => {
    setPage(1);
    setSearch(query.trim());
    setRevision((value) => value + 1);
  };
  const choose = async (result: MediaSearchResult) => {
    if (disabled || selecting) return;
    const current = generation.current;
    setSelecting(result.image.id);
    setError("");
    try {
      await selectLibraryImage(result.image);
      if (alive.current && current === generation.current) onSelect(result.image);
    } catch (error) {
      if (alive.current)
        setError(error instanceof Error ? error.message : "Couldn’t add this image.");
    } finally {
      if (alive.current) setSelecting(null);
    }
  };
  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Search image libraries">
        {(["giphy", "unsplash"] as const).map((source) => (
          <button
            key={source}
            type="button"
            className="calendar-button"
            disabled={disabled || !!selecting}
            aria-pressed={provider === source}
            onClick={() => {
              setProvider(source);
              setQuery("");
              setSearch("");
              setPage(1);
              setResults([]);
              setRevision((value) => value + 1);
            }}
          >
            <Search className="h-4 w-4" />
            {source === "giphy" ? "Search GIFs" : "Search photos"}
          </button>
        ))}
      </div>
      {provider && (
        <div
          className="calendar-media-browser"
          aria-label={provider === "giphy" ? "GIPHY GIF search" : "Unsplash photo search"}
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="text-sm font-semibold">
              {provider === "giphy" ? "GIFs from GIPHY" : "Photos from Unsplash"}
            </span>
            <button
              type="button"
              className="icon-button"
              aria-label="Close image search"
              disabled={!!selecting}
              onClick={() => setProvider(null)}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="calendar-media-search">
            <input
              aria-label={provider === "giphy" ? "Search GIPHY" : "Search Unsplash"}
              value={query}
              maxLength={100}
              placeholder={provider === "giphy" ? "Search GIFs…" : "Search photos…"}
              disabled={disabled || !!selecting}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  event.stopPropagation();
                  runSearch();
                }
              }}
            />
            <button
              type="button"
              className="calendar-button"
              disabled={disabled || loading || !!selecting}
              onClick={runSearch}
            >
              Search
            </button>
          </div>
          <p className="my-2 text-xs text-muted-foreground" role="status">
            {loading
              ? "Searching…"
              : selecting
                ? "Adding image…"
                : results.length
                  ? "Choose an image to add to your event."
                  : error
                    ? ""
                    : "No results. Try another search."}
          </p>
          {error && (
            <p role="alert" className="my-3 text-sm text-muted-foreground">
              {error}
            </p>
          )}
          <div className="calendar-media-results" aria-busy={loading}>
            {results.map((result) => (
              <div key={result.image.source_id}>
                <button
                  type="button"
                  className="calendar-media-result"
                  disabled={disabled || !!selecting}
                  aria-label={`Add ${result.image.file_name}`}
                  onClick={() => void choose(result)}
                >
                  <img src={result.preview} alt={result.image.file_name} loading="lazy" />
                </button>
                {result.image.source === "unsplash" && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Photo by{" "}
                    <a
                      href={result.image.author_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline"
                    >
                      {result.image.author}
                    </a>{" "}
                    on{" "}
                    <a
                      href={result.image.page_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline"
                    >
                      Unsplash
                    </a>
                  </p>
                )}
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              className="calendar-button"
              disabled={page === 1 || loading || !!selecting}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </button>
            <span className="text-xs text-muted-foreground">Page {page}</span>
            <button
              type="button"
              className="calendar-button"
              disabled={!hasMore || loading || !!selecting}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
          {provider === "giphy" && (
            <a href="https://giphy.com" target="_blank" rel="noopener noreferrer">
              <img src="/powered-by-giphy.png" alt="Powered by GIPHY" className="mt-3 h-6 w-auto" />
            </a>
          )}
        </div>
      )}
    </div>
  );
}
