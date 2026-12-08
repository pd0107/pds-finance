-- Projetos novos do Supabase não concedem acesso automático às tabelas de "public".
-- O usuário logado (authenticated) precisa de permissão explícita; a política RLS "dono"
-- continua limitando cada linha ao próprio user_id. O papel anon segue sem acesso.
do $$
declare t text;
begin
  foreach t in array array[
    'categoria', 'categoria_investimento', 'favorecido', 'cartao', 'recorrencia', 'importacao',
    'lancamento', 'fatura', 'compra_cartao', 'pagamento_fatura', 'regra'
  ] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

grant usage on schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
