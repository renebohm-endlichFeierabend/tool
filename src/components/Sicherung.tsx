import { useRef, useState } from 'react';
import { Download, Upload, ShieldCheck } from 'lucide-react';
import { useStore } from '../data/store';
import { leseBackup, backupFrage, backupHerunterladen, letzteSicherung } from '../data/backup';

// Sicherung als Datei, gut sichtbar (Fassung ohne Abgleich über Geräte, EF; seit 2026-12-04).
// Die Daten liegen nur in diesem Browser; die Datei ist der einzige Weg auf ein anderes Gerät und der Schutz
// vor Verlust (Browserdaten gelöscht, Gerät kaputt).
const ERINNERN_AB_TAGEN = 7;

export default function Sicherung({ kompakt = false }: { kompakt?: boolean }) {
  const saveData = useStore((s) => s.saveData);
  const anzahl = useStore((s) => s.classes.length);
  const fileRef = useRef<HTMLInputElement>(null);
  const [meldung, setMeldung] = useState('');
  const [letzte, setLetzte] = useState(letzteSicherung());
  const tage = letzte ? Math.floor((Date.now() - letzte) / 86_400_000) : null;
  const faellig = anzahl > 0 && (tage === null || tage >= ERINNERN_AB_TAGEN);

  if (kompakt && !faellig) return null;

  const stand = tage === null ? 'Noch keine Sicherung heruntergeladen.'
    : tage === 0 ? 'Letzte Sicherung: heute.' : tage === 1 ? 'Letzte Sicherung: gestern.'
      : `Letzte Sicherung vor ${tage} Tagen.`;

  const einspielen = async (f: File) => {
    try {
      const d = await leseBackup(f);
      if (!confirm(backupFrage(d))) return;
      await saveData(d);
      setMeldung('Sicherung eingespielt.');
    } catch (e) {
      setMeldung(`Einspielen fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className={`p-5 rounded-2xl border ${faellig ? 'bg-amber-50 border-amber-200' : 'bg-white/60 border-stone-200/60'}`}
      data-tour="backup">
      <div className="flex items-center gap-2 text-sm font-medium text-stone-800 mb-1"><ShieldCheck size={16} />Sicherung als Datei</div>
      <p className="text-xs text-stone-600 mb-1">Deine Noten liegen nur in diesem Browser. Lade ab und zu eine Sicherung herunter:
        für ein anderes Gerät und falls die Browserdaten einmal gelöscht werden.</p>
      <p className={`text-xs mb-3 ${faellig ? 'text-amber-800 font-medium' : 'text-stone-500'}`}>{stand}</p>
      <div className="flex gap-2">
        <button onClick={() => { backupHerunterladen(); setLetzte(letzteSicherung()); setMeldung('Sicherung heruntergeladen. Bitte sicher aufbewahren, sie enthält Namen und Noten.'); }}
          className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-stone-800 text-stone-50 rounded-xl text-sm font-medium min-h-[44px]">
          <Download size={16} />Herunterladen
        </button>
        {!kompakt && (
          <button onClick={() => fileRef.current?.click()}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-stone-100 rounded-xl text-stone-700 text-sm font-medium min-h-[44px]">
            <Upload size={16} />Wiederherstellen
          </button>
        )}
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) einspielen(f); }} />
      </div>
      {meldung && <p className="text-xs text-stone-600 mt-2" role="status">{meldung}</p>}
    </div>
  );
}
