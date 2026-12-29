import assert from "node:assert/strict";
import { test, after } from "node:test";
import fs from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
const db = new PGlite();
after(() => db.close());
const A = "11111111-1111-4111-8111-111111111111",
  B = "22222222-2222-4222-8222-222222222222";
await db.exec(
  `create role authenticated;create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb,email text);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`,
);
for (const file of [
  "20260430195447_28258223-8eb7-4c91-a963-8b1946feaf72.sql",
  "20260818143000_add_skipped_to_completions.sql",
  "20260824120000_add_skipped_steps_to_completions.sql",
  "20261227120000_add_calendar.sql",
  "20261228160000_expand_lifeos_2027.sql",
]) {
  await db.exec(
    await fs.readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"),
  );
}
await db.exec(
  `insert into auth.users(id,email) values ('${A}','a@example.com'),('${B}','b@example.com');grant usage on schema public,auth to authenticated;grant all on all tables in schema public to authenticated;grant execute on function auth.uid() to authenticated;set role authenticated;set request.jwt.claim.sub='${A}';`,
);
const library = JSON.parse(
  await fs.readFile(new URL("../src/lib/seed-2027-library.json", import.meta.url)),
);
const seed = () =>
  db.query("select public.initialize_2027($1::jsonb,$2::jsonb) as added", [
    JSON.stringify(library),
    JSON.stringify([
      {
        kind: "goal",
        key: "books",
        date: "2027-01-01",
        payload: { name: "📚 books", target: 12, progress: {} },
      },
    ]),
  ]);
test("atomic seed is idempotent and preserves user customizations and historical completions", async () => {
  await db.exec(
    `insert into public.tasks(user_id,name) values ('${A}','oral am ˚⟡˖ ࣪'),('${A}','my own routine');`,
  );
  const first = await seed();
  assert.equal(first.rows[0].added, 44);
  const t = (await db.query(`select id from public.tasks where seed_key='2027-hair-wash-day'`))
    .rows[0];
  await db.query(`update public.tasks set duration_minutes=155 where id=$1`, [t.id]);
  await db.query(
    `insert into public.completions(user_id,task_id,date,done) values ($1,$2,'2026-12-01',true)`,
    [A, t.id],
  );
  const again = await seed();
  assert.equal(again.rows[0].added, 0);
  assert.equal(
    (await db.query(`select duration_minutes from public.tasks where id=$1`, [t.id])).rows[0]
      .duration_minutes,
    155,
  );
  assert.equal((await db.query(`select count(*)::int as n from public.completions`)).rows[0].n, 1);
  assert.equal(
    (await db.query(`select count(*)::int as n from public.lifeos_records where kind='goal'`))
      .rows[0].n,
    1,
  );
  assert.equal(
    (await db.query(`select count(*)::int as n from public.tasks where name='my own routine'`))
      .rows[0].n,
    1,
  );
});
test("RLS isolates records and the import never populates another account", async () => {
  await db.exec(`set request.jwt.claim.sub='${B}'`);
  assert.equal((await db.query(`select count(*)::int as n from public.tasks`)).rows[0].n, 0);
  assert.equal(
    (await db.query(`select count(*)::int as n from public.lifeos_records`)).rows[0].n,
    0,
  );
  await assert.rejects(() =>
    db.query(
      `insert into public.lifeos_records(user_id,kind,key,payload) values ($1,'food','bad','{}')`,
      [A],
    ),
  );
  await db.exec(`set request.jwt.claim.sub='${A}'`);
});
test("curriculum activation enforces two active electives without deleting progress", async () => {
  const ids = [];
  for (let i = 0; i < 3; i++) {
    const r = await db.query(
      `insert into public.lifeos_records(user_id,kind,key,payload) values ($1,'curriculum',$2,$3::jsonb) returning id`,
      [
        A,
        `subject-${i}`,
        JSON.stringify({ active: false, sessions: [{ notes: "existing progress" }] }),
      ],
    );
    ids.push(r.rows[0].id);
  }
  await db.query(`select public.set_curriculum_active($1,true)`, [ids[0]]);
  await db.query(`select public.set_curriculum_active($1,true)`, [ids[1]]);
  await assert.rejects(
    () => db.query(`select public.set_curriculum_active($1,true)`, [ids[2]]),
    /park another elective/,
  );
  await db.query(`select public.set_curriculum_active($1,false)`, [ids[0]]);
  await db.query(`select public.set_curriculum_active($1,true)`, [ids[2]]);
  assert.equal(
    (await db.query(`select payload from public.lifeos_records where id=$1`, [ids[0]])).rows[0]
      .payload.sessions[0].notes,
    "existing progress",
  );
});

