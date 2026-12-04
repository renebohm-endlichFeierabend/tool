// WebUntis-Zugriff des Notenbuchs.
// Über die Brücke auf dem Webspace der Schule (relay/webuntis.php). Benutzername und Passwort
// fragt die Seite einmal je Sitzung ab und hält sie nur im Arbeitsspeicher dieses Tabs; die Brücke speichert nichts.

export const WEBUNTIS_BRUECKE = 'https://lfs-muelhausen.de/notenbuch/webuntis.php';

export interface Kurs { lsId: number; klassen: string; gruppe: string; fach: string; fachname: string }
export interface WuSchueler { id: number; nachname: string; vorname: string; klasse: string; austritt: string }

let zugang: { benutzer: string; passwort: string } | null = null;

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
    throw new Error('Die WebUntis-Brücke der Schule ist nicht erreichbar.');
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.fehler || `WebUntis-Brücke: Fehler ${r.status}`);
  return j as T;
}

/** Prüft die Anmeldung an der Brücke und merkt sie sich für diese Sitzung. */
export async function anmelden(benutzer: string, passwort: string): Promise<void> {
  const alt = zugang;
  zugang = { benutzer: benutzer.trim(), passwort };
  try {
    await bruecke({ aktion: 'pruefen' });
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
