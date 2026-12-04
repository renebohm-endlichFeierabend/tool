import type { AppData } from '../types';
import { normalizeAppData } from './db';
import { useStore } from './store';

/** Liest eine Backup-Datei des Notenbuchs. Wirft bei falschem Format. */
export async function leseBackup(file: File): Promise<AppData> {
  const parsed = JSON.parse(await file.text());
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.classes) || !Array.isArray(parsed.todos)) {
    throw new Error('Datei ist kein Notenbuch-Backup.');
  }
  return normalizeAppData(parsed);
}

export function backupFrage(data: AppData): string {
  const stand = new Date(data.lastModified).toLocaleString('de-DE');
  return `Backup vom ${stand} einspielen?\n\n${data.classes.length} Klassen, ${data.todos.length} Aufgaben.\n` +
    `ACHTUNG: Die aktuellen Daten auf diesem Gerät werden ersetzt.`;
}

// Zeitpunkt der letzten heruntergeladenen Sicherung (nur dieser Browser; seit 2026-12-04 für die Fassung ohne Abgleich)
const LETZTE = 'notenbuch-letzte-sicherung';

export function letzteSicherung(): number | null {
  try {
    const v = Number(localStorage.getItem(LETZTE));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch { return null; }
}

/** Alle Daten als JSON-Datei herunterladen (wie bisher „Exportieren“) und den Zeitpunkt merken. */
export function backupHerunterladen(): void {
  const s = useStore.getState();
  const data = normalizeAppData({
    version: s.version, lastModified: s.lastModified, classes: s.classes, todos: s.todos,
    videos: s.videos, meditationSessions: s.meditationSessions, plannedExams: s.plannedExams,
    feierabendLogs: s.feierabendLogs, yogaFlows: s.yogaFlows, settings: s.settings,
  });
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `lehrer-tool-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  try { localStorage.setItem(LETZTE, String(Date.now())); } catch { /* egal */ }
}
