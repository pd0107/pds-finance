-- Etapa 1: modelo de dados completo do MVP.
--
-- Convenções:
--   * Valores em centavos (bigint). Em "lancamento" o sinal é o do extrato: + entrada, − saída.
--   * Meses de referência guardados como o dia 1 do mês (date).
--   * Toda tabela tem user_id + RLS "dono" + nenhum acesso para anon.
--   * Chaves estrangeiras compostas (id, user_id): impossível apontar para dados de outro usuário.
--   * Valores calculados (valor pago, saldo a pagar, situação, "sem detalhamento", mês parcial)
--     NÃO são guardados; o app calcula a partir destes dados.

alter table public.categoria add constraint categoria_id_user_unico unique (id, user_id);

-- Categorias de investimento ("Reserva de emergência", "Consórcio"…)
create table public.categoria_investimento (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome         text not null check (char_length(btrim(nome)) between 1 and 60),
  -- saldo:      mostra "Aportes menos retiradas"
  -- total_pago: mostra parcelas registradas e "Total pago" (ex.: consórcio)
  indicador    text not null default 'saldo' check (indicador in ('saldo', 'total_pago')),
  arquivada_em timestamptz,
  criado_em    timestamptz not null default now(),
  unique (id, user_id)
);
create unique index categoria_investimento_nome_unico on public.categoria_investimento (user_id, lower(btrim(nome)));

-- Estabelecimentos e favorecidos, com o papel que define o tipo de um Pix/TED.
create table public.favorecido (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome_normalizado text not null check (char_length(nome_normalizado) between 1 and 120),
  papel            text not null default 'comum' check (papel in ('comum', 'minha_conta', 'investimento')),
  criado_em        timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, nome_normalizado)
);

create table public.cartao (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  apelido        text not null check (char_length(btrim(apelido)) between 1 and 40),
  final          text check (final ~ '^[0-9]{4}$'),
  dia_fechamento smallint check (dia_fechamento between 1 and 31),
  dia_vencimento smallint check (dia_vencimento between 1 and 31),
  arquivado_em   timestamptz,
  criado_em      timestamptz not null default now(),
  unique (id, user_id)
);

create table public.recorrencia (
  id                      uuid primary key default gen_random_uuid(),
  user_id                 uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome                    text not null check (char_length(btrim(nome)) between 1 and 60),
  valor_esperado_centavos bigint not null check (valor_esperado_centavos > 0),
  dia_previsto            smallint not null check (dia_previsto between 1 and 31),
  meio                    text not null check (meio in ('conta', 'cartao')),
  cartao_id               uuid,
  categoria_id            uuid,
  ativa                   boolean not null default true,
  criado_em               timestamptz not null default now(),
  unique (id, user_id),
  foreign key (cartao_id, user_id) references public.cartao (id, user_id),
  foreign key (categoria_id, user_id) references public.categoria (id, user_id),
  check (meio = 'conta' or cartao_id is not null)
);

create table public.importacao (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid not null default auth.uid() references auth.users (id) on delete cascade,
  hash_arquivo           text not null check (hash_arquivo ~ '^[0-9a-f]{64}$'),
  nome_arquivo           text not null,
  periodo_inicio         date not null,
  periodo_fim            date not null,
  saldo_inicial_centavos bigint,
  saldo_final_centavos   bigint,
  criado_em              timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, hash_arquivo),
  check (periodo_fim >= periodo_inicio)
);

