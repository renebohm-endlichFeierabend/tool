// Marken-Schalter (seit 2026-12-04). Ein Code, zwei Fassungen: Die Marke wird beim Bauen gewählt,
//   MARKE=lfsm npm run build   → Schulfassung LFS Mülhausen (Designsystem „LFSM-Tools“ von Fabian Derks)
//   MARKE=ef   npm run build   → Endlich-Feierabend-Fassung (Design „Dämmerung“, assets/ef.css der Website)
// Ohne Angabe: lfsm. Farben behalten die Tailwind-Namen (stone, amber, emerald, red, blue), damit der Code
// der Seiten unabhängig von der Marke bleibt; `primaer` färbt Hauptknöpfe, Auswahl und Fortschritt.

export type MarkeId = 'lfsm' | 'ef';

export interface Marke {
  id: MarkeId;
  name: string;            // App-Name (Titel, Manifest)
  kurz: string;            // Name unter dem App-Symbol
  beschreibung: string;
  schriftenUrl: string;    // Google Fonts (https://…) oder eigene Datei relativ zur Basis
  schriften: { display: string[]; sans: string[]; mono: string[] };
  primaer: string; primaerDunkel: string; fokus: string;
  seite: string;           // Seitenhintergrund
  text: string;            // Grundschrift
  themeColor: string;
  farben: Record<string, Record<string | number, string>>;
  konfig: MarkeKonfig;     // Verhalten je Marke, im Code als __MARKE_KONFIG__
  symbole: string;         // Ordner mit App-Symbolen (public = LFSM-Symbole)
}

// Verhalten je Marke (seit 2026-12-04): Abgleich, WebUntis-Brücke, Rechtliches. Im Code als __MARKE_KONFIG__.
export interface MarkeKonfig {
  sync: 'onedrive' | null;            // Abgleich über Geräte; null = nur Sicherung als Datei
  webuntisBruecke: string;            // URL der WebUntis-Brücke
  webuntisSchuleWaehlbar: boolean;    // Schule und Server (name.webuntis.com) gibt die Lehrkraft ein; sonst fest in der Brücke
  impressumUrl: string;               // leer = kein Link
  datenschutzUrl: string;
  nutzungUrl: string;                 // Nutzungsbedingungen; leer = kein Link und kein Hinweis vor der WebUntis-Übertragung
  kurseQuelle: string | null;         // Kursliste (JSON, /api/kauf/produkte der Website); null = kein Kurs-Hinweis
  kurseSeite: string | null;          // öffentliche Kursübersicht (Ziel „Ansehen“ ohne eigene Kursseite)
}

const LFSM: Marke = {
  id: 'lfsm',
  name: 'Feierabend-Notenbuch',
  kurz: 'Notenbuch',
  beschreibung: 'Noten, SoMi, Klassenarbeiten und Aufgaben für Lehrkräfte der LFS Mülhausen',
  schriftenUrl: 'https://fonts.googleapis.com/css2?family=Source+Serif+4:opsz,wght@8..60,300..700&family=Hanken+Grotesk:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap',
  schriften: {
    display: ['"Source Serif 4"', 'Georgia', '"Times New Roman"', 'serif'],
    sans: ['"Hanken Grotesk"', 'system-ui', '-apple-system', '"Segoe UI"', 'Roboto', 'sans-serif'],
    mono: ['"JetBrains Mono"', 'ui-monospace', 'Menlo', 'monospace'],
  },
  primaer: '#0c7aac', primaerDunkel: '#0a6690', fokus: '#2a8bb8',
  seite: '#f4f1ed', text: '#2e2922', themeColor: '#f4f1ed',
  konfig: {
    sync: 'onedrive',
    webuntisBruecke: 'https://lfs-muelhausen.de/notenbuch/webuntis.php',
    webuntisSchuleWaehlbar: false,
    impressumUrl: '',
    datenschutzUrl: '',
    nutzungUrl: '',
    kurseQuelle: null,
    kurseSeite: null,
  },
  symbole: 'public',
  farben: {
    stone: { 50: '#f4f1ed', 100: '#efeae2', 200: '#e2dbcd', 300: '#cfc6b5', 400: '#a89d8c', 500: '#7c7264',
             600: '#5a5248', 700: '#443d34', 800: '#2e2922', 900: '#1a1714', 950: '#121008' },
    amber: { 50: '#faf4e8', 100: '#f3e6c9', 200: '#e6cf9a', 300: '#d4ae63', 400: '#b8863b', 500: '#9c7228',
             600: '#8a6220', 700: '#6f4e18', 800: '#5a3f13', 900: '#47320f' },
    emerald: { 50: '#eef8f1', 100: '#ddf0e2', 200: '#bfe3c9', 300: '#93cfa6', 400: '#4fae74', 500: '#279159',
               600: '#1e7a4a', 700: '#186340', 800: '#134f33', 900: '#0f3f29' },
    red: { 50: '#fcf1f2', 100: '#f7dfe2', 200: '#efbcc3', 300: '#e2909b', 400: '#d45a6b', 500: '#c52a3f',
           600: '#b5152b', 700: '#931223', 800: '#760f1c', 900: '#5e0c17' },
    blue: { 50: '#eef6fa', 100: '#dbe9f2', 200: '#bfdcea', 300: '#93c4dc', 400: '#56a2c7', 500: '#2a8bb8',
            600: '#0c7aac', 700: '#0a6690', 800: '#0a5578', 900: '#0b4763', 950: '#082f42' },
  },
};

