import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Loader2, CheckCircle2, Clock, RefreshCw, Trash2, Lock, BookOpen, NotebookPen, DoorOpen } from 'lucide-react';
import Header from '../../components/Header';
import WebUntisAnmeldung from '../../components/WebUntisAnmeldung';
import {
  brauchtAnmeldung, gemerkteStunde, wuStunde, wuAbwesend, wuVerspaetet, wuAnwesend, wuKontrolliert, wuLehrstoff,
  wuEintrag, wuEintragLoeschen, wuGruende, wuGrund, type WuStunde, type WuAbwesenheit, type WuGrund, type WuKbSchueler,
} from '../../data/webuntisApi';
import { toDateKey } from '../../data/dates';

// Klassenbuch einer Stunde (seit 2026-12-07): Anwesenheit, Verspätung, „Abwesenheiten kontrolliert“, Lehrstoff und
// Klassenbucheinträge. Jede Änderung geht sofort an WebUntis; die Brücke liest danach die Stunde neu (Kontrolle).
// Die Anzeige ändert sich schon beim Antippen und wird mit der Antwort abgeglichen.

type Zustand = 'da' | 'fehlt' | 'spaet' | 'lang';

function minuten(hhmm: string): number { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; }

function zustandAus(st: WuStunde, sid: number): { z: Zustand; a?: WuAbwesenheit } {
  const a = st.abwesenheiten.find((x) => x.studentId === sid);
  if (!a) return { z: 'da' };
  if (!a.nurDieseStunde) return { z: 'lang', a };
  if (minuten(a.bis) < minuten(st.ende) || /verspät/i.test(a.grund)) return { z: 'spaet', a };
  return { z: 'fehlt', a };
}

const MINUTEN = [5, 10, 15, 20, 30];

/** Minuten seit Stundenbeginn, wenn die Stunde gerade läuft (heute, zwischen Beginn und Ende); sonst null. */
function minutenSeitBeginn(st: WuStunde): number | null {
  if (st.datum !== toDateKey()) return null;
  const jetzt = new Date();
  const m = jetzt.getHours() * 60 + jetzt.getMinutes() - minuten(st.beginn);
  return m >= 1 && minuten(st.beginn) + m <= minuten(st.ende) ? m : null;
}

interface ZeileProps {
  st: WuStunde; s: WuKbSchueler; z: Zustand; echt: Zustand; a?: WuAbwesenheit; wartet: boolean;
  gruende: WuGrund[]; spaetOffen: boolean;
  onSetze: (z: Zustand, min?: number) => void; onKommt: () => void; onSpaetWahl: () => void; onGrund: (id: number) => void;
}

