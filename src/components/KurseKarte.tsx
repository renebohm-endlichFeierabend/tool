import { useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../data/store';
import { karteWeg, karteZeigen } from '../data/kurse';

// Dezente Karte zu den KI-Onlinekursen (nur EF, Auftrag bohm 2026-12-04): erst ab dem 3. Start oder nach der ersten
// eigenen Note, wegklickbar. Keine Pop-ups; der Menüeintrag „KI-Kurse“ bleibt immer.
export default function KurseKarte() {
  const navigate = useNavigate();
  const classes = useStore((s) => s.classes);
  const [weg, setWeg] = useState(false);
  if (weg || !karteZeigen(classes)) return null;
  return (
    <div className="p-5 rounded-2xl border bg-white/60 border-stone-200/60" data-tour="kurse">
      <div className="flex items-start gap-3">
        <div className="p-2 rounded-xl bg-amber-50 flex-shrink-0"><Sparkles size={18} className="text-amber-500" /></div>
        <div className="flex-1 min-w-0">
          <div className="font-medium font-display text-stone-800">Noch früher Feierabend?</div>
          <p className="text-xs text-stone-600 mt-1">KI-Onlinekurse für Lehrkräfte: Klausuren, Unterrichtsplanung,
            Differenzieren und mehr. Erst reinschauen, dann entscheiden.</p>
          <div className="flex flex-wrap gap-2 mt-3">
            <button onClick={() => navigate('/kurse')}
              className="px-4 py-2 bg-stone-800 text-stone-50 rounded-xl text-sm font-medium min-h-[44px]">Kurse ansehen</button>
            <button onClick={() => { karteWeg(); setWeg(true); }}
              className="px-4 py-2 bg-stone-100 text-stone-700 rounded-xl text-sm min-h-[44px]">Nicht mehr zeigen</button>
          </div>
        </div>
        <button onClick={() => { karteWeg(); setWeg(true); }} aria-label="Nicht mehr zeigen"
          className="p-2 -m-2 text-stone-400 min-h-[44px] min-w-[44px] flex items-center justify-center"><X size={16} /></button>
      </div>
    </div>
  );
}
