// Gera os ícones PNG do app a partir de public/icone.svg (o SVG já tem fundo e margem de segurança).
import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

const fundo = { background: '#302023' }
export default defineConfig({
  preset: {
    ...minimal2023Preset,
    transparent: { ...minimal2023Preset.transparent, padding: 0 },
    maskable: { ...minimal2023Preset.maskable, padding: 0, resizeOptions: fundo },
    apple: { ...minimal2023Preset.apple, padding: 0, resizeOptions: fundo },
  },
  images: ['public/icone.svg'],
})
