import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import fs from 'node:fs';
import path from 'node:path';
import { markeAusUmgebung } from './marke.config';

// Veröffentlichungspfad (Vorgabe /tool/ wie auf GitHub Pages); die Cockpit-Fassung gibt es seit 2026-12-04 nicht mehr.
const BASE = process.env.BASIS || '/tool/';
// Marke (MARKE=lfsm|ef, Vorgabe lfsm): Name, Farben, Schriften, siehe marke.config.ts
const MARKE = markeAusUmgebung();
let ausgabe = 'dist';  // Ausgabeordner (gesetzt in configResolved, auch bei --outDir)

// Schriften: Google-Adresse (LFSM, wie bisher mit preconnect) oder eigene Datei relativ zur Basis (EF, ohne Aufruf bei Google)
function schriftenKopf(url: string): string {
  if (/^https:\/\/fonts\.googleapis\.com\//.test(url)) {
    return '<link rel="preconnect" href="https://fonts.googleapis.com" />\n    ' +
      '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />\n    ' + `<link href="${url}" rel="stylesheet" />`;
  }
  return `<link href="${BASE}${url.replace(/^\//, '')}" rel="stylesheet" />`;
}

export default defineConfig({
  base: BASE,
  define: { __MARKE__: JSON.stringify(MARKE.id), __MARKE_KONFIG__: JSON.stringify(MARKE.konfig) },
  plugins: [
    react(),
    {
      name: 'marke-html',
      transformIndexHtml: { order: 'pre' as const, handler: (html: string) => html
        .replace(/__MARKE_NAME__/g, MARKE.name).replace(/__MARKE_KURZ__/g, MARKE.kurz)
        .replace(/__MARKE_BESCHREIBUNG__/g, MARKE.beschreibung).replace(/__MARKE_THEME__/g, MARKE.themeColor)
        .replace('__MARKE_SCHRIFTEN__', schriftenKopf(MARKE.schriftenUrl))
        .replace('</head>', `<style>:root{--marke-primaer:${MARKE.primaer};--marke-primaer-dunkel:${MARKE.primaerDunkel};` +
          `--marke-fokus:${MARKE.fokus};--marke-seite:${MARKE.seite};--marke-text:${MARKE.text}}</style></head>`) },
    },
    {
      // App-Symbole je Marke: public/ gilt für alle; liegt in MARKE.symbole (EF: public-ef/) eine Datei mit gleichem
      // Namen, ersetzt sie nach dem Bau die aus public/ (LFSM unverändert)
      name: 'marke-symbole',
      apply: 'build' as const,
      configResolved(c: { build: { outDir: string }; root: string }) { ausgabe = path.resolve(c.root, c.build.outDir); },
      closeBundle() {
        if (MARKE.symbole === 'public' || !fs.existsSync(MARKE.symbole)) return;
        fs.cpSync(MARKE.symbole, ausgabe, { recursive: true });  // auch Unterordner (EF: schriften/)
      },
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
        globPatterns: ['**/*.{js,css,html,ico,png,svg,mp3,woff2}'],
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
