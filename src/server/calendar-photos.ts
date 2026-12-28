type Photo = {
  id: string;
  alt_description: string | null;
  urls: { small: string; regular: string };
  links: { html: string };
  user: { name: string; links: { html: string } };
};
type Dependencies = {
  accessKey?: string;
  authorize: (token: string) => Promise<boolean>;
  fetcher?: typeof fetch;
};
export async function handleCalendarPhotos(
  request: Request,
  { accessKey, authorize, fetcher = fetch }: Dependencies,
) {
  const json = (body: unknown, status = 200) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  try {
    const token = request.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1];
    if (!token || !(await authorize(token)))
      return json({ error: "Sign in to search photos." }, 401);
    if (!accessKey)
      return json(
        { error: "Photo search isn’t available yet. You can still upload a photo." },
        503,
      );
    const params = new URL(request.url).searchParams;
    const download = params.get("download");
    const query = params.get("q") ?? "";
    const page = Number(params.get("page") ?? 1);
    if (
      (download && !/^[\w-]{1,100}$/.test(download)) ||
      query.length > 100 ||
      !Number.isInteger(page) ||
      page < 1 ||
      page > 50
    )
      return json({ error: "Choose a shorter search or a valid page." }, 400);
    const url = new URL(
      download
        ? `https://api.unsplash.com/photos/${encodeURIComponent(download)}/download`
        : query
          ? "https://api.unsplash.com/search/photos"
          : "https://api.unsplash.com/photos",
    );
    if (!download)
      url.search = new URLSearchParams({
        ...(query ? { query, content_filter: "high" } : {}),
        per_page: "12",
        page: String(page),
      }).toString();
    const response = await fetcher(url, {
      headers: { Authorization: `Client-ID ${accessKey}`, "Accept-Version": "v1" },
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
      redirect: "error",
    });
    if (!response.ok)
      return json(
        {
          error:
            response.status === 429 || response.status === 403
              ? "Photo search is busy. Try again in a little while."
              : "Couldn’t load photos. Try again.",
        },
        502,
      );
    if (download) return json({ ok: true });
    const data = await response.json();
    const photos: Photo[] = query ? data.results : data;
    const referral = (link: string) => {
      const url = new URL(link);
      if (url.protocol !== "https:" || url.hostname !== "unsplash.com")
        throw new Error("Invalid photo link");
      url.searchParams.set("utm_source", "lifeos");
      url.searchParams.set("utm_medium", "referral");
      return url.toString();
    };
    const media = (link: string) => {
      const url = new URL(link);
      if (url.protocol !== "https:" || url.hostname !== "images.unsplash.com")
        throw new Error("Invalid photo image");
      return link;
    };
    return json({
      results: photos.map((photo) => ({
        preview: media(photo.urls.small),
        image: {
          id: crypto.randomUUID(),
          source: "unsplash",
          source_id: photo.id,
          file_name: (photo.alt_description || "Unsplash photo").slice(0, 255),
          url: media(photo.urls.regular),
          author: photo.user.name.slice(0, 255),
          author_url: referral(photo.user.links.html),
          page_url: referral(photo.links.html),
        },
      })),
      hasMore: query ? page < Math.min(data.total_pages, 50) : photos.length === 12 && page < 50,
    });
  } catch {
    return json({ error: "Couldn’t reach the photo library. Please try again." }, 502);
  }
}
