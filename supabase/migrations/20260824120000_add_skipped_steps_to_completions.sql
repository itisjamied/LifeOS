ALTER TABLE public.completions
ADD COLUMN IF NOT EXISTS skipped_steps JSONB NOT NULL DEFAULT '[]'::jsonb;

UPDATE public.completions
SET skipped_steps = '[]'::jsonb
WHERE skipped_steps IS NULL;
