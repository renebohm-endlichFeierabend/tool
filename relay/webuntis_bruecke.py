#!/usr/bin/env python3
"""WebUntis-Brücke des Feierabend-Notenbuchs, Fassung Endlich Feierabend (Hetzner).

Gleicher Ablauf und gleiche Aufträge wie relay/webuntis.php (Schulfassung auf Strato), aber für Lehrkräfte verschiedener
Schulen: Server („xyz.webuntis.com“) und Schulname kommen aus dem Auftrag. Nur Python-Standardbibliothek.

Aufträge (POST, JSON), jeweils mit "benutzer", "passwort", "server", "schule":
  {"aktion":"pruefen"} | {"aktion":"kurse"} | {"aktion":"schueler","lsId":1} | {"aktion":"matrix","lsId":1}
  | {"aktion":"eintragen","lsId":1,"eintraege":[...],"probe":false}

Schutz:
- Kein offener Weiterleiter: Ziel nur https://<name>.webuntis.com (Regex), Weiterleitungen nur auf denselben Host.
- Speichert und protokolliert nichts: keine Zugangsdaten, keine Inhalte, kein Zugriffslog (log_message ist leer),
  Fehlermeldungen ohne Inhalte. Die WebUntis-Sitzung lebt nur für einen Auftrag im Arbeitsspeicher.
- CORS nur für die Herkunft aus NB_HERKUNFT (Vorgabe https://notenbuch.endlich-feierabend-ki.de), andere → 403.
- Drossel je IP im Arbeitsspeicher (NB_JE_MINUTE, Vorgabe 40), Größenlimits wie die PHP-Fassung.
- Lauscht nur auf 127.0.0.1 (NB_HOST, NB_PORT, Vorgabe 8095); davor Caddy mit TLS.
"""

import html
import json
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime
from http.cookiejar import CookieJar
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERKUNFT = [h.strip() for h in os.environ.get("NB_HERKUNFT", "https://notenbuch.endlich-feierabend-ki.de").split(",")
            if h.strip()]
MAX_ANFRAGE = 300_000
MAX_EINTRAEGE = 60
JE_MINUTE = int(os.environ.get("NB_JE_MINUTE", "40"))
SERVER_RE = re.compile(r"^[a-z0-9-]{1,63}\.webuntis\.com$")
SCHULE_RE = re.compile(r"^[A-Za-z0-9 ._+\-]{1,80}$")
AKTIONEN = ("pruefen", "kurse", "schueler", "matrix", "eintragen")
TIMEOUT = 40


class UntisFehler(Exception):
    """Fehler, dessen Text an die Lehrkraft gehen darf (ohne Inhalte)."""


# ---------------------------------------------------------------- Drossel (nur im Speicher)

_zeiten: dict[str, list[float]] = {}
_sperre = threading.Lock()


def drossel(ip: str, jetzt: float | None = None) -> bool:
    """True, wenn die Anfrage erlaubt ist. Merkt sich nur Zeitstempel je IP, höchstens eine Minute lang."""
    jetzt = time.time() if jetzt is None else jetzt
    with _sperre:
        for k in [k for k, v in _zeiten.items() if not v or jetzt - v[-1] >= 60]:
            del _zeiten[k]
        z = [t for t in _zeiten.get(ip, []) if jetzt - t < 60]
        if len(z) >= JE_MINUTE:
            _zeiten[ip] = z
            return False
        z.append(jetzt)
        _zeiten[ip] = z
        return True


# ---------------------------------------------------------------- WebUntis-Sitzung


class _NurGleicherHost(urllib.request.HTTPRedirectHandler):
    def __init__(self, host: str):
        self.host = host

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        ziel = urllib.parse.urlsplit(newurl)
        if ziel.scheme != "https" or ziel.hostname != self.host:
            raise UntisFehler("WebUntis leitet auf eine fremde Adresse weiter.")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _nur_https():
    """Opener ohne Proxy aus der Umgebung und ohne http/ftp/file."""
    return [urllib.request.ProxyHandler({}), urllib.request.HTTPSHandler()]


