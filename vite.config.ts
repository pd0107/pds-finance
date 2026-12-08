/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const caminho = (relativo: string) => fileURLToPath(new URL(relativo, import.meta.url))

// `vite build --mode demo`: versão de portfólio, sem senha e sem servidor (ver src/demo/).
export default defineConfig(({ mode }) => ({
  // O cliente real (com endereço e chave do banco) nem entra no pacote da demonstração.
  resolve: mode === 'demo' ? { alias: [{ find: /^\.{1,2}\/lib\/supabase$/, replacement: caminho('./src/demo/supabaseDemo.ts') }] } : {},
  build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist' },
  plugins: [
    mode === 'demo' && {
      name: 'arquivos-da-demo',
      generateBundle(this: { emitFile: (a: { type: 'asset'; fileName: string; source: Uint8Array | string }) => void }) {
        this.emitFile({ type: 'asset', fileName: 'extrato-demo.pdf', source: readFileSync(caminho('./exemplos/extrato-demo.pdf')) })
        this.emitFile({ type: 'asset', fileName: 'vercel.json', source: readFileSync(caminho('./vercel.json'), 'utf8') })
      },
    },
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icone.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: "PD's finance",
        short_name: "PD's finance",
        description: 'Controle financeiro pessoal',
        lang: 'pt-BR',
        start_url: '/',
        display: 'standalone',
        background_color: '#f3f1ed',
        theme_color: '#f3f1ed',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Só os arquivos do app ficam em cache. Dados financeiros (chamadas ao Supabase) nunca são guardados pelo service worker.
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2}'],
        // O leitor de PDF (pdf.js) também fica em cache, para importar mesmo com internet instável.
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/\.pdf$/],
      },
    }),
  ],
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 20000,
  },
}))
