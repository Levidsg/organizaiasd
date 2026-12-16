-- Assinaturas de Web Push (um registro por aparelho/navegador).
-- Acesso só pelo servidor com a SUPABASE_SERVICE_ROLE_KEY: RLS ligado e
-- nenhuma política pública, então a chave anônima não lê nem grava aqui.
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
