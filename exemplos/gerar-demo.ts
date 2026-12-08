// Gera o extrato fictício oferecido na demonstração: node exemplos/gerar-demo.ts
import { writeFileSync } from 'node:fs'
import { extratoItauFicticio } from '../tests/apoio/itauFicticio.ts'

writeFileSync(
  new URL('./extrato-demo.pdf', import.meta.url),
  extratoItauFicticio({
    inicio: '2026-12-01',
    fim: '2026-12-07',
    saldoAnterior: 250000,
    semSaldo: [],
    movimentos: [
      { data: '2026-12-02', natureza: 'PIX RECEBIDO', descricao: 'CLIENTE EXEMPLO', valor: 45000 },
      { data: '2026-12-03', natureza: 'COMPRA DÉBITO', descricao: 'FEIRA DO BAIRRO', valor: -6350 },
      { data: '2026-12-04', natureza: 'COMPRA DÉBITO', descricao: 'CAFETERIA EXEMPLO', valor: -1890 },
      { data: '2026-12-05', natureza: 'SAÍDA', descricao: 'APLICACAO COFRINHOS', valor: -20000 },
      { data: '2026-12-06', natureza: 'PIX ENVIADO', descricao: 'PESSOA DE EXEMPLO', valor: -7500 },
      { data: '2026-12-07', natureza: 'PAGAMENTO DE BOLETO', descricao: 'INTERNET EXEMPLO', valor: -11990 },
    ],
  }),
)
