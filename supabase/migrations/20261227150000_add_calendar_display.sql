-- Display choices leave dates, recurrence and calendar ownership unchanged.
ALTER TABLE public.calendar_events ADD COLUMN display text NOT NULL DEFAULT 'auto'
  CHECK (display IN ('auto', 'event', 'header', 'background'));

CREATE OR REPLACE FUNCTION public.save_calendar_occurrence(series_id uuid, occurrence_date date, replacement jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  UPDATE calendar_events SET excluded_dates = array_append(excluded_dates, occurrence_date)
    WHERE id = series_id AND user_id = auth.uid() AND recurrence IS NOT NULL
      AND NOT occurrence_date = ANY(excluded_dates);
  IF NOT FOUND THEN RAISE EXCEPTION 'This occurrence changed. Reload the calendar and try again.'; END IF;
  INSERT INTO calendar_events(user_id, calendar_id, title, kind, start_date, end_date,
    start_time, end_time, color, notes, location, needs_review, source, images, display)
  VALUES(auth.uid(), (replacement->>'calendar_id')::uuid, replacement->>'title', replacement->>'kind',
    (replacement->>'start_date')::date, (replacement->>'end_date')::date,
    replacement->>'start_time', replacement->>'end_time', replacement->>'color',
    coalesce(replacement->>'notes',''), coalesce(replacement->>'location',''),
    coalesce((replacement->>'needs_review')::boolean, false), replacement->>'source',
    coalesce(replacement->'images', '[]'::jsonb), coalesce(replacement->>'display', 'auto'));
END; $$;

CREATE OR REPLACE FUNCTION public.import_calendar(payload jsonb) RETURNS jsonb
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
      start_time, end_time, color, notes, location, recurrence, excluded_dates, needs_review, source, import_key, display)
    VALUES(auth.uid(), category_id, e->>'title', e->>'kind', (e->>'start_date')::date, (e->>'end_date')::date,
      e->>'start_time', e->>'end_time', e->>'color', coalesce(e->>'notes',''), coalesce(e->>'location',''),
      nullif(e->'recurrence', 'null'::jsonb), ARRAY(SELECT jsonb_array_elements_text(e->'excluded_dates')::date),
      coalesce((e->>'needs_review')::boolean, false), payload->>'source', e->>'key', coalesce(e->>'display', 'auto'))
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
