// WebUntis-Zugriff des Notenbuchs.
// Über eine Brücke (LFSM: relay/webuntis.php auf dem Webspace der Schule; EF: relay/webuntis_bruecke.py auf Hetzner).
// Benutzername und Passwort fragt die Seite einmal je Sitzung ab und hält sie nur im Arbeitsspeicher dieses Tabs; die
// Brücke speichert nichts. In der EF-Fassung wählt die Lehrkraft ihre Schule (Server und Schulname), das merkt sich der
// Browser (ohne Passwort).

export const WEBUNTIS_BRUECKE = __MARKE_KONFIG__.webuntisBruecke;
export const SCHULE_WAEHLBAR = __MARKE_KONFIG__.webuntisSchuleWaehlbar;

export interface WuSchule { server: string; schule: string }
const SCHULE_SPEICHER = 'notenbuch-webuntis-schule';
const SERVER_RE = /^[a-z0-9-]{1,63}\.webuntis\.com$/;

export function gemerkteSchule(): WuSchule | null {
  try {
    const s = JSON.parse(localStorage.getItem(SCHULE_SPEICHER) || 'null');
    return s && SERVER_RE.test(s.server) && s.schule ? s : null;
  } catch { return null; }
}

/** Server und Schule aus einer Eingabe lesen: ganze WebUntis-Adresse (mit ?school=…) oder nur der Server. */
export function schuleLesen(adresse: string, schule: string): WuSchule | null {
  let server = adresse.trim().toLowerCase();
  let name = schule.trim();
  try {
    if (/^https?:\/\//.test(server)) {
      const u = new URL(adresse.trim());
      server = u.hostname.toLowerCase();
      name = name || u.searchParams.get('school') || '';
    }
  } catch { /* keine Adresse */ }
  server = server.replace(/\/.*$/, '');
  if (!SERVER_RE.test(server) || !/^[A-Za-z0-9 ._+-]{1,80}$/.test(name)) return null;
  return { server, schule: name };
}

export interface Kurs { lsId: number; klassen: string; gruppe: string; fach: string; fachname: string }
export interface WuSchueler { id: number; nachname: string; vorname: string; klasse: string; austritt: string }

let zugang: { benutzer: string; passwort: string; server?: string; schule?: string } | null = null;

export const brauchtAnmeldung = () => !zugang;
export const angemeldetAls = () => zugang?.benutzer ?? '';
export function abmelden() { zugang = null; }

async function bruecke<T>(auftrag: Record<string, unknown>): Promise<T> {
  if (!zugang) throw new Error('Bitte zuerst bei WebUntis anmelden.');
  let r: Response;
  try {
    r = await fetch(WEBUNTIS_BRUECKE, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit',
      body: JSON.stringify({ ...auftrag, ...zugang }),
    });
  } catch {
    throw new Error(SCHULE_WAEHLBAR ? 'Die WebUntis-Brücke ist nicht erreichbar.' : 'Die WebUntis-Brücke der Schule ist nicht erreichbar.');
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.fehler || `WebUntis-Brücke: Fehler ${r.status}`);
  return j as T;
}

/** Prüft die Anmeldung an der Brücke und merkt sie sich für diese Sitzung. */
export async function anmelden(benutzer: string, passwort: string, schule?: WuSchule): Promise<void> {
  if (SCHULE_WAEHLBAR && !schule) throw new Error('Bitte zuerst die Schule angeben.');
  const alt = zugang;
  zugang = { benutzer: benutzer.trim(), passwort, ...(SCHULE_WAEHLBAR && schule ? schule : {}) };
  try {
    await bruecke({ aktion: 'pruefen' });
    if (SCHULE_WAEHLBAR && schule) {
      try { localStorage.setItem(SCHULE_SPEICHER, JSON.stringify(schule)); } catch { /* egal */ }
    }
  } catch (e) {
    zugang = alt;
    throw e;
  }
}

export const wuKurse = () =>
  bruecke<{ kurse: Kurs[] }>({ aktion: 'kurse' });

export const wuSchueler = (lsId: number) =>
  bruecke<{ schueler: WuSchueler[] }>({ aktion: 'schueler', lsId });

export const wuMatrix = <T,>(lsId: number) =>
  bruecke<T>({ aktion: 'matrix', lsId });

export const wuEintragen = <T,>(lsId: number, eintraege: unknown[]) =>
  bruecke<T>({ aktion: 'eintragen', lsId, eintraege });

// Zuordnung Klasse im Notenbuch → WebUntis-Unterricht (lsId), je Gerät. Dieselbe Ablage nutzt
// „Nach WebUntis“, um den Kurs vorzuwählen.
const ZUORDNUNG = 'webuntis-kurs-zuordnung';
export function kursMerken(classId: string, lsId: number): void {
  try {
    const z = JSON.parse(localStorage.getItem(ZUORDNUNG) || '{}');
    z[classId] = lsId;
    localStorage.setItem(ZUORDNUNG, JSON.stringify(z));
  } catch { /* egal */ }
}

export interface WuPruefung { examId: number; name: string; datum: string; examTypeId: number; art: string }
export interface WuMatrix {
  pruefungen: WuPruefung[];
  schueler: { id: number; name: string; noten: { examId: number; note: string; datum: string; art: string }[] }[];
}
