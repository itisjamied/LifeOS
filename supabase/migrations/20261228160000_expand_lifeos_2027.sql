begin;

alter table public.completions add column if not exists routine_intensity text not null default 'full' check (routine_intensity in ('full','low','recovery'));

-- Additive: legacy schedules and dated completion history remain intact.
alter table public.tasks
  add column if not exists seed_key text,
  add column if not exists category text not null default '',
  add column if not exists show_on_calendar boolean not null default false,
  add column if not exists duration_minutes integer check (duration_minutes >= 0),
  add column if not exists start_time time,
  add column if not exists recurrence jsonb,
  add column if not exists essential boolean not null default false,
  add column if not exists enabled boolean not null default true;
create unique index if not exists tasks_seed_key on public.tasks(user_id, seed_key) where seed_key is not null;
alter table public.task_variants
  add column if not exists recurrence jsonb,
  add column if not exists duration_minutes integer check (duration_minutes >= 0),
  add column if not exists start_time time,
  add column if not exists show_on_calendar boolean,
  add column if not exists description text not null default '',
  add column if not exists optional_steps jsonb not null default '[]',
  add column if not exists low_energy_steps jsonb not null default '[]',
  add column if not exists recovery_steps jsonb not null default '[]';

-- Small account-owned documents for preferences, occurrence overrides, nutrition,
-- cookbook, wellness, measurable goals and finite projects. No generated future rows.
create table if not exists public.lifeos_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('preferences','override','day','food','water','recipe','meal_plan','grocery','goal','project','curriculum')),
  key text not null,
  date date,
  payload jsonb not null default '{}' check (jsonb_typeof(payload) = 'object'),
  updated_at timestamptz not null default now(),
  unique(user_id, kind, key)
);
alter table public.lifeos_records enable row level security;
drop policy if exists "own lifeos records" on public.lifeos_records;
create policy "own lifeos records" on public.lifeos_records for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create index if not exists lifeos_records_dates on public.lifeos_records(user_id, kind, date);
create or replace trigger lifeos_records_updated before update on public.lifeos_records
  for each row execute function public.set_updated_at();

-- Atomic, account-scoped import. Serialize parallel imports for the same account.
-- Existing equivalent names are left alone; existing seed keys are never updated.
create or replace function public.initialize_2027(library jsonb, plans jsonb) returns integer
language plpgsql security invoker set search_path = public as $$
declare h jsonb; v jsonb; p jsonb; tid uuid; count_added integer := 0;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 2027));
  for h in select value from jsonb_array_elements(library) loop
    if exists(select 1 from public.tasks where user_id = auth.uid() and
      (seed_key = h->>'key' or regexp_replace(lower(name), '[^a-z0-9]', '', 'g') =
       regexp_replace(lower(h->>'name'), '[^a-z0-9]', '', 'g') or exists (select 1 from jsonb_array_elements_text(coalesce(h->'aliases','[]')) a where regexp_replace(lower(name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(a), '[^a-z0-9]', '', 'g') and (a not in ('skincare','shower') or time_of_day=h->>'time')))) then continue; end if;
    insert into public.tasks(user_id, seed_key, name, category, color, time_of_day,
      duration_minutes, start_time, show_on_calendar, recurrence, essential, enabled, sort_order)
    values(auth.uid(), h->>'key', h->>'name', h->>'category', h->>'color', h->>'time',
      (h->>'duration')::int, nullif(h->>'start_time','')::time, (h->>'calendar')::boolean,
      h->'recurrence', coalesce((h->>'essential')::boolean,false),
      coalesce((h->>'enabled')::boolean,true), 1000 + count_added) returning id into tid;
    for v in select value from jsonb_array_elements(h->'variants') loop
      insert into public.task_variants(user_id, task_id, label, symbol, steps, recurrence,
        duration_minutes, start_time, show_on_calendar, sort_order, optional_steps, low_energy_steps, recovery_steps)
      values(auth.uid(), tid, v->>'label', coalesce(v->>'symbol','dot'), v->'steps',
        v->'recurrence', (v->>'duration')::int, nullif(v->>'start_time','')::time,
        (v->>'calendar')::boolean, coalesce((v->>'priority')::int,0),
        coalesce(v->'optional_steps','[]'), coalesce(v->'low_energy_steps','[]'), coalesce(v->'recovery_steps','[]'));
    end loop;
    count_added := count_added + 1;
  end loop;
  for p in select value from jsonb_array_elements(plans) loop
    insert into public.lifeos_records(user_id, kind, key, date, payload)
    values(auth.uid(), p->>'kind', p->>'key', (p->>'date')::date, p->'payload')
    on conflict(user_id, kind, key) do nothing;
  end loop;
  return count_added;
end $$;
revoke all on function public.initialize_2027(jsonb,jsonb) from public;
grant execute on function public.initialize_2027(jsonb,jsonb) to authenticated;

create or replace function public.set_curriculum_active(record_id uuid, enabled boolean) returns void
language plpgsql security invoker set search_path = public as $$
declare limit_active integer;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 2027));
  if not exists(select 1 from public.lifeos_records where id=record_id and user_id=auth.uid() and kind='curriculum') then raise exception 'subject not found'; end if;
  select coalesce((payload->>'maxActive')::int,2) into limit_active from public.lifeos_records
    where user_id=auth.uid() and kind='preferences' and key='curriculum';
  limit_active := coalesce(limit_active,2);
  if enabled and (select count(*) from public.lifeos_records where user_id=auth.uid() and kind='curriculum'
    and id<>record_id and payload->>'active'='true') >= limit_active then raise exception 'park another elective first'; end if;
  update public.lifeos_records set payload=jsonb_set(payload,'{active}',to_jsonb(enabled)) where id=record_id and user_id=auth.uid();
