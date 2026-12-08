// Gera os PDFs fictícios desta pasta: node exemplos/gerar.ts
import { writeFileSync } from 'node:fs'
import { extratoFicticio, pdfSemTexto } from '../tests/apoio/gerarPdf.ts'

writeFileSync(new URL('./extrato-ficticio-nov-2026.pdf', import.meta.url), extratoFicticio())
writeFileSync(new URL('./escaneado-ficticio.pdf', import.meta.url), pdfSemTexto())
import { extratoItauFicticio } from '../tests/apoio/itauFicticio.ts'
writeFileSync(new URL('./extrato-itau-ficticio-nov-2026.pdf', import.meta.url), extratoItauFicticio())
import { MOVIMENTOS_FICTICIOS } from '../tests/apoio/itauFicticio.ts'
// Segundo extrato, de 10 a 16/11: os dias 10 a 12 repetem o anterior; 13/11 é novo.
writeFileSync(
  new URL('./extrato-itau-ficticio-sobreposto.pdf', import.meta.url),
  extratoItauFicticio({
    inicio: '2026-11-10',
    fim: '2026-11-16',
    saldoAnterior: 140114,
    semSaldo: [],
    movimentos: [
      ...MOVIMENTOS_FICTICIOS.filter((m) => m.data >= '2026-11-10'),
      { data: '2026-11-13', natureza: 'COMPRA DÉBITO', descricao: 'FARMACIA EXEMPLO', valor: -3290 },
    ],
  }),
)
// Dezembro: o mesmo Pix de novembro (para testar "aplicar a futuros") e um pagamento de cartão de R$ 250,00.
writeFileSync(
  new URL('./extrato-itau-ficticio-dez-2026.pdf', import.meta.url),
  extratoItauFicticio({
    inicio: '2026-12-01',
    fim: '2026-12-05',
    saldoAnterior: 186080,
    semSaldo: [],
    movimentos: [
      { data: '2026-12-02', natureza: 'PIX ENVIADO', descricao: 'MARIA DE TESTE DA', descricao2: 'SILVA', valor: -12000 },
      { data: '2026-12-03', natureza: 'PAGAMENTO DE FATURA', descricao: 'FATURA PAGA LOJA TESTE', valor: -25000 },
      { data: '2026-12-04', natureza: 'COMPRA DÉBITO', descricao: 'SUPERMERCADO EXEMPLO', valor: -8990 },
    ],
  }),
)