test("new event recurrence persists and invalid nutrition values are rejected", async () => {
  const c = (
    await db.query(
      `insert into public.calendars(user_id,name,color) values ($1,'test','#ffffff') returning id`,
      [A],
    )
  ).rows[0];
  await db.query(
    `insert into public.calendar_events(user_id,calendar_id,title,start_date,end_date,recurrence) values ($1,$2,'quarterly','2027-01-01','2027-01-01',$3::jsonb)`,
    [A, c.id, JSON.stringify({ frequency: "quarterly", interval: 1, weekdays: [] })],
  );
  await assert.rejects(() =>
    db.query(
      `insert into public.lifeos_records(user_id,kind,key,date,payload) values ($1,'water','invalid','2027-01-01','{"ml":-10}')`,
      [A],
    ),
  );
  await assert.rejects(() =>
    db.query(
      `insert into public.lifeos_records(user_id,kind,key,date,payload) values ($1,'food','invalid','2027-01-01','{"name":"meal","quantity":1,"calories":-1}')`,
      [A],
    ),
  );
});

test("completion RPC shares one dated record and clears a skipped override atomically", async () => {
  const t = (await db.query(`select id from public.tasks where seed_key='2027-hair-wash-day'`))
    .rows[0];
  await db.query(
    `insert into public.lifeos_records(user_id,kind,key,date,payload) values ($1,'override','hair-move','2027-01-10',$2::jsonb)`,
    [
      A,
      JSON.stringify({
        taskId: t.id,
        originalDate: "2027-01-10",
        date: "2027-01-11",
        scope: "occurrence",
        status: "skip",
      }),
    ],
  );
  for (let i = 0; i < 2; i++)
    await db.query(
      `select * from public.save_habit_completion($1,'2027-01-10','[]','[]',true,false,'full')`,
      [t.id],
    );
  assert.equal(
    (
      await db.query(
        `select count(*)::int as n from public.completions where task_id=$1 and date='2027-01-10'`,
        [t.id],
      )
    ).rows[0].n,
    1,
  );
  const override = (
    await db.query(`select payload from public.lifeos_records where key='hair-move'`)
  ).rows[0].payload;
  assert.equal(override.status, undefined);
  assert.equal(override.date, "2027-01-11");
  await db.exec(`set request.jwt.claim.sub='${B}'`);
  await assert.rejects(
    () =>
      db.query(
        `select * from public.save_habit_completion($1,'2027-01-10','[]','[]',true,false,'full')`,
        [t.id],
      ),
    /habit not found/,
  );
  await db.exec(`set request.jwt.claim.sub='${A}'`);
});

test("daily intensity and wellness updates merge without deleting one another", async () => {
  await db.query(
    `select * from public.patch_lifeos_day('2027-01-01','{"notes":"my notes","mood":7}')`,
  );
  await db.query(`select * from public.patch_lifeos_day('2027-01-01','{"intensity":"recovery"}')`);
  await db.query(
    `select * from public.patch_lifeos_day('2027-01-01','{"waterRecordedZero":true}')`,
  );
  const d = (
    await db.query(
      `select payload from public.lifeos_records where kind='day' and date='2027-01-01'`,
    )
  ).rows[0].payload;
  assert.deepEqual(d, {
    notes: "my notes",
    mood: 7,
    intensity: "recovery",
    waterRecordedZero: true,
  });
});

