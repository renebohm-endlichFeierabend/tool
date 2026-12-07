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
export function abmelden() { zugang = null; kbAbmeldenLeeren(); }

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

// ---------- Stundenplan und Klassenbuch (seit 2026-12-07, nur LFSM-Brücke) ----------
// Alles wird live aus WebUntis gelesen und sofort dorthin geschrieben; auf dem Gerät bleibt nichts
// (nur ein Zwischenspeicher im Arbeitsspeicher dieses Tabs, damit „Zurück“ nicht neu lädt).

export interface WuStundeKurz {
  ttid: number; datum: string; beginn: string; ende: string; art: string; status: string;
  klassen: string; fach: string; raum: string; info: string; text: string;
}
export interface WuAbwesenheit {
  id: number; studentId: number; name: string; vonDatum: string; bisDatum: string; von: string; bis: string;
  grund: string; grundId: number; text: string; entschuldigt: boolean; status: string; nurDieseStunde: boolean;
}
export interface WuGrund { id: number; name: string }
export interface WuKbSchueler { id: number; name: string; vorname: string; nachname: string; klasse: string; abwesend: boolean; befreit: boolean }
export interface WuEintrag { id: number; schueler: string; fach: string; lehrkraft: string; text: string }
export interface WuStunde {
  ttid: number; datum: string; beginn: string; ende: string; fach: string; klassen: string; lsId: number;
  darfAbwesenheit: boolean; darfEintrag: boolean; kontrolliert: boolean; kontrolleMoeglich: boolean;
  schueler: WuKbSchueler[]; abwesenheiten: WuAbwesenheit[]; lehrstoff: string; eintraege: WuEintrag[];
}

export const KLASSENBUCH_AN = __MARKE__ === 'lfsm';

const planCache = new Map<string, WuStundeKurz[]>();
const stundenCache = new Map<number, WuStunde>();
export const gemerkteStunde = (ttid: number) => stundenCache.get(ttid);
export const gemerkterPlan = (von: string) => planCache.get(von);

export async function wuStundenplan(von: string, bis: string): Promise<WuStundeKurz[]> {
  const j = await bruecke<{ stunden: WuStundeKurz[] }>({ aktion: 'stundenplan', von, bis });
  planCache.set(von, j.stunden);
  return j.stunden;
}

async function kb(auftrag: Record<string, unknown>): Promise<WuStunde> {
  const st = await bruecke<WuStunde>(auftrag);
  stundenCache.set(st.ttid, st);
  return st;
}

// Schreibaufträge einer Lehrkraft nacheinander, damit sich die Kontrolle nach dem Schreiben nicht überholt.
let kette: Promise<unknown> = Promise.resolve();
function nacheinander<T>(f: () => Promise<T>): Promise<T> {
  const p = kette.then(f, f);
  kette = p.catch(() => undefined);
  return p;
}

export const wuStunde = (ttid: number) => kb({ aktion: 'stunde', ttid });
export const wuAbwesend = (ttid: number, studentId: number) => nacheinander(() => kb({ aktion: 'abwesend', ttid, studentId }));
export const wuVerspaetet = (ttid: number, studentId: number, minuten: number) =>
  nacheinander(() => kb({ aktion: 'verspaetet', ttid, studentId, minuten }));
export const wuAnwesend = (ttid: number, studentId: number) => nacheinander(() => kb({ aktion: 'anwesend', ttid, studentId }));
export const wuKontrolliert = (ttid: number) => nacheinander(() => kb({ aktion: 'kontrolliert', ttid }));
export const wuLehrstoff = (ttid: number, text: string) => nacheinander(() => kb({ aktion: 'lehrstoff', ttid, text }));
export const wuEintrag = (ttid: number, studentIds: number[], text: string) =>
  nacheinander(() => kb({ aktion: 'eintrag', ttid, studentIds, text }));
export const wuEintragLoeschen = (ttid: number, eintragId: number) =>
  nacheinander(() => kb({ aktion: 'eintrag_loeschen', ttid, eintragId }));

let gruendeCache: WuGrund[] | null = null;
export async function wuGruende(): Promise<WuGrund[]> {
  if (!gruendeCache) gruendeCache = (await bruecke<{ gruende: WuGrund[] }>({ aktion: 'gruende' })).gruende;
  return gruendeCache;
}
export const wuGrund = (ttid: number, studentId: number, grundId: number) =>
  nacheinander(() => kb({ aktion: 'grund', ttid, studentId, grundId }));

export function kbAbmeldenLeeren() { planCache.clear(); stundenCache.clear(); gruendeCache = null; }
