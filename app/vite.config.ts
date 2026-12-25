import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // o link publicado é protegido por e-mail: o manifesto precisa ir com o login
      useCredentials: true,
      includeAssets: ['icone-180.png'],
      manifest: {
        name: 'Compra de Gado · Jotabasso',
        short_name: 'Compra Gado',
        description: 'Oportunidade, pesagem, negociação, GTA e desembarque',
        lang: 'pt-BR',
        start_url: '/',
        display: 'standalone',
        background_color: '#FBF4E1',
        theme_color: '#3B2610',
        icons: [
          { src: 'icone-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icone-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,png,svg,woff2}'] },
    }),
  ],
  test: { environment: 'node' },
});
