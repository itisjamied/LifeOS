-- Preserve existing placement before retiring the legacy type/review controls.
UPDATE public.calendar_events SET
  display = CASE WHEN kind = 'observance' AND display = 'auto' AND start_time IS NULL AND jsonb_array_length(images) = 0 THEN 'header' ELSE display END,
  kind = 'event', needs_review = false;
UPDATE public.calendar_notes SET needs_review = false;

-- Birthday reminders are distinct from birthday parties and timed appointments.
UPDATE public.calendar_events e SET
  title = coalesce(nullif(btrim(regexp_replace(
    regexp_replace(replace(e.title, '🎂', ''), $p$^\s*birthday\s*(of\s+|for\s+|[:—–-]\s*)$p$, '', 'i'),
    $p$(['’]s)?\s+(\d+(st|nd|rd|th)\s+)?birthday\s*[!.]?$p$, '', 'i'
  )), ''), e.title),
  display = 'header', color = '#dc2626'
FROM public.calendars c
WHERE e.calendar_id = c.id AND e.user_id = c.user_id
  AND c.name ~* '\mbirthdays?\M'
  AND e.start_time IS NULL AND e.start_date = e.end_date
  AND e.title !~* '\m(party|dinner|brunch|celebration|celebrate|drinks|lunch|trip|weekend)\M';
