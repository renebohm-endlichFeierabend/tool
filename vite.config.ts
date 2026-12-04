import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { markeAusUmgebung } from './marke.config';

// COCKPIT=1: Fassung für das Cockpit auf dem eigenen Server (Speichern dort statt in
// Google Drive, Pfad /lehrertool/). Ohne die Variable unverändert die GitHub-Pages-Fassung.
const COCKPIT = process.env.COCKPIT === '1';
const BASE = COCKPIT ? '/lehrertool/' : (process.env.BASIS || '/tool/');
// Marke (MARKE=lfsm|ef, Vorgabe lfsm): Name, Farben, Schriften, siehe marke.config.ts
const MARKE = markeAusUmgebung();

export default defineConfig({
  base: BASE,
  define: { __COCKPIT__: JSON.stringify(COCKPIT), __MARKE__: JSON.stringify(MARKE.id) },
  plugins: [
    react(),
    {
      name: 'marke-html',
      transformIndexHtml: { order: 'pre' as const, handler: (html: string) => html
        .replace(/__MARKE_NAME__/g, MARKE.name).replace(/__MARKE_KURZ__/g, MARKE.kurz)
        .replace(/__MARKE_BESCHREIBUNG__/g, MARKE.beschreibung).replace(/__MARKE_THEME__/g, MARKE.themeColor)
        .replace('__MARKE_SCHRIFTEN__', MARKE.schriftenUrl)
        .replace('</head>', `<style>:root{--marke-primaer:${MARKE.primaer};--marke-primaer-dunkel:${MARKE.primaerDunkel};` +
          `--marke-fokus:${MARKE.fokus};--marke-seite:${MARKE.seite};--marke-text:${MARKE.text}}</style></head>`) },
    },
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'favicon-64.png'],
      manifest: {
        name: MARKE.name,
        short_name: MARKE.kurz,
        description: MARKE.beschreibung,
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        background_color: MARKE.seite,
        theme_color: MARKE.themeColor,
        icons: [
          { src: `${BASE}icon-192.png`, sizes: '192x192', type: 'image/png' },
          { src: `${BASE}icon-512.png`, sizes: '512x512', type: 'image/png' },
          { src: `${BASE}icon-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,mp3}'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: { cacheName: 'google-fonts-cache', expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: { cacheName: 'gstatic-fonts-cache', expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
          {
            urlPattern: /^https:\/\/www\.googleapis\.com\/.*/i,
            handler: 'NetworkFirst',
            options: { cacheName: 'google-api-cache' },
          },
        ],
      },
    }),
  ],
});
