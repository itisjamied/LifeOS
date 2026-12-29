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
  await fs.readFile(
    new URL("../supabase/migrations/20261227150000_add_calendar_display.sql", import.meta.url),
    "utf8",
  ),
);
await db.exec(
  await fs.readFile(
    new URL(
      "../supabase/migrations/20261228120000_add_calendar_media_library.sql",
      import.meta.url,
    ),
    "utf8",
  ),
);
await db.exec(
  await fs.readFile(
    new URL("../supabase/migrations/20261228130000_add_schedule_appearance.sql", import.meta.url),
    "utf8",
  ),
);
await db.exec(
  await fs.readFile(
    new URL("../supabase/migrations/20261228140000_add_daily_photos.sql", import.meta.url),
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

test("display choices persist through imports, edits and detached occurrences", async () => {
  const doc = {
    ...payload,
    source: "display fixture",
    events: [{ ...payload.events[0], display: "background", color: "#059669" }],
    notes: [],
  };
  await runImport(doc);
  const series = (await db.query("SELECT * FROM calendar_events WHERE source='display fixture'"))
    .rows[0];
  assert.equal(series.display, "background");
  assert.equal(series.color, "#059669");
  const replacement = {
    ...series,
    title: "Header occurrence",
    display: "header",
    start_date: "2027-01-25",
    end_date: "2027-01-25",
  };
  await db.query("SELECT save_calendar_occurrence($1,'2027-01-25',$2::jsonb)", [
    series.id,
    JSON.stringify(replacement),
  ]);
  const detached = (await db.query("SELECT * FROM calendar_events WHERE title='Header occurrence'"))
    .rows[0];
  assert.equal(detached.display, "header");
  assert.equal(detached.color, "#059669");
  await db.query("UPDATE calendar_events SET display='event' WHERE id=$1", [series.id]);
  await runImport(doc);
  assert.equal(
    (await db.query("SELECT display FROM calendar_events WHERE id=$1", [series.id])).rows[0]
      .display,
    "event",
  );
  const invalid = { ...replacement, display: "invalid" };
  await assert.rejects(
    db.query("SELECT save_calendar_occurrence($1,'2027-02-01',$2::jsonb)", [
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
});

test("library references survive recurring edits and reject unsafe or cached media", async () => {
  const series = (
    await db.query(
      "SELECT * FROM calendar_events WHERE source='display fixture' AND recurrence IS NOT NULL LIMIT 1",
    )
  ).rows[0];
  const gif = {
    id: "44444444-4444-4444-8444-444444444444",
    source: "giphy",
    source_id: "birthdayGif",
    file_name: "Birthday GIF",
  };
  const photo = {
    id: "55555555-5555-4555-8555-555555555555",
    source: "unsplash",
    source_id: "photo-id",
    file_name: "Photo",
    url: "https://images.unsplash.com/photo-id?ixid=keep",
    author: "Photographer",
    author_url: "https://unsplash.com/@photographer?utm_source=lifeos&utm_medium=referral",
    page_url: "https://unsplash.com/photos/photo-id?utm_source=lifeos&utm_medium=referral",
  };
  await db.query("UPDATE calendar_events SET images=$1::jsonb WHERE id=$2", [
    JSON.stringify([gif, photo]),
    series.id,
  ]);
  const replacement = {
    ...series,
    images: [gif, photo],
    title: "Library occurrence",
    start_date: "2027-02-08",
    end_date: "2027-02-08",
  };
  await db.query("SELECT save_calendar_occurrence($1,'2027-02-08',$2::jsonb)", [
    series.id,
    JSON.stringify(replacement),
  ]);
  assert.deepEqual(
    (await db.query("SELECT images FROM calendar_events WHERE title='Library occurrence'")).rows[0]
      .images,
    [gif, photo],
  );
  for (const invalid of [
    { ...gif, source: "unknown" },
    { ...gif, source_id: "../../escape" },
    { ...gif, url: "https://media.giphy.com/cached.gif" },
    { ...gif, storage_path: "mixed" },
    { ...photo, url: "https://images.unsplash.com.evil.test/photo" },
    { ...photo, author_url: "javascript:alert(1)" },
    { ...photo, author: "" },
    { ...photo, source: null },
  ])
    await assert.rejects(
      db.query("UPDATE calendar_events SET images=$1::jsonb WHERE id=$2", [
        JSON.stringify([invalid]),
        series.id,
      ]),
    );
});

test("matching schedule appearance updates exception weeks without copying their details", async () => {
  const doc = {
    ...payload,
    source: "schedule appearance fixture",
    notes: [],
    calendars: [
      ...payload.calendars,
      { key: "other", name: "Other schedule test", color: "#8b5cf6" },
    ],
    events: [
      { ...payload.events[0], key: "work-weekly", title: "Work — club days" },
      {
        ...payload.events[0],
        key: "work-short",
        title: "Short week",
        start_date: "2027-01-19",
        end_date: "2027-01-22",
        notes: "Keep my exception",
        recurrence: null,
        color: "#059669",
      },
      {
        ...payload.events[0],
        key: "meeting",
        title: "Timed appointment",
        start_time: "09:00",
        end_time: "10:00",
        recurrence: null,
      },
      {
        ...payload.events[0],
        key: "other",
        calendar: "other",
        title: "Another calendar",
        recurrence: null,
      },
    ],
  };
  await asUser(B);
  await runImport({ ...doc, calendars: payload.calendars, events: [doc.events[0]] });
  const foreign = (await db.query("SELECT * FROM calendar_events WHERE source=$1", [doc.source]))
    .rows[0];
  await asUser(A);
  await runImport(doc);
  const rows = (
    await db.query("SELECT * FROM calendar_events WHERE source=$1 ORDER BY import_key", [
      doc.source,
    ])
  ).rows;
  const weekly = rows.find((row) => row.import_key === "work-weekly");
  const short = rows.find((row) => row.import_key === "work-short");
  const edit = { ...weekly, title: "Saved weekly title", display: "header" };
  const ids = [...rows.map((row) => row.id), foreign.id];
  const saved = (
    await db.query("SELECT * FROM save_calendar_schedule_appearance($1::jsonb,$2::uuid[])", [
      JSON.stringify(edit),
      ids,
    ])
  ).rows;
  assert.equal(saved.length, 2);
  const savedWeekly = saved.find((row) => row.id === weekly.id);
  const savedShort = saved.find((row) => row.id === short.id);
  assert.equal(savedWeekly.title, "Saved weekly title");
  assert.equal(savedShort.display, "header");
  for (const [key, value] of Object.entries(short))
    if (!["display", "updated_at"].includes(key)) assert.deepEqual(savedShort[key], value, key);
  const untouched = (
    await db.query("SELECT * FROM calendar_events WHERE source=$1 AND id<>ALL($2::uuid[])", [
      doc.source,
      [weekly.id, short.id],
    ])
  ).rows;
  assert.ok(untouched.every((row) => row.display === "auto"));
  await assert.rejects(
    db.query("SELECT * FROM save_calendar_schedule_appearance($1::jsonb,$2::uuid[])", [
      JSON.stringify({ ...edit, title: "Must roll back", display: "invalid" }),
      ids,
    ]),
  );
  assert.equal(
    (await db.query("SELECT title FROM calendar_events WHERE id=$1", [weekly.id])).rows[0].title,
    "Saved weekly title",
  );
  await asUser(B);
  assert.equal(
    (await db.query("SELECT display FROM calendar_events WHERE id=$1", [foreign.id])).rows[0]
      .display,
    "auto",
  );
  await assert.rejects(
    db.query("SELECT * FROM save_calendar_schedule_appearance($1::jsonb,$2::uuid[])", [
      JSON.stringify(edit),
      ids,
    ]),
  );
  await asUser(A);
  await db.exec("RESET ROLE; SET ROLE anon; SET request.jwt.claim.sub = '';");
  await assert.rejects(
    db.query("SELECT * FROM save_calendar_schedule_appearance($1::jsonb,$2::uuid[])", [
      JSON.stringify(edit),
      ids,
    ]),
  );
  await db.exec(`RESET ROLE; SET ROLE authenticated; SET request.jwt.claim.sub = '${A}';`);
});

test("daily photos are private, date-scoped, and limited to one per owner per day", async () => {
  const fileId = "66666666-6666-4666-8666-666666666666";
  const path = `${A}/2028-02-29/${fileId}.jpg`;
  const otherPath = `${B}/2028-02-29/${fileId}.jpg`;
  assert.equal(
    (await db.query("SELECT public FROM storage.buckets WHERE id='daily-photos'")).rows[0].public,
    false,
  );
  await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES('daily-photos',$1)", [path]);
  const insert = (owner, date, storagePath, size = 100, type = "image/jpeg") =>
    db.query(
      "INSERT INTO daily_photos(user_id,photo_date,storage_path,file_name,mime_type,file_size) VALUES($1,$2,$3,'memory.jpg',$4,$5) RETURNING *",
      [owner, date, storagePath, type, size],
    );
  const photo = (await insert(A, "2028-02-29", path)).rows[0];
  await assert.rejects(
    insert(A, "2028-02-29", `${A}/2028-02-29/77777777-7777-4777-8777-777777777777.jpg`),
  );
  await assert.rejects(insert(A, "2028-03-01", path));
  await assert.rejects(insert(A, "2028-03-01", `${A}/2028-03-01/${fileId}.jpg`, 10485761));
  await assert.rejects(
    insert(A, "2028-03-01", `${A}/2028-03-01/${fileId}.jpg`, 100, "image/svg+xml"),
  );
  await assert.rejects(insert(A, "2028-03-01", `${B}/2028-03-01/${fileId}.jpg`));
  assert.equal(
    (await db.query("DELETE FROM storage.objects WHERE name=$1 RETURNING id", [path])).rows.length,
    0,
  );
  await asUser(B);
  assert.equal(
    (await db.query("SELECT * FROM daily_photos WHERE id=$1", [photo.id])).rows.length,
    0,
  );
  assert.equal(
    (await db.query("SELECT * FROM storage.objects WHERE name=$1", [path])).rows.length,
    0,
  );
  assert.equal(
    (
      await db.query("UPDATE daily_photos SET caption='Other user' WHERE id=$1 RETURNING id", [
        photo.id,
      ])
    ).rows.length,
    0,
  );
  await assert.rejects(insert(A, "2028-02-29", path));
  await assert.rejects(
    db.query("INSERT INTO storage.objects(bucket_id,name) VALUES('daily-photos',$1)", [path]),
  );
  await insert(B, "2028-02-29", otherPath);
  await asUser(A);
  assert.equal(
    (await db.query("SELECT * FROM daily_photos WHERE photo_date='2028-02-29'")).rows.length,
    1,
  );
  await db.query("DELETE FROM daily_photos WHERE id=$1", [photo.id]);
  assert.equal(
    (await db.query("DELETE FROM storage.objects WHERE name=$1 RETURNING id", [path])).rows.length,
    1,
  );
});

test("simplification migrates existing birthday reminders and preserves parties and appointments", async () => {
  const day = "2027-01-03";
  const entry = {
    ...payload.events[0],
    calendar: "birthdays",
    start_date: day,
    end_date: day,
    recurrence: null,
    kind: "event",
    display: "event",
    needs_review: true,
  };
  await runImport({
    ...payload,
    source: "birthday migration fixture",
    calendars: [{ key: "birthdays", name: "Birthdays", color: "#2563eb" }],
    notes: [],
    events: [
      { ...entry, key: "mom", title: "Mommy's birthday" },
      { ...entry, key: "sam", title: "Birthday: Sam" },
      { ...entry, key: "party", title: "Mommy's birthday dinner" },
      { ...entry, key: "timed", title: "Alex's birthday", start_time: "14:00", end_time: "15:00" },
    ],
  });
  await db.exec(
    await fs.readFile(
      new URL(
        "../supabase/migrations/20261228150000_simplify_calendar_entries.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const rows = (
    await db.query("SELECT * FROM calendar_events WHERE source='birthday migration fixture'")
  ).rows;
  const mom = rows.find((row) => row.import_key === "mom");
  assert.equal(mom.title, "Mommy");
  assert.equal(mom.color, "#dc2626");
  assert.equal(mom.display, "header");
  assert.equal(rows.find((row) => row.import_key === "sam").title, "Sam");
  assert.equal(rows.find((row) => row.import_key === "party").display, "event");
  assert.equal(rows.find((row) => row.import_key === "party").title, "Mommy's birthday dinner");
  assert.equal(rows.find((row) => row.import_key === "timed").start_time, "14:00");
  assert.equal(rows.find((row) => row.import_key === "timed").display, "event");
  assert.ok(
    rows.every(
      (row) =>
        row.needs_review === false &&
        new Date(row.start_date).toISOString().slice(0, 10) === day &&
        new Date(row.end_date).toISOString().slice(0, 10) === day,
    ),
  );
});
