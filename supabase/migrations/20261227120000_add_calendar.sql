CREATE TABLE public.calendars (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
  color text NOT NULL CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
  sort_order integer NOT NULL DEFAULT 0,
  UNIQUE (user_id, name), UNIQUE (id, user_id)
);
CREATE TABLE public.calendar_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  calendar_id uuid NOT NULL,
  title text NOT NULL CHECK (length(trim(title)) > 0),
  kind text NOT NULL DEFAULT 'event' CHECK (kind IN ('event', 'plan', 'observance')),
  start_date date NOT NULL, end_date date NOT NULL CHECK (end_date >= start_date),
  start_time text CHECK (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time text CHECK (end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  color text CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
  notes text NOT NULL DEFAULT '', location text NOT NULL DEFAULT '',
  recurrence jsonb,
  excluded_dates date[] NOT NULL DEFAULT '{}',
  needs_review boolean NOT NULL DEFAULT false,
  source text, import_key text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (calendar_id, user_id) REFERENCES public.calendars(id, user_id) ON DELETE CASCADE,
  UNIQUE (user_id, source, import_key),
  CHECK (end_time IS NULL OR start_time IS NOT NULL),
  CHECK (start_date <> end_date OR end_time IS NULL OR end_time > start_time),
  CHECK (recurrence IS NULL OR (
    jsonb_typeof(recurrence) = 'object' AND
    recurrence->>'frequency' IN ('daily', 'weekly', 'monthly', 'yearly') AND
    (recurrence->>'interval')::integer BETWEEN 1 AND 365 AND
    jsonb_typeof(recurrence->'weekdays') = 'array'
  ))
);
CREATE TABLE public.calendar_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('month', 'week', 'day')),
  period_start date NOT NULL,
  content text NOT NULL DEFAULT '', needs_review boolean NOT NULL DEFAULT false, source text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, scope, period_start),
  CHECK ((scope <> 'month' OR extract(day FROM period_start) = 1) AND
         (scope <> 'week' OR extract(isodow FROM period_start) = 1))
);
ALTER TABLE public.calendars ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own calendars" ON public.calendars FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own calendar events" ON public.calendar_events FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own calendar notes" ON public.calendar_notes FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE INDEX calendar_events_user_dates ON public.calendar_events(user_id, start_date, end_date);
CREATE INDEX calendar_notes_user_period ON public.calendar_notes(user_id, period_start);
CREATE TRIGGER calendar_events_updated_at BEFORE UPDATE ON public.calendar_events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER calendar_notes_updated_at BEFORE UPDATE ON public.calendar_notes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- One transaction, scoped to the signed-in user. Re-imports preserve edits and never duplicate rows.
CREATE FUNCTION public.import_calendar(payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE c jsonb; e jsonb; n jsonb; category_id uuid; category_name text;
  inserted_events integer := 0; inserted_notes integer := 0; affected integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in to import your calendar'; END IF;
  IF payload->>'version' <> '1' OR length(coalesce(payload->>'source', '')) = 0
     OR jsonb_array_length(payload->'events') > 10000 THEN RAISE EXCEPTION 'Invalid import'; END IF;
  FOR c IN SELECT value FROM jsonb_array_elements(payload->'calendars') LOOP
    INSERT INTO calendars(user_id, name, color, sort_order)
      VALUES(auth.uid(), c->>'name', c->>'color', 0) ON CONFLICT (user_id, name) DO NOTHING;
  END LOOP;
  FOR e IN SELECT value FROM jsonb_array_elements(payload->'events') LOOP
    SELECT value->>'name' INTO category_name FROM jsonb_array_elements(payload->'calendars')
      WHERE value->>'key' = e->>'calendar';
    SELECT id INTO STRICT category_id FROM calendars WHERE user_id = auth.uid() AND name = category_name;
    INSERT INTO calendar_events(user_id, calendar_id, title, kind, start_date, end_date,
      start_time, end_time, color, notes, location, recurrence, excluded_dates, needs_review, source, import_key)
    VALUES(auth.uid(), category_id, e->>'title', e->>'kind', (e->>'start_date')::date, (e->>'end_date')::date,
      e->>'start_time', e->>'end_time', e->>'color', coalesce(e->>'notes',''), coalesce(e->>'location',''),
      nullif(e->'recurrence', 'null'::jsonb), ARRAY(SELECT jsonb_array_elements_text(e->'excluded_dates')::date),
      coalesce((e->>'needs_review')::boolean, false), payload->>'source', e->>'key')
    ON CONFLICT (user_id, source, import_key) DO NOTHING;
    GET DIAGNOSTICS affected = ROW_COUNT;
    inserted_events := inserted_events + affected;
  END LOOP;
  FOR n IN SELECT value FROM jsonb_array_elements(payload->'notes') LOOP
    INSERT INTO calendar_notes(user_id, scope, period_start, content, needs_review, source)
      VALUES(auth.uid(), n->>'scope', (n->>'period_start')::date, n->>'content',
        coalesce((n->>'needs_review')::boolean, false), payload->>'source')
      ON CONFLICT (user_id, scope, period_start) DO NOTHING;
    GET DIAGNOSTICS affected = ROW_COUNT;
    inserted_notes := inserted_notes + affected;
  END LOOP;
  RETURN jsonb_build_object('events', inserted_events, 'notes', inserted_notes);
END; $$;
REVOKE ALL ON FUNCTION public.import_calendar(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.import_calendar(jsonb) TO authenticated;

-- Detach one occurrence without a partially saved series or duplicate event.
CREATE FUNCTION public.save_calendar_occurrence(series_id uuid, occurrence_date date, replacement jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  UPDATE calendar_events SET excluded_dates = array_append(excluded_dates, occurrence_date)
    WHERE id = series_id AND user_id = auth.uid() AND recurrence IS NOT NULL
      AND NOT occurrence_date = ANY(excluded_dates);
  IF NOT FOUND THEN RAISE EXCEPTION 'This occurrence changed. Reload the calendar and try again.'; END IF;
  INSERT INTO calendar_events(user_id, calendar_id, title, kind, start_date, end_date,
    start_time, end_time, color, notes, location, needs_review, source)
  VALUES(auth.uid(), (replacement->>'calendar_id')::uuid, replacement->>'title', replacement->>'kind',
    (replacement->>'start_date')::date, (replacement->>'end_date')::date,
    replacement->>'start_time', replacement->>'end_time', replacement->>'color',
    coalesce(replacement->>'notes',''), coalesce(replacement->>'location',''),
    coalesce((replacement->>'needs_review')::boolean, false), replacement->>'source');
END; $$;
REVOKE ALL ON FUNCTION public.save_calendar_occurrence(uuid, date, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_calendar_occurrence(uuid, date, jsonb) TO authenticated;
