import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import Header from '../components/Header';
import { ansehenUrl, ersterSatz, kostenlosSatz, ladeKurse, type Kurs, type Kursliste } from '../data/kurse';

// Kursübersicht im Notenbuch (nur EF, Auftrag bohm 2026-12-04). Die Liste kommt von der Website und wird nur angezeigt.
// Ohne Netz oder bei einem Fehler nur der Link auf die Kursseite.

function KursEintrag({ k, kostenlos }: { k: Kurs; kostenlos?: boolean }) {
  const preis = kostenlos ? 'kostenlos' : [k.preis, k.preis_zusatz].filter(Boolean).join(' ');
  return (
    <li className="p-4 rounded-2xl border bg-white/60 border-stone-200/60">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-medium font-display text-stone-800">{k.titel}</div>
          {k.beschreibung && <p className="text-sm text-stone-600 mt-1">{ersterSatz(k.beschreibung)}</p>}
          <p className="text-xs text-stone-500 mt-1">{[k.dauer, preis].filter(Boolean).join(' · ')}</p>
        </div>
      </div>
      {k.inhalt && k.inhalt.length > 0 && (
        <details className="mt-2 text-sm text-stone-700">
          <summary className="cursor-pointer text-stone-600 min-h-[44px] flex items-center">Was drin ist</summary>
          <ul className="list-disc pl-5 space-y-0.5">{k.inhalt.map((x) => <li key={x}>{x}</li>)}</ul>
        </details>
      )}
      <a href={ansehenUrl(k)} target="_blank" rel="noopener noreferrer"
        className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 bg-stone-800 text-stone-50 rounded-xl text-sm font-medium min-h-[44px]">
        Ansehen <ExternalLink size={14} />
      </a>
    </li>
  );
}

export default function Kurse() {
  const navigate = useNavigate();
  const [liste, setListe] = useState<Kursliste | null>(null);
  const [fehler, setFehler] = useState(false);

  useEffect(() => {
    const ab = new AbortController();
    ladeKurse(ab.signal).then(setListe).catch(() => { if (!ab.signal.aborted) setFehler(true); });
    return () => ab.abort();
  }, []);

  const alle = __MARKE_KONFIG__.kurseSeite || '';
  const satz = liste ? kostenlosSatz(liste.kostenlos.length) : null;
  const leer = liste && liste.kaufbar.length === 0 && liste.kostenlos.length === 0;

  return (
    <div>
      <Header title="KI-Onlinekurse" subtitle="von Endlich Feierabend" onBack={() => navigate("/")} />
      <p className="text-sm text-stone-600 mb-4">Im eigenen Tempo, im Moodle, am Handy und am Rechner.{satz ? ` ${satz}` : ''}</p>
      {!liste && !fehler && <p className="text-sm text-stone-500" role="status">Kurse werden geladen …</p>}
      {(fehler || leer) && (
        <p className="text-sm"><a href={alle} target="_blank" rel="noopener noreferrer" className="underline text-stone-800">Alle Kurse ansehen</a></p>
      )}
      {liste && !leer && (
        <ul className="space-y-3">
          {liste.kaufbar.map((k) => <KursEintrag key={k.produkt || k.titel} k={k} />)}
          {liste.kostenlos.map((k) => <KursEintrag key={k.titel} k={k} kostenlos />)}
        </ul>
      )}
      {liste && !leer && (
        <p className="text-sm mt-4"><a href={alle} target="_blank" rel="noopener noreferrer" className="underline text-stone-700">Alle Kurse ansehen</a></p>
      )}
      <p className="text-xs text-stone-500 mt-6">Das Notenbuch bleibt kostenlos, auch ohne Kurs.</p>
    </div>
  );
}
