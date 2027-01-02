import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { semDadosDaEmpresa } from './vite.config.ts';

/** Orçamento da pecuária: outro site, com link próprio, usando o mesmo código e a mesma base. */
export default defineConfig(({ command, mode }) => ({
  root: 'orcamento',
  envDir: import.meta.dirname,
  publicDir: '../public',
  build: { outDir: '../dist-orcamento', emptyOutDir: true },
  plugins: [
    command === 'build' && loadEnv(mode, import.meta.dirname, 'VITE_').VITE_SUPABASE_URL ? semDadosDaEmpresa : null,
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Orçamento · Jotabasso',
        short_name: 'Orçamento',
        description: 'Rebanho, insumos, dietas, áreas e protocolos do ano',
        lang: 'pt-BR',
        start_url: '/',
        display: 'standalone',
        background_color: '#f5f6f7',
        theme_color: '#567751',
        icons: [
          { src: 'icone-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icone-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,png,svg,woff2}'] },
    }),
  ],
}));
