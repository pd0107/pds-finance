-- Etapa 0: primeira tabela e o padrão de segurança que todas as próximas vão seguir.
--
-- Padrão para TODA tabela com dados do usuário:
--   1. coluna user_id com default auth.uid()
--   2. RLS ligado
--   3. política "dono": só enxerga/altera as próprias linhas (exige estar logado com a senha)
--   4. nenhum privilégio para o papel anon (sem login)

create table public.categoria (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome         text not null check (char_length(btrim(nome)) between 1 and 60),
  arquivada_em timestamptz,
  criado_em    timestamptz not null default now()
);

create unique index categoria_nome_unico on public.categoria (user_id, lower(btrim(nome)));

alter table public.categoria enable row level security;

create policy dono on public.categoria
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.categoria from anon;
