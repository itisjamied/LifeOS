import assert from "node:assert/strict";
import { test } from "node:test";
import { File } from "node:buffer";
import fs from "node:fs/promises";
import ts from "typescript";
if (!globalThis.File) globalThis.File = File;
const encode = (source) => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const compile = (source) =>
  ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
const model = encode(
  compile(
    await fs.readFile(new URL("../src/lib/calendar-model.ts", import.meta.url), "utf8"),
  ).replace('from "date-fns"', `from ${JSON.stringify(import.meta.resolve("date-fns"))}`),
);
let uploads = [],
  removals = [],
  signs = 0,
  events = [],
  failFile = null;
const objects = new Set();
const client = {
  storage: {
    from(bucket) {
      return {
        async createSignedUrl(path) {
          assert.equal(bucket, "calendar-images");
          signs++;
          return {
            data: { signedUrl: `https://private.test/${path}?signature=${signs}` },
            error: null,
          };
        },
        async upload(path, file, options) {
          assert.equal(bucket, "calendar-images");
          uploads.push({ path, file, options });
          if (file.name === failFile) {
            failFile = null;
            return { error: { message: "Temporary upload failure" } };
          }
          if (objects.has(path)) return { error: { message: "The resource already exists" } };
          objects.add(path);
          return { error: null };
        },
        async remove(paths) {
          removals.push(...paths);
          paths.forEach((path) => objects.delete(path));
          return { error: null };
        },
      };
    },
  },
  from(table) {
    assert.equal(table, "calendar_events");
    const conditions = [];
    let patch;
    const query = {
      select() {
        return query;
      },
      eq(key, value) {
        conditions.push([key, value]);
        return query;
      },
      update(value) {
        patch = value;
        return query;
      },
      async single() {
        const event = events.find((row) => conditions.every(([key, value]) => row[key] === value));
        return {
          data: event ? structuredClone(event) : null,
          error: event ? null : new Error("Missing event"),
        };
      },
      then(resolve, reject) {
        try {
          for (const row of events)
            if (conditions.every(([key, value]) => row[key] === value))
              Object.assign(row, structuredClone(patch));
          return Promise.resolve({ error: null }).then(resolve, reject);
        } catch (e) {
          return Promise.reject(e).then(resolve, reject);
        }
      },
    };
    return query;
  },
};
globalThis.__lifeosCalendarImageTestClient = client;
const compiled = compile(
  await fs.readFile(new URL("../src/lib/calendar-images.ts", import.meta.url), "utf8"),
)
  .replace(
    'import { supabase } from "@/integrations/supabase/client";',
    "const supabase=globalThis.__lifeosCalendarImageTestClient;",
  )
  .replace('from "./calendar-model"', `from ${JSON.stringify(model)}`);
const { calendarImageUrl, uploadCalendarImage, importCalendarImages, removeUnusedCalendarImages } =
  await import(encode(compiled));
delete globalThis.__lifeosCalendarImageTestClient;
test("removing library references never deletes private storage objects", async () => {
  removals = [];
  const gif = { id: "gif", source: "giphy", source_id: "gifId", file_name: "GIF" };
  const photo = {
    id: "photo",
    source: "unsplash",
    source_id: "photoId",
    file_name: "Photo",
    url: "https://images.unsplash.com/photo-test",
  };
  await removeUnusedCalendarImages([gif, photo]);
  assert.deepEqual(removals, []);
  await removeUnusedCalendarImages([gif, { id: "local", storage_path: "private-cover" }, photo]);
  assert.deepEqual(removals, ["private-cover"]);
});
const user = "11111111-1111-4111-8111-111111111111",
  eventId = "22222222-2222-4222-8222-222222222222";

test("poster uploads use private owner paths and never overwrite an existing file", async () => {
  uploads = [];
  const file = new File(["image bytes"], "festival.png", { type: "image/png" });
  const image = await uploadCalendarImage(user, eventId, file);
  assert.ok(image.storage_path.startsWith(`${user}/${eventId}/`));
  assert.ok(image.storage_path.endsWith(".png"));
  assert.equal(image.file_name, "festival.png");
  assert.equal(image.file_size, file.size);
  assert.deepEqual(uploads[0].options, { contentType: "image/png", upsert: false });
});
test("unsupported or oversized files are rejected before any upload", async () => {
  uploads = [];
  await assert.rejects(
    uploadCalendarImage(
      user,
      eventId,
      new File(["<svg/>"], "script.svg", { type: "image/svg+xml" }),
    ),
  );
  assert.equal(uploads.length, 0);
});
test("shared poster previews reuse signed URLs and can request a fresh URL", async () => {
  signs = 0;
  const path = `${user}/${eventId}/preview.png`;
  const [a, b] = await Promise.all([calendarImageUrl(path), calendarImageUrl(path)]);
  assert.equal(a, b);
  assert.equal(signs, 1);
  assert.notEqual(await calendarImageUrl(path, true), a);
  assert.equal(signs, 2);
});
test("a partial image import resumes without duplicating completed posters or replacing the cover", async () => {
  uploads = [];
  removals = [];
  const source = "image test";
  const custom = { id: "custom", storage_path: "custom-cover" };
  events = [{ id: eventId, user_id: user, source, import_key: "festival", images: [custom] }];
  const assets = [1, 2].map((n) => ({
    id: `33333333-3333-4333-8333-${String(n).padStart(12, "0")}`,
    event_key: "festival",
    file_name: `poster-${n}.png`,
    mime_type: "image/png",
    data_base64: Buffer.from("image bytes").toString("base64"),
  }));
  const payload = {
    version: 1,
    source,
    calendars: [],
    events: [],
    notes: [],
    image_assets: assets,
  };
  failFile = "poster-2.png";
  await assert.rejects(importCalendarImages(payload, user));
  assert.equal(events[0].images.length, 2);
  assert.equal(events[0].images[0].id, "custom");
  assert.equal(await importCalendarImages(payload, user), 1);
  assert.equal(events[0].images.length, 3);
  assert.equal(events[0].images[0].id, "custom");
  assert.equal(await importCalendarImages(payload, user), 0);
  assert.equal(uploads.filter((call) => call.file.name === "poster-1.png").length, 1);
});