class Sitzung:
    def __init__(self, server: str, schule: str, benutzer: str, passwort: str, opener=None):
        if not SERVER_RE.match(server):
            raise UntisFehler("Ungültiger WebUntis-Server (Form: name.webuntis.com).")
        self.server, self.schule = server, schule
        self.basis = f"https://{server}/WebUntis"
        self.csrf = self.tenant = ""
        self.opener = opener or urllib.request.build_opener(
            *_nur_https(), urllib.request.HTTPCookieProcessor(CookieJar()), _NurGleicherHost(server))
        self._anmelden(benutzer, passwort)

    def _roh(self, methode: str, url: str, kopf: dict | None = None, inhalt: bytes | None = None) -> tuple[int, str]:
        if urllib.parse.urlsplit(url).hostname != self.server:
            raise UntisFehler("Interner Fehler in der Brücke.")
        req = urllib.request.Request(url, data=inhalt, method=methode,
                                     headers={"User-Agent": "Mozilla/5.0 (feierabend-notenbuch)", **(kopf or {})})
        try:
            with self.opener.open(req, timeout=TIMEOUT) as r:
                return r.status, r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode("utf-8", "replace")
        except UntisFehler:
            raise
        except Exception as e:  # noqa: BLE001 – Netzfehler ohne Inhalt melden
            raise UntisFehler("WebUntis ist nicht erreichbar.") from e

    def _anmelden(self, benutzer: str, passwort: str) -> None:
        self._roh("GET", f"{self.basis}/?school={urllib.parse.quote(self.schule)}")
        inhalt = urllib.parse.urlencode({"school": self.schule, "j_username": benutzer, "j_password": passwort,
                                         "token": ""}).encode()
        _, text = self._roh("POST", f"{self.basis}/j_spring_security_check",
                            {"Accept": "application/json", "Content-Type": "application/x-www-form-urlencoded"}, inhalt)
        try:
            j = json.loads(text)
        except ValueError:
            j = None
        if not isinstance(j, dict) or j.get("state") != "SUCCESS":
            raise UntisFehler("Anmeldung bei WebUntis fehlgeschlagen. Schule, Benutzername oder Passwort prüfen.")
        _, seite = self._roh("GET", f"{self.basis}/embedded.do?showSidebar=false")
        m = re.search(r'"csrfToken":"([^"]+)"', seite)
        self.csrf = m.group(1) if m else ""
        m = re.search(r'"tenantId":"?(\d+)', seite)
        self.tenant = m.group(1) if m else ""

    def abmelden(self) -> None:
        """Sitzung bei WebUntis beenden (nach jedem Auftrag, seit 2026-12-04). Fehler werden verschluckt: der Auftrag ist
        dann schon erledigt, und die Sitzung wird ohnehin nie wiederverwendet. [U] Abmelde-Adresse wie die Weboberfläche
        (Spring Security), mit echtem WebUntis nicht geprüft."""
        try:
            self._roh("GET", f"{self.basis}/j_spring_security_logout")
        except Exception:  # noqa: BLE001
            pass
        self.csrf = self.tenant = ""

    def anfrage(self, methode: str, pfad: str, params: dict | None = None, body=None, roh: bool = False):
        url = f"{self.basis}/{pfad}" + (("?" + urllib.parse.urlencode(params)) if params else "")
        kopf = {"Accept": "application/json"}
        if self.tenant:
            kopf["Tenant-Id"] = self.tenant
        if methode != "GET":
            kopf["Content-Type"] = "application/json"
            kopf["X-CSRF-TOKEN"] = self.csrf
        code, text = self._roh(methode, url, kopf, None if body is None else json.dumps(body).encode())
        if roh:
            if "j_spring_security_check" in text[:5000]:
                raise UntisFehler("WebUntis-Sitzung abgelaufen.")
            return text
        try:
            j = json.loads(text)
        except ValueError:
            j = None
        if not isinstance(j, dict):
            raise UntisFehler(f"WebUntis antwortet nicht mit JSON ({code}).")
        if code >= 400 or j.get("errors") or j.get("isSessionTimeout"):
            raise UntisFehler(f"WebUntis meldet einen Fehler ({code}).")
        return j["data"] if "data" in j else j


# ---------------------------------------------------------------- Auswertung (wie webuntis.php)


def text_aus(fragment: str) -> str:
    fragment = re.sub(r"<tooltip>.*?</tooltip>|<script.*?</script>|<[^>]+>", " ", fragment, flags=re.S)
    return re.sub(r"\s+", " ", html.unescape(fragment)).strip()


def datum_aus(wert) -> str:
    s = str(wert or "")
    return f"{s[:4]}-{s[4:6]}-{s[6:8]}" if len(s) == 8 else ""


def datum_nach(iso: str) -> int:
    try:
        d = datetime.strptime(iso, "%Y-%m-%d").date()
    except (TypeError, ValueError):
        raise UntisFehler("Ungültiges Datum.") from None
    if d.isoformat() != iso:
        raise UntisFehler("Ungültiges Datum.")
    return int(iso.replace("-", ""))


def _zeilen(t: str) -> list[str]:
    return re.findall(r"<tr[^>]*>(.*?)</tr>", t, flags=re.S)