// Dämmerung (Endlich Feierabend): Werte aus assets/ef.css der Website. Erste Fassung, Feinschliff auf Hetzner.
const EF: Marke = {
  id: 'ef',
  name: 'Feierabend-Notenbuch',
  kurz: 'Notenbuch',
  beschreibung: 'Noten, SoMi, Klassenarbeiten und Aufgaben – damit früher Feierabend ist',
  schriftenUrl: 'schriften/schriften.css',  // lokal aus public-ef/schriften/ (seit 2026-12-04, keine IP an Google)
  schriften: {
    display: ['"Bricolage Grotesque"', 'system-ui', 'sans-serif'],
    sans: ['"IBM Plex Sans"', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
    mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
  },
  primaer: '#0B2240', primaerDunkel: '#081A31', fokus: '#CE8A2C',
  seite: '#FAF7F1', text: '#1B2430', themeColor: '#0B2240',
  // Ohne Abgleich (Entscheidung bohm 2026-12-04: keine Noten auf unseren Server), WebUntis über die eigene Brücke auf
  // Hetzner (relay/webuntis_bruecke.py) für Lehrkräfte verschiedener Schulen.
  konfig: {
    sync: null,
    webuntisBruecke: 'https://notenbuch.endlich-feierabend-ki.de/webuntis',
    webuntisSchuleWaehlbar: true,
    impressumUrl: 'https://endlich-feierabend-ki.de/impressum.html#impressum',
    datenschutzUrl: 'https://endlich-feierabend-ki.de/impressum.html#notenbuch',
    nutzungUrl: 'https://endlich-feierabend-ki.de/notenbuch-nutzungsbedingungen.html',  // Fassung 1.0 (04.12.2026)
    // KI-Onlinekurse (Auftrag bohm 2026-12-04): dezente Karte ab dem 3. Start bzw. nach der ersten Note, Übersicht im Notenbuch
    kurseQuelle: 'https://endlich-feierabend-ki.de/api/kauf/produkte',
    kurseSeite: 'https://endlich-feierabend-ki.de/kurse/',
  },
  symbole: 'public-ef',
  farben: {
    stone: { 50: '#FAF7F1', 100: '#F3EEE4', 200: '#E7DFCF', 300: '#D8CEB9', 400: '#9AA3AE', 500: '#5A6573',
             600: '#46505D', 700: '#2E3846', 800: '#1B2430', 900: '#0B2240', 950: '#081A31' },
    amber: { 50: '#FBF5EA', 100: '#F6ECDB', 200: '#EED5AE', 300: '#E2B672', 400: '#CE8A2C', 500: '#B47524',
             600: '#94601D', 700: '#744B17', 800: '#5A3A12', 900: '#432B0D' },
    emerald: { 50: '#F1F8F3', 100: '#E7F1EA', 200: '#C5E0CD', 300: '#94C5A3', 400: '#4C9A68', 500: '#2A7F4B',
               600: '#1A6B3C', 700: '#155A32', 800: '#114828', 900: '#0D371F' },
    red: { 50: '#FDF3F3', 100: '#FBE9E9', 200: '#F4C4C4', 300: '#EA8F8F', 400: '#DD5050', 500: '#CC1A1A',
           600: '#B11616', 700: '#8F1212', 800: '#730F0F', 900: '#5A0C0C' },
    blue: { 50: '#EEF3F9', 100: '#DCE6F2', 200: '#B9CCE4', 300: '#8CA9CF', 400: '#4F78AE', 500: '#24518C',
            600: '#0B2240', 700: '#081A31', 800: '#061427', 900: '#040E1C', 950: '#02070E' },
  },
};

export const MARKEN: Record<MarkeId, Marke> = { lfsm: LFSM, ef: EF };

export function markeAusUmgebung(): Marke {
  const id = (process.env.MARKE || 'lfsm') as MarkeId;
  const m = MARKEN[id];
  if (!m) throw new Error(`Unbekannte MARKE="${process.env.MARKE}" (erlaubt: ${Object.keys(MARKEN).join(', ')})`);
  // Nur für lokale Tests (z. B. Brücke gegen die WebUntis-Spielwiese): BRUECKE=http://127.0.0.1:8777/webuntis.php
  if (process.env.BRUECKE) return { ...m, konfig: { ...m.konfig, webuntisBruecke: process.env.BRUECKE } };
  return m;
}
