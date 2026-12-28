CREATE TABLE public.daily_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  photo_date date NOT NULL,
  storage_path text NOT NULL,
  file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 255),
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif')),
  file_size integer NOT NULL CHECK (file_size BETWEEN 1 AND 10485760),
  caption text NOT NULL DEFAULT '' CHECK (length(caption) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, photo_date), UNIQUE (storage_path),
  CHECK (storage_path ~ ('^' || user_id::text || '/' || photo_date::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|gif)$'))
);
ALTER TABLE public.daily_photos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own daily photos" ON public.daily_photos FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE TRIGGER daily_photos_updated_at BEFORE UPDATE ON public.daily_photos
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('daily-photos', 'daily-photos', false, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;
CREATE POLICY "own daily photo files read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'daily-photos' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "own daily photo files insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'daily-photos' AND (storage.foldername(name))[1] = auth.uid()::text
    AND name ~ '^[0-9a-f-]{36}/[0-9]{4}-[0-9]{2}-[0-9]{2}/[0-9a-f-]{36}\.(jpg|png|webp|gif)$');
CREATE POLICY "unused own daily photo files delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'daily-photos' AND (storage.foldername(name))[1] = auth.uid()::text
    AND NOT EXISTS (SELECT 1 FROM public.daily_photos p WHERE p.user_id = auth.uid() AND p.storage_path = name));
