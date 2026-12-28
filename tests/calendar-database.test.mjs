import assert from "node:assert/strict";
import { test, after } from "node:test";
import fs from "node:fs/promises";
const { PGlite } = await import(process.env.LIFEOS_PGLITE_MODULE ?? "@electric-sql/pglite");
const db = new PGlite();
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
await db.exec(`
  CREATE ROLE authenticated; CREATE ROLE anon;
  CREATE SCHEMA auth;
  CREATE SCHEMA storage;
  CREATE TABLE storage.buckets(id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text REFERENCES storage.buckets(id), name text NOT NULL);
  ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
  CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT string_to_array(regexp_replace(name, '/[^/]*$', ''), '/') $$;
  CREATE TABLE auth.users(id uuid PRIMARY KEY);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  CREATE FUNCTION public.set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
  INSERT INTO auth.users VALUES ('${A}'), ('${B}');
`);
await db.exec(
  await fs.readFile(
    new URL("../supabase/migrations/20261227120000_add_calendar.sql", import.meta.url),
    "utf8",
  ),
);
await db.exec(
  await fs.readFile(
    new URL("../supabase/migrations/20261227140000_add_calendar_images.sql", import.meta.url),
    "utf8",
  ),
);
await db.exec(
  `GRANT USAGE ON SCHEMA storage TO authenticated; GRANT ALL ON ALL TABLES IN SCHEMA storage TO authenticated;`,
);
await db.exec(
  `GRANT USAGE ON SCHEMA public, auth TO authenticated, anon; GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon; SET ROLE authenticated; SET request.jwt.claim.sub = '${A}';`,
);
const payload = {
  version: 1,
  source: "test fixture",
  calendars: [{ key: "work", name: "Work", color: "#2563eb" }],
  events: [
    {
      key: "weekly",
      calendar: "work",
      title: "Weekly work",
      kind: "plan",
      start_date: "2027-01-04",
      end_date: "2027-01-08",
      start_time: null,
      end_time: null,
      color: null,
      notes: "",
      location: "",
      recurrence: { frequency: "weekly", interval: 1, until: "2027-12-20", weekdays: [1] },
      excluded_dates: [],
      needs_review: false,
    },
  ],
  notes: [
    { scope: "month", period_start: "2027-01-01", content: "January plans", needs_review: false },
  ],
};
const runImport = async (doc) =>
  (await db.query("SELECT public.import_calendar($1::jsonb) AS result", [JSON.stringify(doc)]))
    .rows[0].result;
const asUser = async (user) => db.exec(`SET request.jwt.claim.sub = '${user}';`);
after(async () => db.close());

let master;
try {
  master = JSON.parse(
    await fs.readFile(new URL("../imports/2027-master.json", import.meta.url), "utf8"),
  );
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

test("migration creates storage and imports as the signed-in user", async () => {
  assert.deepEqual(await runImport(payload), { events: 1, notes: 1 });
  assert.equal((await db.query("SELECT user_id FROM calendar_events")).rows[0].user_id, A);
});
test("reimport is idempotent and preserves event and note edits", async () => {
  await db.exec(
    "UPDATE calendar_events SET title='Edited by me'; UPDATE calendar_notes SET content='My revised note';",
  );
  assert.deepEqual(await runImport(payload), { events: 0, notes: 0 });
  assert.equal((await db.query("SELECT title FROM calendar_events")).rows[0].title, "Edited by me");
  assert.equal(
    (await db.query("SELECT content FROM calendar_notes")).rows[0].content,
    "My revised note",
  );
});
test("a failed import rolls back every event and calendar created in that import", async () => {
  const invalid = {
    ...payload,
    source: "must rollback",
    calendars: [...payload.calendars, { key: "new", name: "New calendar", color: "#db2777" }],
    events: [...payload.events, { ...payload.events[0], key: "invalid", calendar: "missing" }],
  };
  await assert.rejects(runImport(invalid));
  assert.equal(
    (await db.query("SELECT count(*)::int AS n FROM calendar_events WHERE source='must rollback'"))
      .rows[0].n,
    0,
  );
  assert.equal(
    (await db.query("SELECT count(*)::int AS n FROM calendars WHERE name='New calendar'")).rows[0]
      .n,
    0,
  );
});
test("another account cannot read, modify, or link to the first account's data", async () => {
  const cal = (await db.query("SELECT id FROM calendars LIMIT 1")).rows[0].id;
  await asUser(B);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM calendar_events")).rows[0].n, 0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM calendar_notes")).rows[0].n, 0);
  assert.equal(
    (await db.query("UPDATE calendar_events SET title='Other user' RETURNING id")).rows.length,
    0,
  );
  await assert.rejects(
    db.query(
      "INSERT INTO calendar_events(user_id,calendar_id,title,start_date,end_date) VALUES($1,$2,'Cross-account','2027-01-01','2027-01-01')",
      [B, cal],
    ),
  );
  await assert.rejects(
    db.query("INSERT INTO calendars(user_id,name,color) VALUES($1,'Forged','#2563eb')", [A]),
  );
  assert.deepEqual(await runImport(payload), { events: 1, notes: 1 });
  await asUser(A);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM calendar_events")).rows[0].n, 1);
});
test("calendar notes enforce canonical monthly and Monday-based weekly dates", async () => {
  await assert.rejects(
    db.query(
      "INSERT INTO calendar_notes(user_id,scope,period_start) VALUES($1,'month','2027-01-02')",
      [A],
    ),
  );
  await assert.rejects(
    db.query(
      "INSERT INTO calendar_notes(user_id,scope,period_start) VALUES($1,'week','2027-01-01')",
      [A],
    ),
  );
});
test("editing one occurrence is atomic and cannot duplicate the same occurrence", async () => {
  const series = (await db.query("SELECT * FROM calendar_events LIMIT 1")).rows[0];
  const replacement = {
    ...series,
    title: "Special Monday",
    start_date: "2027-01-11",
    end_date: "2027-01-11",
  };
  await db.query("SELECT save_calendar_occurrence($1,'2027-01-11',$2::jsonb)", [
    series.id,
    JSON.stringify(replacement),
  ]);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM calendar_events")).rows[0].n, 2);
  assert.equal(
    (
      await db.query("SELECT cardinality(excluded_dates) AS n FROM calendar_events WHERE id=$1", [
        series.id,
      ])
    ).rows[0].n,
    1,
  );
  await assert.rejects(
    db.query("SELECT save_calendar_occurrence($1,'2027-01-11',$2::jsonb)", [
      series.id,
      JSON.stringify(replacement),
    ]),
  );
  const invalid = { ...replacement, calendar_id: "33333333-3333-4333-8333-333333333333" };
  await assert.rejects(
    db.query("SELECT save_calendar_occurrence($1,'2027-01-18',$2::jsonb)", [
      series.id,
      JSON.stringify(invalid),
    ]),
  );
  assert.equal(
    (
      await db.query("SELECT cardinality(excluded_dates) AS n FROM calendar_events WHERE id=$1", [
        series.id,
      ])
    ).rows[0].n,
    1,
  );
  await asUser(B);
  await assert.rejects(
    db.query("SELECT save_calendar_occurrence($1,'2027-01-18',$2::jsonb)", [
      series.id,
      JSON.stringify(replacement),
    ]),
  );
  await asUser(A);
});
test("anonymous clients cannot execute import or occurrence editing", async () => {
  await db.exec("RESET ROLE; SET ROLE anon; SET request.jwt.claim.sub = '';");
  await assert.rejects(runImport(payload));
  await db.exec(`RESET ROLE; SET ROLE authenticated; SET request.jwt.claim.sub = '${A}';`);
});
test(
  "the actual prepared PDF imports completely and can be safely reimported",
  { skip: !master },
  async () => {
    const result = await runImport(master);
    assert.equal(result.events, master.events.length);
    // Existing January notes intentionally win over imported January notes.
    assert.equal(result.notes, master.notes.length - 1);
    assert.deepEqual(await runImport(master), { events: 0, notes: 0 });
  },
);

