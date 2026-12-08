// Traduz os erros mais comuns do Supabase para mensagens em português.
export function mensagemDeErro(erro: unknown): string {
  const e = erro as { message?: string; code?: string } | null
  const msg = e?.message ?? ''
  if (/fatura_cartao_id_mes_referencia_key/.test(msg)) return 'Este cartão já tem fatura nesse mês.'
  if (/importacao_user_id_hash_arquivo_key/.test(msg)) return 'Este arquivo já foi importado.'
  if (e?.code === '23505') return 'Já existe um item com esse nome.'
  if (/vinculo_excede_pagamento/.test(msg)) return 'O valor passa do que sobrou desse pagamento.'
  if (/vinculo_exige_pagamento_fatura/.test(msg)) return 'Só um lançamento do tipo "Pagamento de fatura" pode ser vinculado.'
  if (/lancamento_tem_vinculo/.test(msg))
    return 'Este pagamento está vinculado a uma fatura. Desfaça o vínculo na aba Cartões antes de mudar o tipo ou reduzir o valor.'
  if (/compra_cartao_fatura_id_user_id_fkey|fatura_cartao_id_user_id_fkey/.test(msg) && e?.code === '23503')
    return 'Este cartão ainda tem faturas. Arquive-o em vez de excluir.'
  if (/invalid login credentials/i.test(msg)) return 'E-mail ou senha incorretos.'
  if (/email not confirmed/i.test(msg)) return 'Este e-mail ainda não foi confirmado.'
  if (/failed to fetch|network/i.test(msg)) return 'Sem conexão com o servidor. Verifique sua internet.'
  if (/row-level security|permission denied/i.test(msg)) return 'Acesso negado. Entre novamente.'
  return msg ? `Erro: ${msg}` : 'Algo deu errado. Tente novamente.'
}