test("independent navigation bars persist without replacing nutrition preferences", async () => {
  await db.query(
    `insert into public.lifeos_records(user_id,kind,key,payload) values ($1,'preferences','nutrition','{"bottle":1000}')`,
    [A],
  );
  await db.query(
    `insert into public.lifeos_records(user_id,kind,key,payload) values ($1,'preferences','navigation',$2::jsonb)`,
    [A, JSON.stringify({ top: ["/calendar", "/nutrition"], bottom: ["/today"] })],
  );
  await db.query(
    `update public.lifeos_records set payload=jsonb_set(payload,'{bottom}','["/goals","/today"]') where user_id=$1 and kind='preferences' and key='navigation'`,
    [A],
  );
  const p = (await db.query(`select payload from public.lifeos_records where key='navigation'`))
    .rows[0].payload;
  assert.deepEqual(p.top, ["/calendar", "/nutrition"]);
  assert.deepEqual(p.bottom, ["/goals", "/today"]);
  assert.equal(
    (await db.query(`select payload from public.lifeos_records where key='nutrition'`)).rows[0]
      .payload.bottle,
    1000,
  );
});

test("migration replay updates functions without replacing existing records or completions", async () => {
  const before = (await db.query(`select count(*)::int as n from public.tasks`)).rows[0].n;
  const completions = (await db.query(`select count(*)::int as n from public.completions`)).rows[0]
    .n;
  await db.exec(`reset role`);
  await db.exec(
    await fs.readFile(
      new URL("../supabase/migrations/20261228160000_expand_lifeos_2027.sql", import.meta.url),
      "utf8",
    ),
  );
  await db.exec(`set role authenticated;set request.jwt.claim.sub='${A}'`);
  assert.equal((await db.query(`select count(*)::int as n from public.tasks`)).rows[0].n, before);
  assert.equal(
    (await db.query(`select count(*)::int as n from public.completions`)).rows[0].n,
    completions,
  );
  assert.equal((await seed()).rows[0].added, 0);
});

test("warm-up rollover replaces previously reused aliases while preserving old task history", async () => {
  const old = (await db.query(`select id from public.tasks where seed_key is null`)).rows;
  const legacy = old[0];
  await db.query(
    `insert into public.completions(user_id,task_id,date,done) values ($1,$2,'2026-12-27',true)`,
    [A, legacy.id],
  );
  const before = (await db.query(`select count(*)::int as n from public.completions`)).rows[0].n;
  const replacement = library.map((h) => ({ ...h, aliases: [] }));
  const run = () =>
    db.query(`select public.initialize_2027($1::jsonb,'[]') as added`, [
      JSON.stringify(replacement),
    ]);
  assert.equal((await run()).rows[0].added, 1);
  const transition = {
    retireFrom: "2026-12-28",
    retiredTaskIds: old.map((t) => t.id),
    warmupFrom: "2026-12-28",
    warmupThrough: "2027-01-03",
  };
  await db.query(
    `insert into public.lifeos_records(user_id,kind,key,payload) values ($1,'preferences','routine-transition-2027',$2::jsonb)`,
    [A, JSON.stringify(transition)],
  );
  assert.equal((await run()).rows[0].added, 0);
  assert.equal(
    (await db.query(`select count(*)::int as n from public.completions`)).rows[0].n,
    before,
  );
  assert.equal(
    (
      await db.query(`select count(*)::int as n from public.tasks where id=any($1::uuid[])`, [
        old.map((t) => t.id),
      ])
    ).rows[0].n,
    old.length,
  );
  assert.equal(
    (await db.query(`select name from public.tasks where seed_key='2027-morning-oral-care'`))
      .rows[0].name,
    "🪥 morning oral care",
  );
  assert.deepEqual(
    (
      await db.query(
        `select payload from public.lifeos_records where key='routine-transition-2027'`,
      )
    ).rows[0].payload,
    transition,
  );
});
