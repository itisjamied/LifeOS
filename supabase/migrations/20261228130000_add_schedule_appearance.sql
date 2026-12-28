-- Save the edited entry and apply only its placement to related schedule entries
-- in one transaction. Exception dates and recurrence rules are never copied.
CREATE FUNCTION public.save_calendar_schedule_appearance(replacement jsonb, related_event_ids uuid[])
RETURNS SETOF public.calendar_events
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE original public.calendar_events; edited public.calendar_events;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in to save your calendar'; END IF;
  SELECT * INTO original FROM calendar_events
    WHERE id = (replacement->>'id')::uuid AND user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'This entry changed. Reload the calendar and try again.'; END IF;
  IF original.calendar_id <> (replacement->>'calendar_id')::uuid
     OR jsonb_array_length(coalesce(replacement->'images', '[]'::jsonb)) > 12
  THEN RAISE EXCEPTION 'Save calendar changes before matching a schedule.'; END IF;

  UPDATE calendar_events SET
    title = replacement->>'title', kind = replacement->>'kind',
    start_date = (replacement->>'start_date')::date, end_date = (replacement->>'end_date')::date,
    start_time = replacement->>'start_time', end_time = replacement->>'end_time',
    color = replacement->>'color', notes = coalesce(replacement->>'notes', ''),
    location = coalesce(replacement->>'location', ''),
    recurrence = nullif(replacement->'recurrence', 'null'::jsonb),
    excluded_dates = ARRAY(SELECT jsonb_array_elements_text(replacement->'excluded_dates')::date),
    needs_review = coalesce((replacement->>'needs_review')::boolean, false),
    images = coalesce(replacement->'images', '[]'::jsonb),
    display = coalesce(replacement->>'display', 'auto')
  WHERE id = original.id AND user_id = auth.uid()
  RETURNING * INTO edited;

  RETURN NEXT edited;
  RETURN QUERY UPDATE calendar_events SET display = edited.display
    WHERE id = ANY(related_event_ids) AND id <> edited.id
      AND user_id = auth.uid() AND calendar_id = edited.calendar_id AND start_time IS NULL
    RETURNING *;
END; $$;
REVOKE ALL ON FUNCTION public.save_calendar_schedule_appearance(jsonb, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_calendar_schedule_appearance(jsonb, uuid[]) TO authenticated;