// Eine Zeile je Schüler. Wer „fehlt“ und hereinkommt: nach rechts wischen oder „kommt“ antippen →
// Verspätung von Stundenbeginn bis jetzt.
function SchuelerZeile({ st, s, z, echt, a, wartet, gruende, spaetOffen, onSetze, onKommt, onSpaetWahl, onGrund }: ZeileProps) {
  const [start, setStart] = useState<number | null>(null);
  const [dx, setDx] = useState(0);
  const wischbar = z === 'fehlt' && echt !== 'lang' && st.darfAbwesenheit && !wartet;
  const knopf = (ziel: Zustand, text: string, farbe: string) => (
    <button disabled={!st.darfAbwesenheit || wartet || echt === 'lang'}
      onClick={() => ziel === 'spaet' ? onSpaetWahl() : z !== ziel && onSetze(ziel)}
      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium min-h-[36px] border transition-colors disabled:opacity-60 ${
        z === ziel ? farbe : 'bg-white border-stone-200 text-stone-600'}`}>{text}</button>
  );
  return (
    <div className="relative rounded-xl overflow-hidden">
      {wischbar && dx > 0 && (
        <div className="absolute inset-0 bg-amber-500 text-white text-sm font-medium flex items-center pl-4 gap-2">
          <DoorOpen size={16} />{dx > 90 ? 'Loslassen: kommt jetzt' : 'kommt …'}
        </div>
      )}
      <div
        className="relative p-2.5 rounded-xl bg-white border border-stone-200/60"
        style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: start === null ? 'transform .2s' : undefined }}
        onTouchStart={(e) => { if (wischbar) setStart(e.touches[0].clientX); }}
        onTouchMove={(e) => { if (start !== null) setDx(Math.max(0, Math.min(160, e.touches[0].clientX - start))); }}
        onTouchEnd={() => { if (start !== null && dx > 90) onKommt(); setStart(null); setDx(0); }}
      >
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0">
            <div className="text-sm text-stone-800 truncate">{s.nachname} {s.vorname}</div>
            {a && (
              <div className="text-[11px] text-stone-500 truncate flex items-center gap-1">
                {echt === 'lang' && <Lock size={11} />}
                {echt === 'lang' && a.vonDatum !== a.bisDatum ? `${a.vonDatum.slice(8)}.–${a.bisDatum.slice(8)}. ` : ''}{a.von}–{a.bis}
                {echt === 'lang' && a.grund && ` · ${a.grund}`}{a.status && ` · ${a.status}`}
              </div>
            )}
          </div>
          {wartet && <Loader2 size={14} className="animate-spin text-stone-400" />}
          {echt === 'lang' ? (
            <span className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-red-50 text-red-700 border border-red-200">fehlt</span>
          ) : (
            <div className="flex gap-1">
              {knopf('da', 'da', 'bg-emerald-600 border-emerald-600 text-white')}
              {knopf('fehlt', 'fehlt', 'bg-red-600 border-red-600 text-white')}
              {knopf('spaet', 'zu spät', 'bg-amber-500 border-amber-500 text-white')}
            </div>
          )}
        </div>
        {a && echt !== 'lang' && !wartet && (
          <div className="mt-2 flex items-center gap-2">
            <select aria-label="Abwesenheitsgrund" value={a.grundId || -1} onChange={(e) => onGrund(Number(e.target.value))}
              className="flex-1 min-w-0 p-1.5 rounded-lg border border-stone-200 bg-white text-xs text-stone-700 min-h-[34px]">
              <option value={-1}>ohne Grund</option>
              {gruende.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
            {z === 'fehlt' && (
              <button onClick={onKommt}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-amber-300 bg-amber-50 text-amber-900 min-h-[34px] flex items-center gap-1">
                <DoorOpen size={13} />kommt
              </button>
            )}
          </div>
        )}
        {spaetOffen && (
          <div className="mt-2 flex flex-wrap gap-1.5 items-center">
            <span className="text-xs text-stone-500 mr-1">Minuten:</span>
            {MINUTEN.map((m) => (
              <button key={m} onClick={() => onSetze('spaet', m)}
                className="px-3 py-1.5 rounded-lg text-xs border border-amber-300 bg-amber-50 text-amber-900 min-h-[36px]">{m}</button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function Stunde() {
  const navigate = useNavigate();
  const ttid = Number(useParams().ttid);
  const [angemeldet, setAngemeldet] = useState(!brauchtAnmeldung());
  const [st, setSt] = useState<WuStunde | null>(gemerkteStunde(ttid) ?? null);
  const [fehler, setFehler] = useState('');
  const [laedt, setLaedt] = useState(false);
  const [offen, setOffen] = useState<Record<number, Zustand>>({});   // angetippt, Antwort steht aus
  const [spaetWahl, setSpaetWahl] = useState<number | null>(null);
  const [lehrstoff, setLehrstoff] = useState<string | null>(null);
  const [eintragText, setEintragText] = useState('');
  const [eintragFuer, setEintragFuer] = useState<Set<number>>(new Set());
  const [beschaeftigt, setBeschaeftigt] = useState('');
  const [gruende, setGruende] = useState<WuGrund[]>([]);
  useEffect(() => { if (angemeldet) wuGruende().then(setGruende).catch(() => { /* Auswahl bleibt leer */ }); }, [angemeldet]);

  const laden = () => {
    setLaedt(true); setFehler('');
    wuStunde(ttid).then(setSt).catch((e) => setFehler(String(e.message || e))).finally(() => setLaedt(false));
  };
  useEffect(() => { if (angemeldet) laden(); }, [angemeldet, ttid]); // eslint-disable-line react-hooks/exhaustive-deps

  const ausfuehren = async (schluessel: string, f: () => Promise<WuStunde>) => {
    setFehler(''); setBeschaeftigt(schluessel);
    try { setSt(await f()); return true; } catch (e) { setFehler(String((e as Error).message || e)); return false; }
    finally { setBeschaeftigt(''); }
  };

  const setze = async (sid: number, z: Zustand, min?: number) => {
    if (!st) return;
    setSpaetWahl(null);
    setOffen((o) => ({ ...o, [sid]: z }));
    setFehler('');
    try {
      const neu = z === 'da' ? await wuAnwesend(ttid, sid) : z === 'fehlt' ? await wuAbwesend(ttid, sid) : await wuVerspaetet(ttid, sid, min ?? 5);
      setSt(neu);
    } catch (e) {
      setFehler(String((e as Error).message || e));
    } finally {
      setOffen((o) => { const n = { ...o }; delete n[sid]; return n; });
    }
  };

  const kommt = (sid: number) => {
    if (!st) return;
    const m = minutenSeitBeginn(st);
    if (m === null) { setSpaetWahl(sid); return; }   // Stunde läuft nicht: Minuten von Hand
    setze(sid, 'spaet', m);
  };

  const grund = (sid: number, id: number) =>
    ausfuehren(`grund-${sid}`, () => wuGrund(ttid, sid, id));

  const zaehler = useMemo(() => {
    if (!st) return { da: 0, fehlt: 0, spaet: 0 };
    const r = { da: 0, fehlt: 0, spaet: 0 };
    for (const s of st.schueler) {
      const z = offen[s.id] ?? zustandAus(st, s.id).z;
      if (z === 'da') r.da++; else if (z === 'spaet') r.spaet++; else r.fehlt++;
    }
    return r;
  }, [st, offen]);

  const titel = st ? `${st.fach} · ${st.klassen.split(', ').length > 3 ? `${st.klassen.split(', ').slice(0, 3).join(', ')} …` : st.klassen}` : 'Klassenbuch';
  const unter = st ? `${new Date(`${st.datum}T00:00:00`).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' })} · ${st.beginn}–${st.ende}` : '';

  return (
    <div className="pb-10">
      <Header title={titel} subtitle={unter} onBack={() => navigate(-1)}
        action={angemeldet && (
          <button onClick={laden} aria-label="Neu laden" className="p-2 text-stone-600 min-h-[44px] min-w-[44px] flex items-center justify-center">
            <RefreshCw size={18} className={laedt ? 'animate-spin' : ''} />
          </button>
        )} />
      {!angemeldet && <WebUntisAnmeldung onFertig={() => setAngemeldet(true)} />}
      {fehler && <div className="p-3 mb-3 rounded-xl bg-red-50 text-red-700 text-sm">{fehler}</div>}
      {angemeldet && !st && laedt && (
        <div className="flex items-center justify-center gap-2 py-10 text-stone-500 text-sm"><Loader2 size={16} className="animate-spin" />Lädt aus WebUntis …</div>
      )}
      {st && (
        <>
          {/* Anwesenheit */}
          <section className="mb-5">
            <div className="flex items-baseline justify-between mb-2">
              <h3 className="font-display text-lg text-stone-800">Anwesenheit</h3>
              <span className="text-xs text-stone-500">{zaehler.da} da · {zaehler.fehlt} fehlen · {zaehler.spaet} zu spät</span>
            </div>
            <div className={`mb-3 p-3 rounded-xl text-sm flex items-center gap-2 ${st.kontrolliert ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>
              {st.kontrolliert ? <><CheckCircle2 size={16} />Abwesenheiten sind kontrolliert.</> : st.kontrolleMoeglich ? (
                <>
                  <span className="flex-1">Abwesenheiten noch nicht kontrolliert.</span>
                  <button disabled={!!beschaeftigt} onClick={() => ausfuehren('kontrolle', () => wuKontrolliert(ttid))}
                    className="px-3 py-2 rounded-lg bg-stone-800 text-white text-xs font-medium min-h-[36px] disabled:opacity-50">
                    {beschaeftigt === 'kontrolle' ? <Loader2 size={14} className="animate-spin" /> : 'Kontrolle abschließen'}
                  </button>
                </>
              ) : <><Clock size={16} />Kontrolle ab 15 Minuten vor Stundenbeginn möglich.</>}
            </div>
            {!st.darfAbwesenheit && <p className="text-xs text-stone-500 mb-2">Für diese Stunde darfst du in WebUntis keine Abwesenheiten eintragen.</p>}
            <div className="space-y-1.5">
              {st.schueler.map((s) => {
                const { z: echt, a } = zustandAus(st, s.id);
                return (
                  <SchuelerZeile key={s.id} st={st} s={s} z={offen[s.id] ?? echt} echt={echt} a={a}
                    wartet={s.id in offen || beschaeftigt === `grund-${s.id}`} gruende={gruende} spaetOffen={spaetWahl === s.id}
                    onSetze={(z, m) => setze(s.id, z, m)} onKommt={() => kommt(s.id)}
                    onSpaetWahl={() => setSpaetWahl(spaetWahl === s.id ? null : s.id)} onGrund={(id) => grund(s.id, id)} />
                );
              })}
            </div>
            <p className="mt-2 text-[11px] text-stone-500 flex items-center gap-1"><Lock size={11} />Kommt jemand später: Zeile nach rechts wischen oder „kommt“ – die Minuten setzt die App. Längere Abwesenheiten (z. B. ganzer Tag) änderst du in WebUntis.</p>
          </section>

          {/* Lehrstoff */}
          <section className="mb-5">
            <h3 className="font-display text-lg text-stone-800 mb-2 flex items-center gap-2"><BookOpen size={18} />Lehrstoff</h3>
            <textarea className="w-full p-3 rounded-xl border border-stone-300 bg-white text-sm text-stone-800 min-h-[72px]"
              placeholder="Was war Thema der Stunde?" maxLength={1000}
              value={lehrstoff ?? st.lehrstoff} onChange={(e) => setLehrstoff(e.target.value)} />
            {lehrstoff !== null && lehrstoff !== st.lehrstoff && (
              <button disabled={!!beschaeftigt}
                onClick={async () => { if (await ausfuehren('lehrstoff', () => wuLehrstoff(ttid, lehrstoff))) setLehrstoff(null); }}
                className="mt-2 w-full p-3 rounded-xl bg-stone-800 text-white text-sm font-medium min-h-[44px] disabled:opacity-50">
                {beschaeftigt === 'lehrstoff' ? 'Speichert …' : 'Lehrstoff speichern'}
              </button>
            )}
          </section>

          {/* Klassenbucheinträge */}
          <section>
            <h3 className="font-display text-lg text-stone-800 mb-2 flex items-center gap-2"><NotebookPen size={18} />Klassenbucheinträge</h3>
            {st.eintraege.length === 0 && <p className="text-sm text-stone-500 mb-2">Noch keine Einträge in dieser Stunde.</p>}
            <div className="space-y-1.5 mb-3">
              {st.eintraege.map((e) => (
                <div key={e.id} className="p-3 rounded-xl bg-white/70 border border-stone-200/60 flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-stone-800">{e.text}</div>
                    <div className="text-[11px] text-stone-500">{e.schueler} · {e.lehrkraft}</div>
                  </div>
                  <button aria-label="Eintrag löschen" disabled={!!beschaeftigt}
                    onClick={() => { if (confirm('Diesen Klassenbucheintrag in WebUntis löschen?')) ausfuehren(`del-${e.id}`, () => wuEintragLoeschen(ttid, e.id)); }}
                    className="p-2 text-stone-400 min-h-[36px] min-w-[36px] flex items-center justify-center disabled:opacity-50">
                    {beschaeftigt === `del-${e.id}` ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                  </button>
                </div>
              ))}
            </div>
            {st.darfEintrag ? (
              <div className="p-3 rounded-xl border border-stone-200 bg-white/60">
                <p className="text-xs text-stone-500 mb-2">Für wen?</p>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {st.schueler.map((s) => (
                    <button key={s.id} onClick={() => { const n = new Set(eintragFuer); if (n.has(s.id)) n.delete(s.id); else n.add(s.id); setEintragFuer(n); }}
                      className={`px-2.5 py-1.5 rounded-lg text-xs border min-h-[32px] ${eintragFuer.has(s.id) ? 'bg-stone-800 text-white border-stone-800' : 'bg-white border-stone-200 text-stone-700'}`}>
                      {s.nachname} {s.vorname.slice(0, 1)}.
                    </button>
                  ))}
                </div>
                <textarea className="w-full p-3 rounded-xl border border-stone-300 bg-white text-sm text-stone-800 min-h-[64px]"
                  placeholder="Text des Eintrags" maxLength={1000} value={eintragText} onChange={(e) => setEintragText(e.target.value)} />
                <button disabled={!eintragText.trim() || eintragFuer.size === 0 || !!beschaeftigt}
                  onClick={async () => {
                    if (await ausfuehren('eintrag', () => wuEintrag(ttid, [...eintragFuer], eintragText.trim()))) { setEintragText(''); setEintragFuer(new Set()); }
                  }}
                  className="mt-2 w-full p-3 rounded-xl bg-stone-800 text-white text-sm font-medium min-h-[44px] disabled:opacity-40">
                  {beschaeftigt === 'eintrag' ? 'Speichert …' : 'Eintrag in WebUntis speichern'}
                </button>
              </div>
            ) : <p className="text-xs text-stone-500">Für diese Stunde darfst du keine Klassenbucheinträge anlegen.</p>}
          </section>
          <p className="mt-6 text-[11px] text-stone-500 text-center">Alles steht nur in WebUntis. Auf diesem Gerät wird nichts gespeichert.</p>
        </>
      )}
    </div>
  );
}