end $$;
revoke all on function public.set_curriculum_active(uuid,boolean) from public;
grant execute on function public.set_curriculum_active(uuid,boolean) to authenticated;

-- Validate recurrence at the persistence boundary, including newly supported event rules.
create or replace function public.lifeos_valid_recurrence(r jsonb) returns boolean
language plpgsql immutable set search_path=public as $$
declare n jsonb; length_cycle integer;
begin
  if r is null or r='null'::jsonb then return true; end if;
  if jsonb_typeof(r)<>'object' or coalesce(r->>'frequency','') not in ('once','daily','weekly','monthly','quarterly','yearly','cycle','interval') then return false; end if;
  if coalesce((r->>'interval')::integer,0) not between 1 and 365 or jsonb_typeof(r->'weekdays') is distinct from 'array' then return false; end if;
  for n in select value from jsonb_array_elements(r->'weekdays') loop
    if jsonb_typeof(n)<>'number' or (n::text)::integer not between 0 and 6 then return false; end if;
  end loop;
  if r ? 'start' then perform (r->>'start')::date; end if;
  if r->>'until' is not null then
    perform (r->>'until')::date;
    if r->>'start' is not null and (r->>'until')::date < (r->>'start')::date then return false; end if;
  end if;
  if r->>'frequency'='cycle' then
    length_cycle:=coalesce((r->>'cycleLength')::integer,28);
    if length_cycle not between 1 and 366 or jsonb_typeof(r->'cycleDays') is distinct from 'array' or jsonb_array_length(r->'cycleDays')=0 then return false; end if;
    for n in select value from jsonb_array_elements(r->'cycleDays') loop
      if jsonb_typeof(n)<>'number' or (n::text)::integer not between 1 and length_cycle then return false; end if;
    end loop;
  end if;
  if r->>'monthDay' is not null and (r->>'monthDay')::integer not between 1 and 31 then return false; end if;
  if r->>'ordinal' is not null and ((r->>'ordinal')::integer not in (-1,1,2,3,4) or coalesce((r->>'weekday')::integer,-1) not between 0 and 6) then return false; end if;
  if r->'months' is not null then
    if jsonb_typeof(r->'months')<>'array' then return false; end if;
    for n in select value from jsonb_array_elements(r->'months') loop
      if jsonb_typeof(n)<>'number' or (n::text)::integer not between 1 and 12 then return false; end if;
    end loop;
  end if;
  return true;
