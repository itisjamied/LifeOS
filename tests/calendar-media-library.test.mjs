import assert from "node:assert/strict";
import { test, after } from "node:test";
import fs from "node:fs/promises";
import ts from "typescript";
const compile = async (path) =>
  ts.transpileModule(await fs.readFile(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
const moduleUrl = (source) =>
  `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const library = (await compile("../src/lib/calendar-media-library.ts"))
  .replace(
    'import { supabase } from "@/integrations/supabase/client";',
    'const supabase = { auth: { getSession: async () => ({ data: { session: { access_token: "user-session" } } }) } };',
  )
  .replace("import.meta.env.VITE_GIPHY_API_KEY", '"giphy-test-key"');
const { safeMediaUrl, searchGiphy, resolveGiphy, selectLibraryImage } = await import(
  moduleUrl(library)
);
const { handleCalendarPhotos } = await import(
  moduleUrl(await compile("../src/server/calendar-photos.ts"))
);
const originalFetch = globalThis.fetch;
after(() => {
  globalThis.fetch = originalFetch;
});

test("media URLs are HTTPS and restricted to each provider's CDN", () => {
  assert.equal(
    safeMediaUrl("https://media1.giphy.com/media/id/giphy.gif?x=1", "giphy"),
    "https://media1.giphy.com/media/id/giphy.gif?x=1",
  );
  assert.equal(
    safeMediaUrl("https://images.unsplash.com/photo-1?ixid=keep", "unsplash"),
    "https://images.unsplash.com/photo-1?ixid=keep",
  );
  for (const url of [
    "javascript:alert(1)",
    "http://images.unsplash.com/photo",
    "https://images.unsplash.com.evil.test/photo",
    "https://user:password@images.unsplash.com/photo",
    "https://localhost/photo",
  ])
    assert.equal(safeMediaUrl(url, "unsplash"), null);
});
test("GIPHY requests go directly to the API and only stable GIF IDs are persisted", async () => {
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: new URL(url), options });
    return Response.json({
      data: ["first", "second"].map((id) => ({
        id,
        title: id,
        images: { fixed_width: { url: `https://media.giphy.com/media/${id}/giphy.gif` } },
      })),
      pagination: { offset: 12, count: 2, total_count: 14 },
    });
  };
  const result = await searchGiphy("party & cake", 2);
  assert.equal(requests[0].url.origin, "https://api.giphy.com");
  assert.equal(requests[0].url.searchParams.get("q"), "party & cake");
  assert.equal(requests[0].url.searchParams.get("offset"), "12");
  assert.equal(requests[0].options.cache, "no-store");
  assert.deepEqual(
    result.results.map((result) => result.image.source_id),
    ["first", "second"],
  );
  assert.equal(result.hasMore, false);
  assert.equal(JSON.stringify(result.results[0].image).includes("https://"), false);
  await searchGiphy("", 1);
  assert.equal(requests[1].url.pathname, "/v1/gifs/trending");
});
test("saved GIFs resolve their current media URL and handle removal or quota failures", async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json({
      data: {
        images: { downsized: { url: "https://media.giphy.com/media/id/current.gif?keep=params" } },
      },
    });
  };
  assert.equal(
    await resolveGiphy("id"),
    "https://media.giphy.com/media/id/current.gif?keep=params",
  );
  await resolveGiphy("id");
  assert.equal(calls, 2);
  globalThis.fetch = async () => Response.json({ data: {} });
  await assert.rejects(resolveGiphy("id"), /no longer available/);
  globalThis.fetch = async () => new Response("", { status: 429 });
  await assert.rejects(searchGiphy("cake", 1), /busy/);
});
test("selecting a photo records its use without downloading a copy", async () => {
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "/api/calendar-photos?download=photo-id");
    assert.equal(options.headers.Authorization, "Bearer user-session");
    return Response.json({ ok: true });
  };
  await selectLibraryImage({ source: "unsplash", source_id: "photo-id" });
});
const request = (query = "q=flowers", token = "session") =>
  new Request(`https://lifeos.test/api/calendar-photos?${query}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
const authorize = async (token) => token === "session";
const photo = {
  id: "photo-id",
  alt_description: "Flowers",
  urls: {
    small: "https://images.unsplash.com/photo-id?w=200&ixid=keep",
    regular: "https://images.unsplash.com/photo-id?w=1000&ixid=keep",
  },
  links: { html: "https://unsplash.com/photos/photo-id" },
  user: { name: "Photographer", links: { html: "https://unsplash.com/@photographer" } },
};
test("photo endpoints require authentication and keep the access key on the server", async () => {
  const fetcher = async (url, options) => {
    assert.equal(new URL(url).origin, "https://api.unsplash.com");
    assert.equal(options.headers.Authorization, "Client-ID secret-access-key");
    return Response.json({ results: [photo], total_pages: 2 });
  };
  const dependencies = { accessKey: "secret-access-key", authorize, fetcher };
  assert.equal((await handleCalendarPhotos(request("", ""), dependencies)).status, 401);
  assert.equal((await handleCalendarPhotos(request("", "invalid"), dependencies)).status, 401);
  assert.equal((await handleCalendarPhotos(request(), { authorize })).status, 503);
  const response = await handleCalendarPhotos(request(), dependencies);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  const body = await response.json();
  assert.equal(body.results[0].image.url, photo.urls.regular);
  assert.match(body.results[0].image.author_url, /utm_source=lifeos/);
  assert.match(body.results[0].image.page_url, /utm_medium=referral/);
  assert.equal(JSON.stringify(body).includes("secret-access-key"), false);
});
test("photo tracking accepts IDs, cannot fetch arbitrary URLs, and fails clearly", async () => {
  let calls = 0;
  const dependencies = {
    accessKey: "key",
    authorize,
    fetcher: async (url) => {
      calls++;
      assert.equal(String(url), "https://api.unsplash.com/photos/photo-id/download");
      return Response.json({ url: "not persisted" });
    },
  };
  assert.equal(
    (await handleCalendarPhotos(request("download=https://evil.test"), dependencies)).status,
    400,
  );
  assert.equal((await handleCalendarPhotos(request("page=9999"), dependencies)).status, 400);
  assert.equal(calls, 0);
  assert.deepEqual(
    await (await handleCalendarPhotos(request("download=photo-id"), dependencies)).json(),
    { ok: true },
  );
  const busy = await handleCalendarPhotos(request(), {
    ...dependencies,
    fetcher: async () => new Response("", { status: 429 }),
  });
  assert.equal(busy.status, 502);
  assert.match((await busy.json()).error, /busy/);
  const unsafe = await handleCalendarPhotos(request(), {
    ...dependencies,
    fetcher: async () =>
      Response.json({
        results: [
          { ...photo, urls: { small: "https://evil.test/image", regular: photo.urls.regular } },
        ],
        total_pages: 1,
      }),
  });
  assert.equal(unsafe.status, 502);
});