create table public.lancamento (
  id                        uuid primary key default gen_random_uuid(),
  user_id                   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  importacao_id             uuid,
  data                      date not null,
  descricao_original        text not null,
  valor_centavos            bigint not null check (valor_centavos <> 0),
  tipo                      text not null check (tipo in (
                              'despesa', 'receita', 'transferencia_propria', 'aporte',
                              'retirada', 'estorno', 'pagamento_fatura')),
  forma_pagamento           text not null default 'outro' check (forma_pagamento in (
                              'pix', 'debito', 'boleto', 'ted', 'tarifa', 'outro')),
  categoria_id              uuid,
  favorecido_id             uuid,
  recorrencia_id            uuid,
  categoria_investimento_id uuid,
  estorno_de_id             uuid,
  confianca                 text not null default 'ok' check (confianca in ('ok', 'incerta')),
  origem                    text not null default 'manual' check (origem in ('pdf', 'manual')),
  observacao                text,
  criado_em                 timestamptz not null default now(),
  unique (id, user_id),
  foreign key (importacao_id, user_id) references public.importacao (id, user_id) on delete cascade,
  foreign key (categoria_id, user_id) references public.categoria (id, user_id),
  foreign key (favorecido_id, user_id) references public.favorecido (id, user_id),
  foreign key (recorrencia_id, user_id) references public.recorrencia (id, user_id),
  foreign key (categoria_investimento_id, user_id) references public.categoria_investimento (id, user_id),
  foreign key (estorno_de_id, user_id) references public.lancamento (id, user_id),
  -- O sentido do dinheiro precisa combinar com o tipo.
  check (
    (tipo in ('despesa', 'aporte', 'pagamento_fatura') and valor_centavos < 0) or
    (tipo in ('receita', 'retirada', 'estorno') and valor_centavos > 0) or
    tipo = 'transferencia_propria'
  ),
  check (tipo not in ('aporte', 'retirada') or categoria_investimento_id is not null)
);
create index lancamento_data on public.lancamento (user_id, data);

create table public.fatura (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cartao_id            uuid not null,
  mes_referencia       date not null check (extract(day from mes_referencia) = 1),
  vencimento           date,
  valor_total_centavos bigint not null check (valor_total_centavos >= 0),
  criado_em            timestamptz not null default now(),
  unique (id, user_id),
  unique (cartao_id, mes_referencia),
  foreign key (cartao_id, user_id) references public.cartao (id, user_id)
);

-- Compras detalhadas de uma fatura. Valor + é compra, − é estorno/crédito.
create table public.compra_cartao (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  fatura_id       uuid not null,
  data            date not null,
  descricao       text not null,
  valor_centavos  bigint not null check (valor_centavos <> 0),
  categoria_id    uuid,
  recorrencia_id  uuid,
  estorno_de_id   uuid,
  parcela_numero  smallint check (parcela_numero > 0),
  parcela_total   smallint check (parcela_total > 0),
  criado_em       timestamptz not null default now(),
  unique (id, user_id),
  foreign key (fatura_id, user_id) references public.fatura (id, user_id) on delete cascade,
  foreign key (categoria_id, user_id) references public.categoria (id, user_id),
  foreign key (recorrencia_id, user_id) references public.recorrencia (id, user_id),
  foreign key (estorno_de_id, user_id) references public.compra_cartao (id, user_id),
  check (parcela_numero is null or parcela_numero <= parcela_total)
);

-- Vínculo entre um pagamento no extrato e uma fatura. Permite pagamento parcial
-- e um pagamento dividido entre faturas.
create table public.pagamento_fatura (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lancamento_id  uuid not null,
  fatura_id      uuid not null,
  valor_centavos bigint not null check (valor_centavos > 0),
  criado_em      timestamptz not null default now(),
  unique (lancamento_id, fatura_id),
  foreign key (lancamento_id, user_id) references public.lancamento (id, user_id) on delete cascade,
  foreign key (fatura_id, user_id) references public.fatura (id, user_id) on delete cascade
);

-- Regras aprendidas com as correções ("aplicar a futuros lançamentos").
create table public.regra (
  id                        uuid primary key default gen_random_uuid(),
  user_id                   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  favorecido_id             uuid,
  padrao_descricao          text,
  tipo                      text check (tipo in (
                              'despesa', 'receita', 'transferencia_propria', 'aporte',
                              'retirada', 'estorno', 'pagamento_fatura')),
  categoria_id              uuid,
  categoria_investimento_id uuid,
  criado_em                 timestamptz not null default now(),
  foreign key (favorecido_id, user_id) references public.favorecido (id, user_id) on delete cascade,
  foreign key (categoria_id, user_id) references public.categoria (id, user_id),
  foreign key (categoria_investimento_id, user_id) references public.categoria_investimento (id, user_id),
  check (favorecido_id is not null or padrao_descricao is not null)
);

-- Mesmo padrão de segurança em todas as tabelas novas.
do $$
declare
  t text;
begin
  foreach t in array array[
    'categoria_investimento', 'favorecido', 'cartao', 'recorrencia', 'importacao',
    'lancamento', 'fatura', 'compra_cartao', 'pagamento_fatura', 'regra'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy dono on public.%I for all to authenticated
         using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end
$$;