exception when others then return false;
end $$;
alter table public.tasks drop constraint if exists tasks_recurrence_valid;
alter table public.tasks add constraint tasks_recurrence_valid check(public.lifeos_valid_recurrence(recurrence));
alter table public.task_variants drop constraint if exists variants_recurrence_valid;
alter table public.task_variants add constraint variants_recurrence_valid check(public.lifeos_valid_recurrence(recurrence));
do $$ declare c record; begin
  for c in select conname from pg_constraint where conrelid='public.calendar_events'::regclass and contype='c' and pg_get_constraintdef(oid) ilike '%recurrence%' loop
    execute format('alter table public.calendar_events drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.calendar_events add constraint calendar_recurrence_valid check(public.lifeos_valid_recurrence(recurrence));

-- Prevent invalid nutrition values and cross-account task/variant references in overrides.
create or replace function public.lifeos_validate_record() returns trigger
language plpgsql set search_path=public as $$
declare k text; p jsonb := new.payload;
begin
  if new.kind in ('food','recipe') then
    if length(trim(coalesce(p->>'name','')))=0 or coalesce((p->>'quantity')::numeric,0)<=0 then raise exception 'food name and positive quantity required'; end if;
    foreach k in array array['calories','protein','carbohydrates','fat','fiber','fruit','vegetables'] loop
      if p->>k is not null and (jsonb_typeof(p->k)<>'number' or (p->>k)::numeric<0) then raise exception 'nutrition values must be nonnegative or unknown'; end if;
    end loop;
  elsif new.kind='water' then
    if jsonb_typeof(p->'ml') is distinct from 'number' or (p->>'ml')::numeric<=0 then raise exception 'positive water amount required'; end if;
  elsif new.kind='override' then
    if not exists(select 1 from public.tasks where id=(p->>'taskId')::uuid and user_id=new.user_id) then raise exception 'habit not found'; end if;
    if p->>'variantId' is not null and not exists(select 1 from public.task_variants where id=(p->>'variantId')::uuid and task_id=(p->>'taskId')::uuid and user_id=new.user_id) then raise exception 'variant does not belong to habit'; end if;
    if p->>'originalDate' is null or p->>'date' is null then raise exception 'occurrence dates required'; end if;
    perform (p->>'originalDate')::date; perform (p->>'date')::date;
    if not public.lifeos_valid_recurrence(p->'recurrence') then raise exception 'invalid recurrence'; end if;
    if p->>'duration' is not null and (p->>'duration')::numeric<0 then raise exception 'duration must be nonnegative'; end if;
  end if;
  return new;
end $$;
create or replace trigger lifeos_record_validate before insert or update on public.lifeos_records
  for each row execute function public.lifeos_validate_record();

alter table public.lifeos_records drop constraint if exists nutrition_date_required;
alter table public.lifeos_records add constraint nutrition_date_required check(kind not in ('food','water','day','meal_plan','grocery','override') or date is not null);

-- Completion and override status change atomically; there is still one completion row.
create or replace function public.save_habit_completion(habit_id uuid, occurrence_date date, completed jsonb, omitted jsonb, is_done boolean, is_skipped boolean, intensity text default 'full')
returns setof public.completions language plpgsql security invoker set search_path=public as $$
begin
  if not exists(select 1 from public.tasks where id=habit_id and user_id=auth.uid()) then raise exception 'habit not found'; end if;
  if is_done then
    update public.lifeos_records set payload=payload-'status'
      where user_id=auth.uid() and kind='override' and payload->>'taskId'=habit_id::text
      and payload->>'originalDate'=occurrence_date::text and payload->>'scope'='occurrence';
  end if;
  return query insert into public.completions(user_id,task_id,date,completed_steps,skipped_steps,done,skipped,completed_at,routine_intensity)
    values(auth.uid(),habit_id,occurrence_date,completed,omitted,is_done,is_skipped,case when is_done then now() else null end,intensity)
    on conflict(user_id,task_id,date) do update set completed_steps=excluded.completed_steps,skipped_steps=excluded.skipped_steps,
      done=excluded.done,skipped=excluded.skipped,completed_at=excluded.completed_at,routine_intensity=excluded.routine_intensity
    returning *;
end $$;
revoke all on function public.save_habit_completion(uuid,date,jsonb,jsonb,boolean,boolean,text) from public;
grant execute on function public.save_habit_completion(uuid,date,jsonb,jsonb,boolean,boolean,text) to authenticated;

create or replace function public.patch_lifeos_day(day date, patch jsonb) returns setof public.lifeos_records
language plpgsql security invoker set search_path=public as $$
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  return query insert into public.lifeos_records(user_id,kind,key,date,payload)
    values(auth.uid(),'day',day::text,day,patch)
    on conflict(user_id,kind,key) do update set payload=public.lifeos_records.payload || excluded.payload returning *;
end $$;
revoke all on function public.patch_lifeos_day(date,jsonb) from public;
grant execute on function public.patch_lifeos_day(date,jsonb) to authenticated;

commit;