def _zellen(tr: str, tag: str = "td") -> list[str]:
    return [text_aus(x) for x in re.findall(rf"<{tag}[^>]*>(.*?)</{tag}>", tr, flags=re.S)]


def kurse(s: Sitzung) -> list[dict]:
    t = s.anfrage("GET", "lessonlist.do", {"my": "true"}, roh=True)
    aus = []
    for tr in _zeilen(t):
        m = re.search(r"lessonstudentlist\?lsid=(\d+)", tr)
        if not m:
            continue
        zellen = _zellen(tr)
        tipps = [html.unescape(x.strip()) for x in re.findall(r"<tooltip>(.*?)</tooltip>", tr, flags=re.S)]
        if len(zellen) < 6 or zellen[2] != "Unterricht":
            continue
        klassen = tipps[0] if tipps and tipps[0] else zellen[3]
        if not klassen or len(klassen) > 20 or zellen[5] == "AUFSICHT":
            continue
        aus.append({"lsId": int(m.group(1)), "klassen": klassen, "gruppe": zellen[4], "fach": zellen[5],
                    "fachname": tipps[1] if len(tipps) > 1 else zellen[5]})
    return aus


def schuelerliste(s: Sitzung, ls_id: int) -> list[dict]:
    t = s.anfrage("GET", "lessonstudentlist.do", {"lsid": ls_id, "startDate": date.today().strftime("%Y%m%d")}, roh=True)
    kopf = _zellen(t, "th")
    if "Familienname" not in kopf or "Vorname" not in kopf:
        raise UntisFehler("Schülerliste hat ein unbekanntes Format.")
    i_nach, i_vor = kopf.index("Familienname"), kopf.index("Vorname")
    i_kl = kopf.index("Klasse") if "Klasse" in kopf else None
    i_aus = kopf.index("Austrittsdatum") if "Austrittsdatum" in kopf else None
    aus = []
    for tr in _zeilen(t):
        zellen = _zellen(tr)
        m = re.search(r"studentId=(\d+)", tr)
        if not m or len(zellen) <= max(i_nach, i_vor):
            continue
        aus.append({"id": int(m.group(1)), "nachname": zellen[i_nach], "vorname": zellen[i_vor],
                    "klasse": zellen[i_kl] if i_kl is not None and i_kl < len(zellen) else "",
                    "austritt": zellen[i_aus] if i_aus is not None and i_aus < len(zellen) else ""})
    return aus


def matrix(s: Sitzung, ls_id: int) -> dict:
    meta = s.anfrage("GET", "api/classreg/gradesmatrix/meta", {"lessonId": ls_id})
    jahr = meta["schoolyear"]["id"]
    daten = s.anfrage("GET", "api/classreg/gradesmatrix/data", {"lsId": ls_id, "schoolyearOrSemesterId": jahr})
    rows = daten.get("rows") or []
    if not rows:
        raise UntisFehler("Der Unterricht hat keine Schüler.")
    ed = s.anfrage("GET", "api/classreg/grade/gradeEditor/meta", {
        "lessonId": ls_id, "studentId": rows[0]["student"]["id"], "examId": -1, "gradeId": -1, "periodId": -1})
    schemata = ed.get("markSchemata") or []
    schema = next((x for x in schemata if x.get("id") == ed.get("defaultMarkSchemaId")), None)
    schema = schema or (schemata[0] if schemata else None)
    schueler = []
    for r in rows:
        noten = []
        for g in r.get("grades") or []:
            noten.append({"id": g["id"], "examTypeId": g["examTypeId"], "art": g["examType"]["name"],
                          "examId": ((g.get("exam") or {}).get("id")) or g.get("examId") or 0,
                          "note": g["mark"]["name"], "datum": datum_aus(g.get("date")), "text": g.get("text") or ""})
        noten.sort(key=lambda n: (n["datum"], n["art"]))
        schueler.append({"id": r["student"]["id"], "name": r["student"]["name"], "noten": noten})
    pruefungen = []
    for c in daten.get("gradeColumns") or []:
        if not c.get("exam"):
            continue
        pruefungen.append({"examId": c["exam"]["id"], "name": c["exam"]["name"], "datum": datum_aus(c["exam"].get("date")),
                           "examTypeId": c["examType"]["id"],
                           "art": c["examType"].get("longname") or c["examType"]["name"]})
    return {
        "lsId": ls_id, "kurs": meta.get("lesson"), "schuljahr": meta["schoolyear"]["name"],
        "darfAnlegen": bool(meta.get("canCreateGrade")), "darfAendern": bool(meta.get("canWriteGrade")),
        "notenarten": [{"id": e["id"], "name": e.get("longname") or e["name"], "kurz": e["name"],
                        "markSchemaId": e.get("markSchemaId")} for e in ed.get("examTypes") or []],
        "pruefungen": pruefungen,
        "notenschluessel": {"id": schema["id"], "name": schema["name"],
                            "noten": [{"id": m["id"], "name": m["name"]} for m in schema["marks"]]} if schema else None,
        "schueler": schueler,
    }


