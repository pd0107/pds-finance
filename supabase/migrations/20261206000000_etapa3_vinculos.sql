-- Etapa 3: regras de consistência entre pagamentos no extrato e faturas.
--
-- 1. Só um lançamento do tipo "pagamento de fatura" pode ser vinculado a uma fatura.
-- 2. A soma dos vínculos de um pagamento não pode passar do valor pago.
--    (Uma fatura pode receber mais do que o total: o app mostra o excedente.)
-- 3. Um pagamento já vinculado não pode mudar de tipo nem ficar menor que o vinculado.

create function public.verificar_vinculo_pagamento() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_tipo      text;
  v_valor     bigint;
  v_vinculado bigint;
begin
  select tipo, valor_centavos into v_tipo, v_valor
    from public.lancamento where id = new.lancamento_id;
  if v_tipo is distinct from 'pagamento_fatura' then
    raise exception 'vinculo_exige_pagamento_fatura' using errcode = '23514';
  end if;

  select coalesce(sum(valor_centavos), 0) into v_vinculado
    from public.pagamento_fatura
   where lancamento_id = new.lancamento_id and id <> new.id;
  if v_vinculado + new.valor_centavos > -v_valor then
    raise exception 'vinculo_excede_pagamento' using errcode = '23514';
  end if;
  return new;
end
$$;

create trigger verificar_vinculo_pagamento
  before insert or update on public.pagamento_fatura
  for each row execute function public.verificar_vinculo_pagamento();

create function public.verificar_lancamento_vinculado() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_vinculado bigint;
begin
  select coalesce(sum(valor_centavos), 0) into v_vinculado
    from public.pagamento_fatura where lancamento_id = new.id;
  if v_vinculado > 0 and (new.tipo <> 'pagamento_fatura' or -new.valor_centavos < v_vinculado) then
    raise exception 'lancamento_tem_vinculo' using errcode = '23514';
  end if;
  return new;
end
$$;

create trigger verificar_lancamento_vinculado
  before update of tipo, valor_centavos on public.lancamento
  for each row execute function public.verificar_lancamento_vinculado();

revoke all on function public.verificar_vinculo_pagamento() from public, anon;
revoke all on function public.verificar_lancamento_vinculado() from public, anon;
