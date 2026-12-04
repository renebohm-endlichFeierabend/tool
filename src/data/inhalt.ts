import type { AppData } from '../types';

/** Hat der Stand echte Inhalte? Ein leerer Stand darf nie einen vollen überschreiben. */
export function hatInhalt(d: Partial<AppData> | null | undefined): boolean {
  if (!d) return false;
  return [d.classes, d.todos, d.videos, d.meditationSessions, d.plannedExams, d.feierabendLogs, d.yogaFlows]
    .some((liste) => Array.isArray(liste) && liste.length > 0);
}
