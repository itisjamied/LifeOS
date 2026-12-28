-- Library media is hotlinked with attribution. GIPHY stores only a stable ID;
-- current media URLs are resolved directly from GIPHY each time it is displayed.
CREATE OR REPLACE FUNCTION public.valid_calendar_images(images jsonb, owner_id uuid)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE image jsonb;
BEGIN
  IF jsonb_typeof(images) IS DISTINCT FROM 'array' OR jsonb_array_length(images) > 12 THEN RETURN false; END IF;
  FOR image IN SELECT value FROM jsonb_array_elements(images) LOOP
    IF jsonb_typeof(image) IS DISTINCT FROM 'object'
       OR jsonb_typeof(image->'id') IS DISTINCT FROM 'string'
       OR (image->>'id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       OR jsonb_typeof(image->'file_name') IS DISTINCT FROM 'string'
       OR length(image->>'file_name') NOT BETWEEN 1 AND 255
    THEN RETURN false; END IF;
    IF image ? 'source' THEN
      IF coalesce(image->>'source', '') NOT IN ('giphy', 'unsplash')
         OR jsonb_typeof(image->'source_id') IS DISTINCT FROM 'string'
         OR (image->>'source_id') !~ '^[A-Za-z0-9_-]{1,100}$'
         OR image ? 'storage_path'
      THEN RETURN false; END IF;
      IF image->>'source' = 'giphy' THEN
        IF image ? 'url' OR image ? 'preview' THEN RETURN false; END IF;
      ELSE
        IF jsonb_typeof(image->'url') IS DISTINCT FROM 'string'
           OR (image->>'url') !~ '^https://images[.]unsplash[.]com/[^[:space:]]+$'
           OR jsonb_typeof(image->'author') IS DISTINCT FROM 'string'
           OR length(image->>'author') NOT BETWEEN 1 AND 255
           OR jsonb_typeof(image->'author_url') IS DISTINCT FROM 'string'
           OR (image->>'author_url') !~ '^https://unsplash[.]com/[@][^[:space:]]+$'
           OR jsonb_typeof(image->'page_url') IS DISTINCT FROM 'string'
           OR (image->>'page_url') !~ '^https://unsplash[.]com/photos/[^[:space:]]+$'
        THEN RETURN false; END IF;
      END IF;
    ELSE
      IF jsonb_typeof(image->'mime_type') IS DISTINCT FROM 'string'
         OR coalesce(image->>'mime_type', '') NOT IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif')
         OR jsonb_typeof(image->'file_size') IS DISTINCT FROM 'number'
         OR (image->>'file_size')::numeric NOT BETWEEN 1 AND 10485760
         OR jsonb_typeof(image->'storage_path') IS DISTINCT FROM 'string'
         OR split_part(image->>'storage_path', '/', 1) <> owner_id::text
         OR (image->>'storage_path') !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|gif)$'
      THEN RETURN false; END IF;
    END IF;
  END LOOP;
  RETURN true;
EXCEPTION WHEN OTHERS THEN RETURN false;
END; $$;