test("image metadata rejects foreign owners, unsupported formats, excessive counts and sizes", async () => {
  const series = (
    await db.query("SELECT * FROM calendar_events WHERE recurrence IS NOT NULL LIMIT 1")
  ).rows[0];
  const image = {
    id: "33333333-3333-4333-8333-333333333333",
    file_name: "poster.png",
    mime_type: "image/png",
    file_size: 1000,
    storage_path: `${A}/${series.id}/33333333-3333-4333-8333-333333333333.png`,
  };
  for (const invalid of [
    [{ ...image, storage_path: `${B}/${series.id}/${image.id}.png` }],
    [{ ...image, mime_type: "image/svg+xml" }],
    [{ ...image, file_size: 10485761 }],
    [{ ...image, storage_path: `${A}/../escape.png` }],
    Array.from({ length: 13 }, () => image),
    [{ ...image, file_name: "" }],
  ])
    await assert.rejects(
      db.query("UPDATE calendar_events SET images=$1::jsonb WHERE id=$2", [
        JSON.stringify(invalid),
        series.id,
      ]),
    );
  await db.query("UPDATE calendar_events SET images=$1::jsonb WHERE id=$2", [
    JSON.stringify([image]),
    series.id,
  ]);
  assert.equal(
    (await db.query("SELECT images FROM calendar_events WHERE id=$1", [series.id])).rows[0]
      .images[0].file_name,
    "poster.png",
  );
});
test("private posters survive a detached occurrence and cannot be deleted while referenced", async () => {
  const series = (
    await db.query(
      "SELECT * FROM calendar_events WHERE recurrence IS NOT NULL AND jsonb_array_length(images)>0 LIMIT 1",
    )
  ).rows[0];
  const image = series.images[0];
  await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES('calendar-images',$1)", [
    image.storage_path,
  ]);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM storage.objects")).rows[0].n, 1);
  await asUser(B);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM storage.objects")).rows[0].n, 0);
  await assert.rejects(
    db.query("INSERT INTO storage.objects(bucket_id,name) VALUES('calendar-images',$1)", [
      image.storage_path,
    ]),
  );
  await asUser(A);
  assert.equal(
    (await db.query("DELETE FROM storage.objects WHERE name=$1 RETURNING id", [image.storage_path]))
      .rows.length,
    0,
  );
  const replacement = {
    ...series,
    title: "Poster occurrence",
    start_date: "2027-02-01",
    end_date: "2027-02-05",
  };
  await db.query("SELECT save_calendar_occurrence($1,'2027-02-01',$2::jsonb)", [
    series.id,
    JSON.stringify(replacement),
  ]);
  const detached = (await db.query("SELECT * FROM calendar_events WHERE title='Poster occurrence'"))
    .rows[0];
  assert.deepEqual(detached.images, [image]);
  await db.query("UPDATE calendar_events SET images='[]'::jsonb WHERE id=$1", [series.id]);
  assert.equal(
    (await db.query("DELETE FROM storage.objects WHERE name=$1 RETURNING id", [image.storage_path]))
      .rows.length,
    0,
  );
  await db.query("UPDATE calendar_events SET images='[]'::jsonb WHERE id=$1", [detached.id]);
  assert.equal(
    (await db.query("DELETE FROM storage.objects WHERE name=$1 RETURNING id", [image.storage_path]))
      .rows.length,
    1,
  );
});
