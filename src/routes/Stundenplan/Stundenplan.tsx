import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Loader2, CheckCircle2, ClipboardList } from 'lucide-react';
import Header from '../../components/Header';
import WebUntisAnmeldung from '../../components/WebUntisAnmeldung';
import { brauchtAnmeldung, gemerkterPlan, wuStundenplan, type WuStundeKurz } from '../../data/webuntisApi';
import { addDays, relativeDay, startOfWeek, toDateKey } from '../../data/dates';

// Stundenplan aus WebUntis (seit 2026-12-07). Tagesansicht; geladen wird je Woche (Mo–Fr) in einem Aufruf.
// Antippen einer Stunde öffnet ihr Klassenbuch. Nichts wird auf dem Gerät gespeichert.

const OHNE_KLASSENBUCH = new Set(['AUFSICHT', 'BEREIT']);

export function hatKlassenbuch(s: WuStundeKurz): boolean {
  return s.art === 'NORMAL_TEACHING_PERIOD' && s.status !== 'CANCELLED' && !OHNE_KLASSENBUCH.has(s.fach)
    && !OHNE_KLASSENBUCH.has(s.klassen);
}

function klassenKurz(k: string): string {
  const teile = k.split(', ').filter(Boolean);
  return teile.length > 3 ? `${teile.slice(0, 3).join(', ')} +${teile.length - 3}` : k;
}

function tagesname(datum: string): string {
  return new Date(`${datum}T00:00:00`).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
}

export default function Stundenplan() {
  const navigate = useNavigate();
  const [param, setParam] = useSearchParams();
  const heute = toDateKey();
  // am Wochenende den nächsten Montag zeigen
  const vorgabe = (() => { const d = new Date(); const wd = d.getDay(); return toDateKey(wd === 6 ? addDays(d, 2) : wd === 0 ? addDays(d, 1) : d); })();
  const tag = param.get('tag') || vorgabe;
  const montag = toDateKey(startOfWeek(new Date(`${tag}T12:00:00`)));
  const freitag = toDateKey(addDays(new Date(`${montag}T12:00:00`), 4));

  const [angemeldet, setAngemeldet] = useState(!brauchtAnmeldung());
  const [stunden, setStunden] = useState<WuStundeKurz[] | null>(gemerkterPlan(montag) ?? null);
  const [fehler, setFehler] = useState('');
  const [laedt, setLaedt] = useState(false);

  useEffect(() => {
    if (!angemeldet) return;
    setFehler('');
    const gemerkt = gemerkterPlan(montag);
    setStunden(gemerkt ?? null);
    setLaedt(true);
    wuStundenplan(montag, freitag)
      .then(setStunden)
      .catch((e) => setFehler(String(e.message || e)))
      .finally(() => setLaedt(false));
  }, [angemeldet, montag, freitag]);

  const tagesStunden = useMemo(() => (stunden ?? []).filter((s) => s.datum === tag), [stunden, tag]);
  const springe = (n: number) => {
    let d = addDays(new Date(`${tag}T12:00:00`), n);
    while (d.getDay() === 0 || d.getDay() === 6) d = addDays(d, n > 0 ? 1 : -1);
    setParam({ tag: toDateKey(d) }, { replace: true });
  };

  return (
    <div>
      <Header title="Stundenplan" subtitle="Live aus WebUntis" onBack={() => navigate('/')} />
      {!angemeldet ? (
        <WebUntisAnmeldung onFertig={() => setAngemeldet(true)} />
      ) : (
        <>
          <div className="flex items-center gap-2 mb-4">
            <button onClick={() => springe(-1)} aria-label="Vorheriger Tag"
              className="p-2 rounded-xl border border-stone-200 bg-white/70 min-h-[44px] min-w-[44px] flex items-center justify-center">
              <ChevronLeft size={18} />
            </button>
            <div className="flex-1 text-center">
              <div className="font-display text-lg text-stone-800">{tagesname(tag)}</div>
              <div className="text-xs text-stone-500">{relativeDay(tag)}</div>
            </div>
            <button onClick={() => springe(1)} aria-label="Nächster Tag"
              className="p-2 rounded-xl border border-stone-200 bg-white/70 min-h-[44px] min-w-[44px] flex items-center justify-center">
              <ChevronRight size={18} />
            </button>
          </div>
          {tag !== heute && (
            <button onClick={() => setParam({}, { replace: true })} className="w-full mb-3 text-sm text-stone-600 underline">Zu heute</button>
          )}
          {fehler && <div className="p-3 mb-3 rounded-xl bg-red-50 text-red-700 text-sm">{fehler}</div>}
          {laedt && !stunden && (
            <div className="flex items-center justify-center gap-2 py-10 text-stone-500 text-sm"><Loader2 size={16} className="animate-spin" />Lädt aus WebUntis …</div>
          )}
          {stunden && tagesStunden.length === 0 && (
            <div className="p-6 rounded-2xl border border-stone-200 bg-white/60 text-center text-sm text-stone-500">An diesem Tag keine Stunden.</div>
          )}
          <div className="space-y-2">
            {tagesStunden.map((s) => {
              const kb = hatKlassenbuch(s);
              const entfall = s.status === 'CANCELLED';
              const inhalt = (
                <>
                  <div className="w-14 flex-shrink-0 text-xs text-stone-500 leading-tight">
                    <div className="font-medium text-stone-700">{s.beginn}</div><div>{s.ende}</div>
                  </div>
                  <div className="flex-1 min-w-0 text-left">
                    <div className={`font-medium ${entfall ? 'line-through text-stone-400' : 'text-stone-800'}`}>
                      {s.fach || s.klassen} {s.fach && <span className="font-normal text-stone-500">· {klassenKurz(s.klassen)}</span>}
                    </div>
                    <div className="text-xs text-stone-500 truncate">
                      {[s.raum, entfall ? 'Entfall' : s.status === 'CHANGED' ? 'Änderung' : '', s.text].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  {kb && <ClipboardList size={18} className="text-stone-400 flex-shrink-0" />}
                </>
              );
              return kb ? (
                <button key={s.ttid} onClick={() => navigate(`/stundenplan/${s.ttid}`)}
                  className="w-full flex items-center gap-3 p-4 rounded-2xl border bg-white/70 border-stone-200/60 active:scale-[0.99] min-h-[64px]">
                  {inhalt}
                </button>
              ) : (
                <div key={s.ttid} className="w-full flex items-center gap-3 p-4 rounded-2xl border border-dashed border-stone-200 bg-stone-50/50 opacity-70 min-h-[56px]">
                  {inhalt}
                </div>
              );
            })}
          </div>
          {stunden && tagesStunden.some(hatKlassenbuch) && (
            <p className="mt-4 text-xs text-stone-500 flex items-center gap-1.5"><CheckCircle2 size={14} />Stunde antippen: Anwesenheit, Lehrstoff und Klassenbuch.</p>
          )}
        </>
      )}
    </div>
  );
}
