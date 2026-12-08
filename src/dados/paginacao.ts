import type { SupabaseClient } from '@supabase/supabase-js'

export const PAGINA = 1000 // limite padrão de linhas por consulta no Supabase (max_rows)

/** Busca todas as linhas de uma tabela, em páginas: sem isso, o Supabase cortaria em 1.000 linhas sem avisar. */
export async function buscarTodasAsLinhas(cliente: SupabaseClient, tabela: string, colunas = '*'): Promise<Record<string, unknown>[]> {
  const linhas: Record<string, unknown>[] = []
  for (let inicio = 0; ; inicio += PAGINA) {
    const { data, error } = await cliente
      .from(tabela)
      .select(colunas)
      .order('id')
      .range(inicio, inicio + PAGINA - 1)
    if (error) throw error
    const pagina = (data ?? []) as unknown as Record<string, unknown>[]
    linhas.push(...pagina)
    if (pagina.length < PAGINA) return linhas
  }
}
