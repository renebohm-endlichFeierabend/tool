"""Tests der WebUntis-Brücke (EF-Fassung). Nur Standardbibliothek, kein Netz: WebUntis ist nachgestellt.
Aufruf: python3 -m unittest relay/test_webuntis_bruecke.py"""

import io
import json
import os
import sys
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(__file__))
import webuntis_bruecke as wb  # noqa: E402

SERVER, SCHULE = "beispielschule.webuntis.com", "beispielschule"

LESSONLIST = """<table><tr><td>x</td><td>y</td><td>Unterricht</td><td>8a</td><td>G1</td><td>M</td>
<td><a href="lessonstudentlist?lsid=101">Liste</a><tooltip>8a</tooltip><tooltip>Mathematik</tooltip></td></tr>
<tr><td>x</td><td>y</td><td>Unterricht</td><td>8a</td><td></td><td>AUFSICHT</td>
<td><a href="lessonstudentlist?lsid=102">Liste</a></td></tr></table>"""
STUDENTS = """<table><tr><th>Familienname</th><th>Vorname</th><th>Klasse</th></tr>
<tr><td><a href="x?studentId=7">Muster</a></td><td>Erika</td><td>8a</td></tr></table>"""


def matrix_daten(noten):
    return {"data": {"rows": [{"student": {"id": 7, "name": "Muster Erika"}, "grades": noten}], "gradeColumns": []}}


class FakeAntwort(io.BytesIO):
    def __init__(self, status, text):
        super().__init__(text.encode())
        self.status = status

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class FakeOpener:
    """Antwortet je Pfad wie WebUntis; merkt sich alle URLs (für die Host-Prüfung)."""

    def __init__(self, login_ok=True):
        self.urls, self.posts, self.login_ok = [], [], login_ok
        self.noten = []

    def open(self, req, timeout=None):
        url = req.full_url
        self.urls.append(url)
        pfad = url.split("/WebUntis/", 1)[-1]
        if pfad.startswith("j_spring_security_check"):
            return FakeAntwort(200, json.dumps({"state": "SUCCESS" if self.login_ok else "ERROR"}))
        if pfad.startswith("embedded.do"):
            return FakeAntwort(200, '{"csrfToken":"abc","tenantId":"42"}')
        if pfad.startswith("lessonlist.do"):
            return FakeAntwort(200, LESSONLIST)
        if pfad.startswith("lessonstudentlist.do"):
            return FakeAntwort(200, STUDENTS)
        if pfad.startswith("api/classreg/gradesmatrix/meta"):
            return FakeAntwort(200, json.dumps({"data": {"schoolyear": {"id": 5, "name": "2026/27"}, "canCreateGrade": True,
                                                         "canWriteGrade": True, "lesson": {"id": 101}}}))
        if pfad.startswith("api/classreg/gradesmatrix/data"):
            return FakeAntwort(200, json.dumps(matrix_daten(self.noten)))
        if pfad.startswith("api/classreg/grade/gradeEditor/meta"):
            return FakeAntwort(200, json.dumps({"data": {
                "examTypes": [{"id": 3, "name": "SoMi", "longname": "Sonstige Mitarbeit", "markSchemaId": 1}],
                "markSchemata": [{"id": 1, "name": "Noten", "marks": [{"id": 11, "name": "2"}, {"id": 12, "name": "3"}]}],
                "defaultMarkSchemaId": 1}}))
        if pfad.startswith("api/classreg/grade/grade"):
            body = json.loads(req.data)
            self.posts.append((dict(req.headers), body))
            self.noten.append({"id": 900, "examTypeId": body["examTypeId"], "examType": {"name": "SoMi"},
                               "examId": -1, "mark": {"name": "2"}, "date": body["date"]})
            return FakeAntwort(200, json.dumps({"data": {}}))
        return FakeAntwort(200, "")


def sitzung(opener):
    return lambda server, schule, b, p: wb.Sitzung(server, schule, b, p, opener=opener)


def auftrag(**kw):
    return {"benutzer": "lehrkraft", "passwort": "geheim", "server": SERVER, "schule": SCHULE, **kw}


