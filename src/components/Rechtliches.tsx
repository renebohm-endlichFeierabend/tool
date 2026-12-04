// Datenschutzhinweis und Links der EF-Fassung (seit 2026-12-04). LFSM zeigt das nicht (eigene Seiten der Schule).
export default function Rechtliches() {
  const { impressumUrl, datenschutzUrl, nutzungUrl } = __MARKE_KONFIG__;
  return (
    <div className="text-xs text-stone-500 space-y-1 pt-3">
      <p>Noten bleiben in diesem Browser. Das WebUntis-Passwort läuft nur durch die Brücke und wird nirgends gespeichert.</p>
      {(impressumUrl || datenschutzUrl || nutzungUrl) && (
        <p className="flex gap-4">
          {impressumUrl && <a className="underline min-h-[32px] inline-flex items-center" href={impressumUrl} target="_blank" rel="noopener">Impressum</a>}
          {datenschutzUrl && <a className="underline min-h-[32px] inline-flex items-center" href={datenschutzUrl} target="_blank" rel="noopener">Datenschutz</a>}
          {nutzungUrl && <a className="underline min-h-[32px] inline-flex items-center" href={nutzungUrl} target="_blank" rel="noopener">Nutzungsbedingungen</a>}
        </p>
      )}
    </div>
  );
}
