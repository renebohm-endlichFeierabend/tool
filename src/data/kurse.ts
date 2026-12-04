// KI-Onlinekurse in der EF-Fassung (Auftrag bohm 2026-12-04). Nur aktiv mit __MARKE_KONFIG__.kurseQuelle.
// Die Kursliste kommt von der Website (/api/kauf/produkte, Quelle kursshop.json) und wird nur angezeigt, nie gespeichert.
// Lokal gemerkt werden nur der Startzähler und „Nicht mehr zeigen“.
import type { Class } from '../types';

const ZAEHLER = 'ef-kurse-starts';
const WEG = 'ef-kurse-karte-weg';
const AB_START = 3;

// __MARKE__ zuerst: so entfernt der LFSM-Bau den ganzen Kurs-Teil (Vergleich zweier fester Zeichenketten)
export const KURSE_AN = __MARKE__ === 'ef' && Boolean(__MARKE_KONFIG__.kurseQuelle);

function lies(k: string): string | null {
  try { return localStorage.getItem(k); } catch { return null; }
}
function schreib(k: string, v: string) {
  try { localStorage.setItem(k, v); } catch { /* privat: dann eben ohne Merken */ }
}

/** Einmal je geöffnetem Tab zählen (sessionStorage verhindert Mehrfachzählung beim Seitenwechsel). */
export function startZaehlen(): void {
  if (!KURSE_AN) return;
  try {
    if (sessionStorage.getItem(ZAEHLER)) return;
    sessionStorage.setItem(ZAEHLER, '1');
  } catch { /* ohne sessionStorage zählt jeder Aufruf */ }
  schreib(ZAEHLER, String((Number(lies(ZAEHLER)) || 0) + 1));
}

export function hatNoten(classes: Class[]): boolean {
  return classes.some((c) => !c.beispiel && c.students.some((s) => s.somiGrades.length > 0 || s.examGrades.length > 0));
}

/** Karte auf dem Start: erst ab dem 3. Start oder nach der ersten eigenen Note, bis „Nicht mehr zeigen“. */
export function karteZeigen(classes: Class[]): boolean {
  if (!KURSE_AN || lies(WEG) === '1') return false;
  return (Number(lies(ZAEHLER)) || 0) >= AB_START || hatNoten(classes);
}

export function karteWeg(): void {
  schreib(WEG, '1');
}

export interface Kurs {
  produkt?: string;
  titel: string;
  beschreibung: string;
  preis?: string;
  preis_zusatz?: string;
  paket?: boolean;
  dauer?: string;
  inhalt?: string[];
  seite?: string;
}

export interface Kursliste {
  kaufbar: Kurs[];
  kostenlos: Kurs[];
}

const text = (v: unknown) => (typeof v === 'string' ? v : '');

function kurs(roh: unknown): Kurs | null {
  if (!roh || typeof roh !== 'object') return null;
  const r = roh as Record<string, unknown>;
  if (!text(r.titel)) return null;
  const seite = text(r.seite);
  return {
    produkt: text(r.produkt) || undefined,
    titel: text(r.titel),
    beschreibung: text(r.beschreibung),
    preis: text(r.preis) || undefined,
    preis_zusatz: text(r.preis_zusatz) || undefined,
    paket: r.paket === true,
    dauer: text(r.dauer) || undefined,
    inhalt: Array.isArray(r.inhalt) ? r.inhalt.filter((x): x is string => typeof x === 'string' && x.length > 0) : undefined,
    seite: /^https:\/\//.test(seite) ? seite : undefined,  // nur sichere Links
  };
}

export async function ladeKurse(signal?: AbortSignal): Promise<Kursliste> {
  const r = await fetch(__MARKE_KONFIG__.kurseQuelle as string, { credentials: 'omit', cache: 'no-cache', signal });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const d = (await r.json()) as Record<string, unknown>;
  const liste = (v: unknown) => (Array.isArray(v) ? v.map(kurs).filter((k): k is Kurs => k !== null) : []);
  const kaufbar = liste(d.kaufbar);
  // Pakete zuerst, wie auf der Website
  kaufbar.sort((a, b) => Number(Boolean(b.paket)) - Number(Boolean(a.paket)));
  return { kaufbar, kostenlos: liste(d.kostenlos) };
}

/** Erster Satz der Beschreibung (der Nutzen in einem Satz). */
export function ersterSatz(t: string): string {
  const m = t.match(/^.*?[.!?](?=\s|$)/);
  return (m ? m[0] : t).trim();
}

const ZAHLWORT = ['null', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf'];

/** Satz zu den kostenlosen Kursen, nur aus den Daten; null bei keinem. */
export function kostenlosSatz(n: number): string | null {
  if (n <= 0) return null;
  if (n === 1) return 'Ein Kurs ist kostenlos.';
  const w = n <= 12 ? ZAHLWORT[n] : String(n);
  return `${w.charAt(0).toUpperCase()}${w.slice(1)} Kurse sind kostenlos.`;
}

export function ansehenUrl(k: Kurs): string {
  if (k.seite) return k.seite;
  const basis = __MARKE_KONFIG__.kurseSeite || '';
  return k.produkt ? `${basis}#${encodeURIComponent(k.produkt)}` : basis;
}