def eintragen(s: Sitzung, ls_id: int, eintraege: list, probe: bool = False) -> dict:
    vorher = matrix(s, ls_id)
    pruefungen = {p["examId"]: p for p in vorher["pruefungen"]}
    schl = vorher.get("notenschluessel")
    if not schl:
        raise UntisFehler("Kein Notenschlüssel gefunden.")
    marks = {m["name"]: m["id"] for m in schl["noten"]}
    arten = {a["id"]: a for a in vorher["notenarten"]}
    schueler = {x["id"]: x for x in vorher["schueler"]}
    ergebnisse, koerper = [], []
    for i, e in enumerate(eintraege):
        e = dict(e) if isinstance(e, dict) else {}
        exam_id = _int(e.get("examId"), -1) or -1
        if exam_id > 0 and exam_id in pruefungen:
            e["examTypeId"], e["datum"] = pruefungen[exam_id]["examTypeId"], pruefungen[exam_id]["datum"]
        eintraege[i] = e
        sid, art, note = _int(e.get("studentId"), 0), _int(e.get("examTypeId"), 0), str(e.get("note") or "").strip()
        res = {"studentId": sid, "name": schueler.get(sid, {}).get("name", "?"), "note": note}
        try:
            if sid not in schueler:
                raise UntisFehler("Schüler gehört nicht zu diesem Unterricht")
            if art not in arten:
                raise UntisFehler("Unbekannte Notenart")
            if exam_id > 0 and exam_id not in pruefungen:
                raise UntisFehler("Unbekannte Prüfung")
            if note not in marks:
                raise UntisFehler(f"Note „{note[:10]}“ gibt es im Notenschlüssel nicht")
            grade_id = _int(e.get("gradeId"), -1) or -1
            if grade_id > 0 and grade_id not in [n["id"] for n in schueler[sid]["noten"]]:
                raise UntisFehler("Die zu ändernde Note gehört nicht zu diesem Schüler")
            body = {"periodId": -1, "gradeId": grade_id, "studentId": sid, "lessonId": ls_id, "examId": exam_id,
                    "examTypeId": art, "markSchemaId": schl["id"], "markId": marks[note],
                    "text": str(e.get("text") or "")[:200], "date": datum_nach(str(e.get("datum") or ""))}
            if probe:
                koerper.append(body)
                res["status"] = "probe"
            else:
                s.anfrage("POST", "api/classreg/grade/grade", body=body)
                res["status"] = "gesendet"
        except UntisFehler as f:
            res["status"], res["fehler"] = "fehler", str(f)
        ergebnisse.append(res)
    if probe:
        return {"ergebnisse": ergebnisse, "aufrufe": koerper}
    nachher = {x["id"]: x for x in matrix(s, ls_id)["schueler"]}
    for i, e in enumerate(eintraege):
        if ergebnisse[i]["status"] != "gesendet":
            continue
        exam_id = _int(e.get("examId"), -1) or -1
        da = any(n["examTypeId"] == _int(e.get("examTypeId"), 0) and n["note"] == ergebnisse[i]["note"]
                 and (n["examId"] == exam_id if exam_id > 0 else n["datum"] == e.get("datum"))
                 for n in nachher.get(_int(e.get("studentId"), 0), {}).get("noten", []))
        ergebnisse[i]["status"] = "ok" if da else "fehler"
        if not da:
            ergebnisse[i]["fehler"] = "Nach dem Speichern nicht in WebUntis gefunden"
    return {"ergebnisse": ergebnisse, "matrix": {"schueler": list(nachher.values())}}


def _int(wert, vorgabe: int) -> int:
    try:
        return int(wert)
    except (TypeError, ValueError):
        return vorgabe


# ---------------------------------------------------------------- Auftrag


