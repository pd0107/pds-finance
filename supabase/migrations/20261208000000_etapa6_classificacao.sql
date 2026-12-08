-- Etapa 6: classificação por regras e vínculo de fatura já na importação.

-- Uma regra por descrição: "aplicar a futuros" de novo sobre a mesma descrição atualiza a regra.
alter table public.regra add constraint regra_user_id_padrao_descricao_key unique (user_id, padrao_descricao);

-- Nomes de favorecidos sempre normalizados pelo app; o banco só garante que não fiquem vazios.
alter table public.favorecido add constraint favorecido_nome_sem_espacos check (nome_normalizado = btrim(nome_normalizado));

-- confirmar_importacao passa a aceitar, em cada lançamento, a fatura que ele pagou (fatura_id).
-- O vínculo é gravado na mesma transação; os gatilhos da etapa 3 continuam validando tipo e valor.
create or replace function public.confirmar_importacao(p_importacao jsonb, p_lancamentos jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id   uuid;
  v_lanc uuid;
  e      jsonb;
begin
  insert into public.importacao (hash_arquivo, nome_arquivo, periodo_inicio, periodo_fim,
                                 saldo_inicial_centavos, saldo_final_centavos)
  values (
    p_importacao->>'hash_arquivo',
    p_importacao->>'nome_arquivo',
    (p_importacao->>'periodo_inicio')::date,
    (p_importacao->>'periodo_fim')::date,
    (p_importacao->>'saldo_inicial_centavos')::bigint,
    (p_importacao->>'saldo_final_centavos')::bigint
  )
  returning id into v_id;

  for e in select * from jsonb_array_elements(coalesce(p_lancamentos, '[]'::jsonb)) loop
    insert into public.lancamento (importacao_id, data, descricao_original, valor_centavos, tipo,
                                   forma_pagamento, categoria_id, categoria_investimento_id, confianca, origem)
    values (
      v_id,
      (e->>'data')::date,
      e->>'descricao_original',
      (e->>'valor_centavos')::bigint,
      e->>'tipo',
      coalesce(e->>'forma_pagamento', 'outro'),
      (e->>'categoria_id')::uuid,
      (e->>'categoria_investimento_id')::uuid,
      coalesce(e->>'confianca', 'ok'),
      'pdf'
    )
    returning id into v_lanc;

    if e->>'fatura_id' is not null then
      insert into public.pagamento_fatura (lancamento_id, fatura_id, valor_centavos)
      values (v_lanc, (e->>'fatura_id')::uuid, -(e->>'valor_centavos')::bigint);
    end if;
  end loop;

  return v_id;
end
$$;

revoke all on function public.confirmar_importacao(jsonb, jsonb) from public, anon;
grant execute on function public.confirmar_importacao(jsonb, jsonb) to authenticated;
