import { supabase } from "@/integrations/supabase/client";
import type { LibraryCalendarImage } from "./calendar-model";

export type MediaSearchResult = { image: LibraryCalendarImage; preview: string };
export type MediaSearchPage = { results: MediaSearchResult[]; hasMore: boolean };

export function safeMediaUrl(value: unknown, provider: "giphy" | "unsplash") {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    const allowed =
      provider === "giphy"
        ? /^(media\d*|i)\.giphy\.com$/.test(url.hostname)
        : url.hostname === "images.unsplash.com";
    return url.protocol === "https:" && !url.username && !url.password && allowed ? value : null;
  } catch {
    return null;
  }
}

const giphyKey = () => import.meta.env.VITE_GIPHY_API_KEY as string | undefined;
async function giphyRequest(path: string, params: Record<string, string>, signal?: AbortSignal) {
  const key = giphyKey();
  if (!key) throw new Error("GIF search isn’t available yet. You can still upload a GIF.");
  const url = new URL(`https://api.giphy.com/v1/gifs/${path}`);
  url.search = new URLSearchParams({ ...params, api_key: key, rating: "pg" }).toString();
  const response = await fetch(url, { signal, cache: "no-store" });
  if (!response.ok)
    throw new Error(
      response.status === 429
        ? "GIPHY is busy. Try again in a little while."
        : "Couldn’t load GIFs. Try again.",
    );
  return response.json();
}

export async function searchGiphy(
  query: string,
  page: number,
  signal?: AbortSignal,
): Promise<MediaSearchPage> {
  const result = await giphyRequest(
    query ? "search" : "trending",
    {
      ...(query ? { q: query } : {}),
      limit: "12",
      offset: String((page - 1) * 12),
    },
    signal,
  );
  const results = (
    result.data as { id: string; title: string; images: { fixed_width: { url: string } } }[]
  ).map((gif) => {
    const preview = safeMediaUrl(gif.images?.fixed_width?.url, "giphy");
    if (!preview || !/^[a-zA-Z0-9_-]{1,100}$/.test(gif.id))
      throw new Error("GIPHY returned an unavailable result. Please try again.");
    return {
      image: {
        id: crypto.randomUUID(),
        source: "giphy" as const,
        source_id: gif.id,
        file_name: (gif.title || "GIPHY GIF").slice(0, 255),
      },
      preview,
    };
  });
  return {
    results,
    hasMore: result.pagination.offset + result.pagination.count < result.pagination.total_count,
  };
}

export async function resolveGiphy(id: string, signal?: AbortSignal) {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) throw new Error("Invalid GIF.");
  const result = await giphyRequest(encodeURIComponent(id), {}, signal);
  const url = safeMediaUrl(
    result.data?.images?.downsized?.url ?? result.data?.images?.original?.url,
    "giphy",
  );
  if (!url) throw new Error("This GIF is no longer available.");
  return url;
}

async function photoRequest(params: URLSearchParams, signal?: AbortSignal) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("Sign in to search photos.");
  const response = await fetch(`/api/calendar-photos?${params}`, {
    signal,
    cache: "no-store",
    headers: { Authorization: `Bearer ${data.session.access_token}` },
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Couldn’t load photos. Try again.");
  return result;
}
export async function searchPhotos(
  query: string,
  page: number,
  signal?: AbortSignal,
): Promise<MediaSearchPage> {
  return photoRequest(new URLSearchParams({ q: query, page: String(page) }), signal);
}
export async function selectLibraryImage(image: LibraryCalendarImage) {
  if (image.source === "unsplash")
    await photoRequest(new URLSearchParams({ download: image.source_id }));
}
