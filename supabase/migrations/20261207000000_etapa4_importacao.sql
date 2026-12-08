-- Etapa 4: confirmar uma importação de uma vez só.
--
-- Grava a importação (hash, período, saldos) e os lançamentos revisados numa única transação:
-- ou entra tudo, ou nada. Roda com as permissões de quem chama (security invoker),
-- então as regras de acesso (RLS) e todos os checks das tabelas continuam valendo.
-- O hash é único por usuário: o mesmo arquivo não pode ser importado duas vezes.

create function public.confirmar_importacao(p_importacao jsonb, p_lancamentos jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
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

  insert into public.lancamento (importacao_id, data, descricao_original, valor_centavos, tipo,
                                 forma_pagamento, categoria_id, categoria_investimento_id, confianca, origem)
  select v_id,
         (e->>'data')::date,
         e->>'descricao_original',
         (e->>'valor_centavos')::bigint,
         e->>'tipo',
         coalesce(e->>'forma_pagamento', 'outro'),
         (e->>'categoria_id')::uuid,
         (e->>'categoria_investimento_id')::uuid,
         coalesce(e->>'confianca', 'ok'),
         'pdf'
    from jsonb_array_elements(coalesce(p_lancamentos, '[]'::jsonb)) as e;

  return v_id;
end
$$;

revoke all on function public.confirmar_importacao(jsonb, jsonb) from public, anon;
grant execute on function public.confirmar_importacao(jsonb, jsonb) to authenticated;
