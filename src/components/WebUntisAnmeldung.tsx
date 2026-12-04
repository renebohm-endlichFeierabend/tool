import { useState } from 'react';
import { LogIn, ShieldCheck } from 'lucide-react';
import { anmelden, gemerkteSchule, schuleLesen, SCHULE_WAEHLBAR } from '../data/webuntisApi';

// Anmeldung an der WebUntis-Brücke der Schule (nur öffentliche Fassung). Die Zugangsdaten bleiben im
// Arbeitsspeicher dieses Tabs; beim Neuladen fragt die Seite wieder.
// Einmaliger Hinweis vor der ersten WebUntis-Übertragung (EF, Nutzungsbedingungen Fassung 1.0, Freigabe bohm 04.12.2026)
const BEDINGUNGEN_SCHLUESSEL = 'nb-nutzungsbedingungen';
const BEDINGUNGEN_FASSUNG = '1.0';
function bedingungenGelesen(): boolean {
  try { return localStorage.getItem(BEDINGUNGEN_SCHLUESSEL) === BEDINGUNGEN_FASSUNG; } catch { return false; }
}

export default function WebUntisAnmeldung({ onFertig, kompakt = false }: { onFertig: () => void; kompakt?: boolean }) {
  const { nutzungUrl } = __MARKE_KONFIG__;
  const [gelesen, setGelesen] = useState(() => !nutzungUrl || bedingungenGelesen());
  const bestaetigen = () => {
    try { localStorage.setItem(BEDINGUNGEN_SCHLUESSEL, BEDINGUNGEN_FASSUNG); } catch { /* ohne Speicher: nur für diesen Tab */ }
    setGelesen(true);
  };
  const [benutzer, setBenutzer] = useState('');
  const [passwort, setPasswort] = useState('');
  // EF: Schule wählbar (Server und Schulname), gemerkt im Browser ohne Passwort
  const gemerkt = SCHULE_WAEHLBAR ? gemerkteSchule() : null;
  const [adresse, setAdresse] = useState(gemerkt?.server ?? '');
  const [schulname, setSchulname] = useState(gemerkt?.schule ?? '');
  const schule = SCHULE_WAEHLBAR ? schuleLesen(adresse, schulname) : undefined;
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);

  const senden = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!benutzer.trim() || !passwort) return;
    if (SCHULE_WAEHLBAR && !schule) { setFehler('Bitte die WebUntis-Adresse deiner Schule und den Schulnamen prüfen.'); return; }
    setLaeuft(true); setFehler('');
    try {
      await anmelden(benutzer, passwort, schule ?? undefined);
      setPasswort('');
      onFertig();
    } catch (err) {
      setFehler(String((err as Error).message || err));
    } finally {
      setLaeuft(false);
    }
  };

  if (__MARKE__ === 'ef' && !gelesen) {  // LFSM: entfällt beim Bau
    return (
      <div className={`space-y-3 ${kompakt ? '' : 'mb-4'} p-4 bg-white/80 rounded-2xl border border-amber-300`}>
        <p className="text-sm font-medium text-stone-800 flex items-center gap-2"><ShieldCheck size={16} />Bevor es losgeht</p>
        <p className="text-sm text-stone-700">Für die WebUntis-Übertragung reicht die Brücke von Endlich Feierabend deine Anfrage samt
          WebUntis-Zugangsdaten nur an den WebUntis-Server deiner Schule durch. Sie speichert und protokolliert dabei nichts.
          Ob du Schülerdaten so übertragen darfst, entscheidet deine Schule.</p>
        <p className="text-sm text-stone-700">Mit der Übertragung stimmst du den{' '}
          <a className="underline" href={nutzungUrl} target="_blank" rel="noopener">Nutzungsbedingungen</a> zu.</p>
        <button type="button" onClick={bestaetigen}
          className="w-full p-3 rounded-xl bg-stone-800 text-white text-sm font-medium min-h-[44px]">Verstanden</button>
      </div>
    );
  }

  return (
    <form onSubmit={senden} className={`space-y-3 ${kompakt ? '' : 'mb-4'} p-4 bg-white/80 rounded-2xl border border-stone-200/60`}>
      <p className="text-sm font-medium text-stone-700 flex items-center gap-2"><LogIn size={16} />Bei WebUntis anmelden</p>
      {fehler && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{fehler}</div>}
      {SCHULE_WAEHLBAR && (
        <>
          <label className="block text-xs text-stone-500">WebUntis-Adresse deiner Schule
            <input className="mt-1 w-full p-2 rounded-lg border border-stone-300 bg-white text-sm text-stone-800"
              autoCapitalize="none" inputMode="url" placeholder="z. B. name.webuntis.com oder die ganze Adresse"
              value={adresse} onChange={(e) => setAdresse(e.target.value)} />
          </label>
          <label className="block text-xs text-stone-500">Schulname in WebUntis
            <input className="mt-1 w-full p-2 rounded-lg border border-stone-300 bg-white text-sm text-stone-800"
              autoCapitalize="none" placeholder="steht in der Adresse hinter ?school="
              value={schulname} onChange={(e) => setSchulname(e.target.value)} />
          </label>
          <p className="text-[11px] leading-snug text-stone-500">Tipp: Öffne WebUntis im Browser und kopiere die Adresse oben
            aus der Adresszeile hierher; der Schulname wird dann meist erkannt.</p>
        </>
      )}
      <label className="block text-xs text-stone-500">WebUntis-Benutzername
        <input className="mt-1 w-full p-2 rounded-lg border border-stone-300 bg-white text-sm text-stone-800"
          autoComplete="username" autoCapitalize="none" value={benutzer} onChange={(e) => setBenutzer(e.target.value)} />
      </label>
      <label className="block text-xs text-stone-500">Passwort
        <input type="password" className="mt-1 w-full p-2 rounded-lg border border-stone-300 bg-white text-sm text-stone-800"
          autoComplete="current-password" value={passwort} onChange={(e) => setPasswort(e.target.value)} />
      </label>
      <button type="submit" disabled={laeuft || !benutzer.trim() || !passwort || (SCHULE_WAEHLBAR && !schule)}
        className="w-full p-3 rounded-xl bg-stone-800 text-white text-sm font-medium disabled:opacity-50 min-h-[44px]">
        {laeuft ? 'Prüfe…' : 'Anmelden'}
      </button>
      <p className="text-[11px] leading-snug text-stone-500 flex gap-2"><ShieldCheck size={14} className="shrink-0 mt-0.5" />
        {SCHULE_WAEHLBAR
          ? 'Benutzername und Passwort bleiben nur in diesem Tab und laufen nur durch die Brücke von Endlich Feierabend an WebUntis. Dort wird nichts gespeichert oder protokolliert. Deine Noten bleiben in diesem Browser.'
          : 'Benutzername und Passwort bleiben nur in diesem Tab und gehen über die Brücke der Schule (lfs-muelhausen.de) direkt an WebUntis. Dort wird nichts gespeichert. Deine Noten bleiben in diesem Browser.'}</p>
    </form>
  );
}
