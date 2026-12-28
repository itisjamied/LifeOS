-- Images live in a private bucket. Events store metadata, never public or expiring URLs.
CREATE FUNCTION public.valid_calendar_images(images jsonb, owner_id uuid)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE image jsonb;
BEGIN
  IF jsonb_typeof(images) IS DISTINCT FROM 'array' OR jsonb_array_length(images) > 12 THEN RETURN false; END IF;
  FOR image IN SELECT value FROM jsonb_array_elements(images) LOOP
    IF jsonb_typeof(image) IS DISTINCT FROM 'object'
       OR jsonb_typeof(image->'id') IS DISTINCT FROM 'string'
       OR (image->>'id') !~ '^[0-9a-f-]{36}$'
       OR jsonb_typeof(image->'file_name') IS DISTINCT FROM 'string'
       OR length(image->>'file_name') NOT BETWEEN 1 AND 255
       OR coalesce(image->>'mime_type', '') NOT IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif')
       OR jsonb_typeof(image->'file_size') IS DISTINCT FROM 'number'
       OR (image->>'file_size')::numeric NOT BETWEEN 1 AND 10485760
       OR jsonb_typeof(image->'storage_path') IS DISTINCT FROM 'string'
       OR split_part(image->>'storage_path', '/', 1) <> owner_id::text
       OR (image->>'storage_path') !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|gif)$'
    THEN RETURN false; END IF;
  END LOOP;
  RETURN true;
EXCEPTION WHEN OTHERS THEN RETURN false;
END; $$;

ALTER TABLE public.calendar_events ADD COLUMN images jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.calendar_events ADD CONSTRAINT calendar_event_images_valid
  CHECK (public.valid_calendar_images(images, user_id));

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('calendar-images', 'calendar-images', false, 10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "own calendar images read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'calendar-images' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "own calendar images insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'calendar-images' AND (storage.foldername(name))[1] = auth.uid()::text);
-- A detached occurrence can share its series' poster. Never delete a still-referenced image.
CREATE POLICY "unused own calendar images delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'calendar-images' AND (storage.foldername(name))[1] = auth.uid()::text
    AND NOT EXISTS (SELECT 1 FROM public.calendar_events e
      WHERE e.user_id = auth.uid() AND e.images @> jsonb_build_array(jsonb_build_object('storage_path', name))));

CREATE OR REPLACE FUNCTION public.save_calendar_occurrence(series_id uuid, occurrence_date date, replacement jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  UPDATE calendar_events SET excluded_dates = array_append(excluded_dates, occurrence_date)
    WHERE id = series_id AND user_id = auth.uid() AND recurrence IS NOT NULL
      AND NOT occurrence_date = ANY(excluded_dates);
  IF NOT FOUND THEN RAISE EXCEPTION 'This occurrence changed. Reload the calendar and try again.'; END IF;
  INSERT INTO calendar_events(user_id, calendar_id, title, kind, start_date, end_date,
    start_time, end_time, color, notes, location, needs_review, source, images)
  VALUES(auth.uid(), (replacement->>'calendar_id')::uuid, replacement->>'title', replacement->>'kind',
    (replacement->>'start_date')::date, (replacement->>'end_date')::date,
    replacement->>'start_time', replacement->>'end_time', replacement->>'color',
    coalesce(replacement->>'notes',''), coalesce(replacement->>'location',''),
    coalesce((replacement->>'needs_review')::boolean, false), replacement->>'source',
    coalesce(replacement->'images', '[]'::jsonb));
END; $$;