class Pruefungen(unittest.TestCase):
    def test_kein_offener_weiterleiter(self):
        for server in ("evil.com", "x.webuntis.com.evil.com", "webuntis.com", "a/b.webuntis.com", "A.webuntis.com:443"):
            code, d = wb.ausfuehren(auftrag(aktion="pruefen", server=server), sitzung(FakeOpener()))
            self.assertEqual(code, 400, server)
        self.assertEqual(wb.ausfuehren(auftrag(aktion="pruefen", schule="x\ny"), sitzung(FakeOpener()))[0], 400)

    def test_nur_ziel_host(self):
        op = FakeOpener()
        code, d = wb.ausfuehren(auftrag(aktion="kurse"), sitzung(op))
        self.assertEqual(code, 200)
        self.assertTrue(all(u.startswith(f"https://{SERVER}/WebUntis/") for u in op.urls))
        self.assertEqual(d["kurse"], [{"lsId": 101, "klassen": "8a", "gruppe": "G1", "fach": "M", "fachname": "Mathematik"}])

    def test_pflichtfelder_und_auftraege(self):
        self.assertEqual(wb.ausfuehren(auftrag(aktion="pruefen", passwort=""), sitzung(FakeOpener()))[0], 400)
        self.assertEqual(wb.ausfuehren(auftrag(aktion="loeschen"), sitzung(FakeOpener()))[0], 400)
        self.assertEqual(wb.ausfuehren(auftrag(aktion="matrix"), sitzung(FakeOpener()))[0], 400)
        self.assertEqual(wb.ausfuehren(auftrag(aktion="eintragen", lsId=101, eintraege=[{}] * 61),
                                       sitzung(FakeOpener()))[0], 400)

    def test_abmelden_nach_jedem_auftrag(self):
        for kw in ({"aktion": "pruefen"}, {"aktion": "kurse"}, {"aktion": "matrix", "lsId": 101}):
            op = FakeOpener()
            self.assertEqual(wb.ausfuehren(auftrag(**kw), sitzung(op))[0], 200)
            self.assertTrue(op.urls[-1].endswith("/WebUntis/j_spring_security_logout"), kw)
            self.assertEqual(sum(u.endswith("j_spring_security_logout") for u in op.urls), 1)

    def test_abmelden_auch_nach_fehler(self):
        op = FakeOpener()
        op.open_orig = op.open

        def kaputt(req, timeout=None):
            if "lessonlist.do" in req.full_url:
                raise OSError("weg")
            return op.open_orig(req, timeout)
        op.open = kaputt
        code, _ = wb.ausfuehren(auftrag(aktion="kurse"), sitzung(op))
        self.assertEqual(code, 502)
        self.assertTrue(op.urls[-1].endswith("j_spring_security_logout"))

    def test_anmeldung_falsch(self):
        code, d = wb.ausfuehren(auftrag(aktion="pruefen"), sitzung(FakeOpener(login_ok=False)))
        self.assertEqual(code, 502)
        self.assertNotIn("geheim", json.dumps(d))

    def test_schueler_und_matrix(self):
        self.assertEqual(wb.ausfuehren(auftrag(aktion="schueler", lsId=101), sitzung(FakeOpener()))[1]["schueler"][0]["vorname"],
                         "Erika")
        code, m = wb.ausfuehren(auftrag(aktion="matrix", lsId=101), sitzung(FakeOpener()))
        self.assertEqual(code, 200)
        self.assertEqual(m["notenschluessel"]["noten"][0]["name"], "2")

    def test_eintragen_mit_kontrolle_und_csrf(self):
        op = FakeOpener()
        e = [{"studentId": 7, "examTypeId": 3, "note": "2", "datum": "2026-12-01"}]
        code, d = wb.ausfuehren(auftrag(aktion="eintragen", lsId=101, eintraege=e), sitzung(op))
        self.assertEqual(code, 200)
        self.assertEqual(d["ergebnisse"][0]["status"], "ok")
        kopf, body = op.posts[0]
        self.assertEqual(kopf.get("X-csrf-token"), "abc")
        self.assertEqual(body["markId"], 11)

    def test_eintragen_probe_sendet_nichts(self):
        op = FakeOpener()
        e = [{"studentId": 7, "examTypeId": 3, "note": "2", "datum": "2026-12-01"},
             {"studentId": 8, "examTypeId": 3, "note": "2", "datum": "2026-12-01"}]
        code, d = wb.ausfuehren(auftrag(aktion="eintragen", lsId=101, eintraege=e, probe=True), sitzung(op))
        self.assertEqual([x["status"] for x in d["ergebnisse"]], ["probe", "fehler"])
        self.assertEqual(op.posts, [])

    def test_weiterleitung_auf_fremden_host_wird_abgelehnt(self):
        h = wb._NurGleicherHost(SERVER)
        req = urllib.request.Request(f"https://{SERVER}/WebUntis/")
        with self.assertRaises(wb.UntisFehler):
            h.redirect_request(req, None, 302, "Found", {}, "https://evil.example/x")

    def test_drossel(self):
        wb._zeiten.clear()
        erlaubt = [wb.drossel("1.2.3.4", 1000.0) for _ in range(wb.JE_MINUTE + 1)]
        self.assertTrue(all(erlaubt[:-1]) and not erlaubt[-1])
        self.assertTrue(wb.drossel("1.2.3.4", 1061.0))


class Server(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), wb.Handler)
        cls.url = f"http://127.0.0.1:{cls.httpd.server_address[1]}/"
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()

    def anfrage(self, methode, daten=None, herkunft=None):
        kopf = {"Content-Type": "application/json"}
        if herkunft:
            kopf["Origin"] = herkunft
        req = urllib.request.Request(self.url, data=None if daten is None else daten, method=methode, headers=kopf)
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                return r.status, dict(r.headers), r.read()
        except urllib.error.HTTPError as e:
            return e.code, dict(e.headers), e.read()

    def test_herkunft_und_cors(self):
        code, kopf, _ = self.anfrage("OPTIONS", herkunft=wb.HERKUNFT[0])
        self.assertEqual(code, 204)
        self.assertEqual(kopf["Access-Control-Allow-Origin"], wb.HERKUNFT[0])
        self.assertEqual(self.anfrage("POST", b"{}", herkunft="https://evil.example")[0], 403)
        self.assertEqual(self.anfrage("GET")[0], 405)

    def test_ungueltig_und_fehlende_felder(self):
        wb._zeiten.clear()
        self.assertEqual(self.anfrage("POST", b"kein json", herkunft=wb.HERKUNFT[0])[0], 400)
        code, _, roh = self.anfrage("POST", json.dumps({"aktion": "pruefen"}).encode(), herkunft=wb.HERKUNFT[0])
        self.assertEqual(code, 400)
        self.assertIn("fehlen", json.loads(roh)["fehler"])

    def test_protokolliert_nichts(self):
        self.assertIsNone(wb.Handler.log_message(None, "%s", "x"))


if __name__ == "__main__":
    unittest.main()
