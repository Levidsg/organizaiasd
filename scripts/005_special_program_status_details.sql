-- Programas especiais: andamento de cada parte e texto livre de detalhes.
ALTER TABLE public.program_items
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'aguardando'
    CHECK (status IN ('aguardando', 'em_andamento', 'finalizado')),
  ADD COLUMN IF NOT EXISTS details TEXT NOT NULL DEFAULT '';

-- Faz a API do Supabase enxergar as colunas novas na hora.
NOTIFY pgrst, 'reload schema';