def ausfuehren(auftrag: dict, sitzung_fabrik=Sitzung) -> tuple[int, dict]:
    """Auftrag prüfen und ausführen. Rückgabe (HTTP-Status, Antwort). Zugangsdaten verlassen diese Funktion nie."""
    benutzer = str(auftrag.get("benutzer") or "").strip()
    passwort = str(auftrag.get("passwort") or "")
    server = str(auftrag.get("server") or "").strip().lower()
    schule = str(auftrag.get("schule") or "").strip()
    if not benutzer or not passwort or len(benutzer) > 100 or len(passwort) > 200:
        return 400, {"fehler": "WebUntis-Benutzername und Passwort fehlen."}
    if not SERVER_RE.match(server):
        return 400, {"fehler": "WebUntis-Server fehlt oder hat nicht die Form name.webuntis.com."}
    if not SCHULE_RE.match(schule):
        return 400, {"fehler": "Schulname fehlt oder enthält unerlaubte Zeichen."}
    aktion = str(auftrag.get("aktion") or "")
    if aktion not in AKTIONEN:
        return 400, {"fehler": "Unbekannter Auftrag."}
    ls_id = _int(auftrag.get("lsId"), 0)
    if aktion in ("schueler", "matrix", "eintragen") and ls_id <= 0:
        return 400, {"fehler": "Unterricht (lsId) fehlt."}
    eintraege = auftrag.get("eintraege")
    if aktion == "eintragen" and (not isinstance(eintraege, list) or not eintraege or len(eintraege) > MAX_EINTRAEGE):
        return 400, {"fehler": f"Keine oder zu viele Einträge (höchstens {MAX_EINTRAEGE})."}
    s = None
    try:
        s = sitzung_fabrik(server, schule, benutzer, passwort)
        del passwort
        auftrag.pop("passwort", None)
        if aktion == "pruefen":
            return 200, {"ok": True}
        if aktion == "kurse":
            return 200, {"kurse": kurse(s)}
        if aktion == "schueler":
            return 200, {"schueler": schuelerliste(s, ls_id)}
        if aktion == "matrix":
            return 200, matrix(s, ls_id)
        return 200, eintragen(s, ls_id, list(eintraege), bool(auftrag.get("probe")))
    except UntisFehler as f:
        return 502, {"fehler": str(f)}
    except Exception:  # noqa: BLE001 – nie Inhalte nach außen oder ins Log
        return 500, {"fehler": "Interner Fehler in der Brücke."}
    finally:
        if s is not None:
            s.abmelden()  # nach jedem Auftrag, auch nach Fehlern


class Handler(BaseHTTPRequestHandler):
    server_version = "nb-bruecke"
    sys_version = ""

    def log_message(self, *args):  # nichts protokollieren
        pass

    def log_error(self, *args):
        pass

    def _herkunft(self) -> str | None:
        """Erlaubte Herkunft oder None. Leere Herkunft (kein Browser) ist erlaubt, bekommt aber kein CORS."""
        h = self.headers.get("Origin", "")
        if h and h not in HERKUNFT:
            return None
        return h

    def _antwort(self, code: int, daten: dict | None, herkunft: str = "") -> None:
        roh = b"" if daten is None else json.dumps(daten, ensure_ascii=False).encode()
        self.send_response(code)
        if herkunft:
            self.send_header("Access-Control-Allow-Origin", herkunft)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Max-Age", "600")
        if daten is not None:
            self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Length", str(len(roh)))
        self.end_headers()
        if roh:
            self.wfile.write(roh)

    def do_OPTIONS(self):  # noqa: N802
        h = self._herkunft()
        if h is None:
            return self._antwort(403, {"fehler": "Herkunft nicht erlaubt."})
        self._antwort(204, None, h)

    def do_GET(self):  # noqa: N802
        self._antwort(405, {"fehler": "Nur POST."})

    def do_POST(self):  # noqa: N802
        h = self._herkunft()
        if h is None:
            return self._antwort(403, {"fehler": "Herkunft nicht erlaubt."})
        ip = self.headers.get("X-Forwarded-For", "").split(",")[0].strip() or self.client_address[0]
        if not drossel(ip):
            return self._antwort(429, {"fehler": "Zu viele Anfragen. Bitte eine Minute warten."}, h)
        laenge = _int(self.headers.get("Content-Length"), -1)
        if laenge < 0 or laenge > MAX_ANFRAGE:
            return self._antwort(413, {"fehler": "Anfrage zu groß."}, h)
        try:
            auftrag = json.loads(self.rfile.read(laenge) or b"null")
        except ValueError:
            auftrag = None
        if not isinstance(auftrag, dict):
            return self._antwort(400, {"fehler": "Ungültige Anfrage."}, h)
        code, daten = ausfuehren(auftrag)
        del auftrag
        self._antwort(code, daten, h)


def main() -> None:
    host = os.environ.get("NB_HOST", "127.0.0.1")
    port = int(os.environ.get("NB_PORT", "8095"))
    ThreadingHTTPServer((host, port), Handler).serve_forever()


if __name__ == "__main__":
    main()
