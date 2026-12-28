import assert from "node:assert/strict";
import { test } from "node:test";
import { File } from "node:buffer";
import fs from "node:fs/promises";
import ts from "typescript";
if (!globalThis.File) globalThis.File = File;
const encode = (source) => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const compile = async (path) =>
  ts.transpileModule(await fs.readFile(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
const model = encode(
  (await compile("../src/lib/daily-photo-model.ts")).replace(
    'from "date-fns"',
    `from ${JSON.stringify(import.meta.resolve("date-fns"))}`,
  ),
);
const { photoYearWeeks, photoMonthDays, photoDateKey, validateDailyPhoto } = await import(model);
let rows = [],
  uploads = [],
  removed = [],
  signs = 0,
  failSave = false,
  failUpload = false,
  failCleanup = false;
const client = {
  storage: {
    from(bucket) {
      assert.equal(bucket, "daily-photos");
      return {
        async upload(path, file, options) {
          uploads.push({ path, file, options });
          return { error: failUpload ? new Error("Upload failed") : null };
        },
        async remove(paths) {
          assert.ok(
            paths.every((path) => !rows.some((row) => row.storage_path === path)),
            "never remove a referenced photo",
          );
          if (failCleanup) return { error: new Error("Cleanup failed") };
          removed.push(...paths);
          return { error: null };
        },
        async createSignedUrl(path) {
          signs++;
          return {
            data: { signedUrl: `https://private.test/${path}?signed=${signs}` },
            error: null,
          };
        },
      };
    },
  },
  from(table) {
    assert.equal(table, "daily_photos");
    let operation = "read",
      payload;
    const filters = [];
    const execute = () => {
      if (failSave && operation !== "read")
        return { data: null, error: new Error("Metadata failed") };
      const matched = rows.filter((row) =>
        filters.every(([key, op, value]) =>
          op === "eq" ? row[key] === value : op === "gte" ? row[key] >= value : row[key] <= value,
        ),
      );
      if (operation === "insert") {
        if (
          rows.some(
            (row) => row.user_id === payload.user_id && row.photo_date === payload.photo_date,
          )
        )
          return { data: null, error: { code: "23505" } };
        const row = { id: crypto.randomUUID(), ...payload };
        rows.push(row);
        return { data: [structuredClone(row)], error: null };
      }
      if (operation === "update") matched.forEach((row) => Object.assign(row, payload));
      if (operation === "delete") rows = rows.filter((row) => !matched.includes(row));
      return { data: structuredClone(matched), error: null };
    };
    const query = {
      select() {
        return query;
      },
      order() {
        return query;
      },
      eq(key, value) {
        filters.push([key, "eq", value]);
        return query;
      },
      gte(key, value) {
        filters.push([key, "gte", value]);
        return query;
      },
      lte(key, value) {
        filters.push([key, "lte", value]);
        return query;
      },
      insert(value) {
        operation = "insert";
        payload = value;
        return query;
      },
      update(value) {
        operation = "update";
        payload = value;
        return query;
      },
      delete() {
        operation = "delete";
        return query;
      },
      async single() {
        const result = execute();
        return result.error
          ? result
          : result.data.length === 1
            ? { data: result.data[0], error: null }
            : { data: null, error: { code: "PGRST116" } };
      },
      then(resolve, reject) {
        return Promise.resolve(execute()).then(resolve, reject);
      },
    };
    return query;
  },
};
globalThis.__dailyPhotoClient = client;
const compiled = (await compile("../src/lib/daily-photo-data.ts"))
  .replace(
    'import { supabase } from "@/integrations/supabase/client";',
    "const supabase=globalThis.__dailyPhotoClient;",
  )
  .replace('from "./daily-photo-model"', `from ${JSON.stringify(model)}`);
const { saveDailyPhoto, fetchDailyPhotos, removeDailyPhoto, dailyPhotoUrl } = await import(
  encode(compiled)
);
delete globalThis.__dailyPhotoClient;
const user = "11111111-1111-4111-8111-111111111111";
const file = () => new File(["photo bytes"], "memory.jpg", { type: "image/jpeg" });
const reset = () => {
  rows = [];
  uploads = [];
  removed = [];
  signs = 0;
  failSave = false;
  failUpload = false;
  failCleanup = false;
};
const save = (options = {}) =>
  saveDailyPhoto({
    userId: user,
    date: "2027-01-01",
    file: file(),
    caption: "A memory",
    ...options,
  });

test("photo year includes every date once, with Monday-based weeks and leap days", () => {
  for (const year of [2027, 2028, 2012]) {
    const weeks = photoYearWeeks(new Date(year, 0, 1));
    assert.ok(weeks.every((week) => week.length === 7 && week[0].getDay() === 1));
    const dates = weeks
      .flat()
      .filter((date) => date.getFullYear() === year)
      .map(photoDateKey);
    assert.equal(new Set(dates).size, year === 2027 ? 365 : 366);
    assert.equal(dates[0], `${year}-01-01`);
    assert.equal(dates.at(-1), `${year}-12-31`);
    if (year === 2028) assert.ok(dates.includes("2028-02-29"));
  }
  assert.equal(photoMonthDays(2027, 1).length, 28);
  assert.equal(photoMonthDays(2028, 1).length, 29);
  assert.equal(photoMonthDays(2027, 3).length, 30);
});
test("photo validation rejects unsupported, empty and oversized files", () => {
  assert.equal(validateDailyPhoto(file()), null);
  for (const patch of [{ type: "image/svg+xml" }, { size: 0 }, { size: 10485761 }])
    assert.ok(validateDailyPhoto({ name: "photo.jpg", size: 10, type: "image/jpeg", ...patch }));
});
test("photos save to private date-scoped paths and list by owner and date range", async () => {
  reset();
  const { photo } = await save();
  await save({ date: "2027-01-02" });
  await save({ userId: "another-user" });
  assert.ok(photo.storage_path.startsWith(`${user}/2027-01-01/`));
  assert.deepEqual(uploads[0].options, { contentType: "image/jpeg", upsert: false });
  assert.deepEqual(
    (await fetchDailyPhotos(user, "2027-01-01", "2027-01-01")).map((photo) => photo.photo_date),
    ["2027-01-01"],
  );
});
test("replacing a photo keeps one record and cleans the old file only after saving", async () => {
  reset();
  const { photo: first } = await save();
  const { photo: second } = await save({ previous: first });
  assert.equal(rows.length, 1);
  assert.equal(second.id, first.id);
  assert.notEqual(second.storage_path, first.storage_path);
  assert.deepEqual(removed, [first.storage_path]);
});
test("failed metadata saves keep the original photo and clean only the staged upload", async () => {
  reset();
  const { photo } = await save();
  failSave = true;
  await assert.rejects(save({ previous: photo }), /Metadata failed/);
  assert.equal(rows[0].storage_path, photo.storage_path);
  assert.deepEqual(removed, [uploads[1].path]);
});
test("failed uploads and duplicate dates cannot overwrite an existing photo", async () => {
  reset();
  const { photo } = await save();
  failUpload = true;
  await assert.rejects(save({ previous: photo }), /Upload failed/);
  assert.equal(rows[0].storage_path, photo.storage_path);
  failUpload = false;
  await assert.rejects(save());
  assert.equal(rows.length, 1);
  assert.equal(rows[0].storage_path, photo.storage_path);
  assert.equal(removed.includes(photo.storage_path), false);
});
test("caption edits do not reupload, and cleanup failure does not turn a committed save into failure", async () => {
  reset();
  const { photo } = await save();
  await save({ file: null, previous: photo, caption: "Updated memory" });
  assert.equal(uploads.length, 1);
  assert.equal(rows[0].caption, "Updated memory");
  failCleanup = true;
  const result = await save({ previous: rows[0] });
  assert.equal(result.cleanupPending, true);
  assert.equal(rows[0].storage_path, result.photo.storage_path);
});
test("deleting a stale photo cannot remove its replacement", async () => {
  reset();
  const { photo: first } = await save();
  const { photo: second } = await save({ previous: first });
  await assert.rejects(removeDailyPhoto(first), /changed/);
  assert.equal(rows[0].storage_path, second.storage_path);
  await removeDailyPhoto(second);
  assert.equal(rows.length, 0);
  assert.ok(removed.includes(second.storage_path));
});
test("private previews reuse signed URLs and support refresh", async () => {
  reset();
  const a = await dailyPhotoUrl("preview-test.jpg");
  assert.equal(await dailyPhotoUrl("preview-test.jpg"), a);
  assert.equal(signs, 1);
  assert.notEqual(await dailyPhotoUrl("preview-test.jpg", true), a);
  assert.equal(signs, 2);
});
