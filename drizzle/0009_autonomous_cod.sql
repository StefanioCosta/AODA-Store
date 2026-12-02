-- Autonomous PostgreSQL auth & COD-only cleanup
ALTER TABLE public.profiles
  ALTER COLUMN id SET DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS password_hash text;

-- Ensure COD is enabled in store_settings
UPDATE public.store_settings
SET cod_enabled = true
WHERE id = 1;
