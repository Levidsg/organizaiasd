-- Local do evento/comissão (aparece na agenda e nas notificações).
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS event_location TEXT;

-- Faz a API do Supabase enxergar a coluna nova na hora.
NOTIFY pgrst, 'reload schema';
