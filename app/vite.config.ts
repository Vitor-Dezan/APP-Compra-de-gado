import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * App publicado (build com Supabase): qualquer um consegue baixar os arquivos,
 * então as premissas de custo e os parceiros de exemplo ficam de fora. Eles
 * vêm do banco depois do login (src/dados/empresa.ts).
 */
export const semDadosDaEmpresa: Plugin = {
  name: 'sem-dados-da-empresa',
  enforce: 'pre',
  load(id) {
    if (id.endsWith('/base-padrao-2027.json')) return '{}';
    if (id.endsWith('/dados/semente.ts')) return 'export async function semear() {}';
  },
};

export default defineConfig(({ command, mode }) => ({
  plugins: [
    command === 'build' && loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL ? semDadosDaEmpresa : null,
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // só faz diferença se um dia o link tiver trava por e-mail (Cloudflare Access)
      useCredentials: true,
      includeAssets: ['icone-180.png'],
      manifest: {
        name: 'Compra de Gado · Jotabasso',
        short_name: 'Compra Gado',
        description: 'Oportunidade, pesagem, negociação, GTA e desembarque',
        lang: 'pt-BR',
        start_url: '/',
        display: 'standalone',
        background_color: '#f5f7fa',
        theme_color: '#567751',
        icons: [
          { src: 'icone-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icone-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,png,svg,woff2}'] },
    }),
  ],
  // gerar o PDF passa de 5 s com o computador ocupado
  test: { environment: 'node', testTimeout: 20000 },
}));
