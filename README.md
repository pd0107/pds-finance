# PD's finance

App de controle financeiro pessoal (PWA instalável), em português e em reais, feito com React, TypeScript, Vite e Supabase.

**Use agora:** https://pds-finance-demo.vercel.app — sem cadastro nem senha. Começa vazio (há um botão para ver com dados de exemplo) e os dados ficam só no seu navegador.

```bash
npm install
npm run dev:demo   # roda essa mesma versão no seu computador, sem banco de dados
```

## O que ele faz

- **Visão geral do mês:** gastos, aportes, quanto falta pagar nos cartões, distribuição por categoria (tocar num valor mostra os
  lançamentos que o formam), pendências, evolução dos últimos 6 meses e maiores variações em relação ao mês anterior. Meses
  incompletos aparecem como "Parcial", com o motivo.
- **Importar extrato:** PDF de conta corrente lido **no próprio aparelho** (o arquivo nunca é enviado). Leitor específico do
  Itaú, conferência do saldo dia a dia, aviso de PDF escaneado, detecção de arquivo e de lançamentos repetidos, revisão antes de salvar.
- **Classificação:** regras "aplicar a futuros", contas suas (transferência própria) e investimentos por nome, palavras-chave.
  Pix é só forma de pagamento. Nada de IA externa.
- **Cartões:** fatura só com o total ou com compras detalhadas ("Cartão sem detalhamento" para o resto), pagamentos parciais,
  pagamento sem fatura vira pendência.
- **Investimentos:** categorias próprias, "Aportes menos retiradas" ou "Total pago", arquivar sem perder o histórico.
- **Gastos do dia a dia:** lista com filtros e contas recorrentes (previstas não somam; vinculadas, somam).
- **Backup:** JSON completo e CSV (Excel/Planilhas) em Ajustes.

Critério do mês: conta pela data do lançamento; cartão pelo mês de referência da fatura; estorno abate no mês em que aparece.

## Segurança e privacidade

- Acesso só por senha. Por baixo há um usuário fixo e invisível (`acesso@financas.local`, ou `VITE_EMAIL_ACESSO`); nada é
  enviado para esse endereço. Sem cadastro público.
- RLS em todas as tabelas (testado): sem a senha o banco devolve 0 linhas e recusa gravações.
- O PDF é lido no aparelho. O servidor guarda só os lançamentos confirmados, o período, os saldos e o hash SHA-256 do arquivo.
- O service worker guarda em cache só os arquivos do app, nunca dados financeiros.
- Os dados ficam criptografados em repouso no Supabase, mas não há criptografia ponta a ponta.

## Rodar a versão completa (Supabase local, precisa do Docker)

```bash
npm install
npx supabase start          # sobe o banco local e aplica supabase/migrations
npx supabase status         # mostra API_URL e ANON_KEY
cp .env.example .env.local  # cole a ANON_KEY
npm run dev                 # http://localhost:5173
```

Defina sua senha local no Studio (http://127.0.0.1:54323 → Authentication → Add user): e-mail `acesso@financas.local`, a senha
que quiser (mínimo de 12 caracteres) e "Auto confirm" marcado.

`npm run producao` gera o build e serve em http://localhost:4173 (para conferir PWA e instalação).

## Testes

```bash
npm test             # cálculos, leitura de PDF (PDFs fictícios gerados na hora), classificação, recorrências, backup
npm run test:rls     # segurança e regras do banco contra o Supabase local
AMOSTRA_ITAU="/caminho/extrato.pdf" npm run test:amostra   # opcional: confere o leitor contra um extrato real, sem mostrar valores
```

Os PDFs de exemplo em `exemplos/` são fictícios (`node exemplos/gerar.ts` recria). Nenhum extrato real fica no projeto.

## Publicar (uso real no PC e no celular)

1. Crie um projeto em supabase.com, região **South America (São Paulo)**.
2. Aplique as migrações: `npx supabase link --project-ref <ref>` e depois `npx supabase db push`.
3. Em Authentication → Sign In / Providers: **desative "Allow new users to sign up"** e "Confirm email".
   Em Authentication → Policies (ou Password security): senha mínima de **12** caracteres.
4. Em Authentication → Users → Add user: e-mail `acesso@financas.local` e **a sua senha**.
5. Publique o front-end (Vercel, Netlify ou Cloudflare Pages) com `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
   Comando de build: `npm run build`; pasta: `dist`. As rotas já estão configuradas (`public/_redirects` e `vercel.json`).
6. Em Authentication → URL Configuration: coloque a URL publicada em Site URL.
7. No celular: abra a URL → Ajustes → "Instalar no celular" mostra o passo a passo (iPhone: Compartilhar → Adicionar à Tela
   de Início; Android: menu → Instalar app).

Para trocar ou recuperar a senha: Authentication → Users → o usuário → editar. Os dados não se perdem.

A chave anon é pública por natureza; a proteção vem da senha + RLS. **Nunca** coloque a `service_role` no front-end.
Como a senha é a única barreira, use uma senha longa (de preferência gerada por um gerenciador de senhas).

**Plano gratuito do Supabase:** projetos sem uso por 7 dias são pausados. Se o app parar de carregar, entre no painel do
Supabase e clique em "Restore". Os dados continuam lá; mesmo assim, baixe o backup de vez em quando (Ajustes → Backup).
