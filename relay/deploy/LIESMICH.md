# Feierabend-Notenbuch, EF-Fassung auf Hetzner

Stand 04.12.2026 · Entscheidung bohm „Ohne Sync + WebUntis“, Subdomain, Schule wählbar.

- **App:** statisch, gebaut mit `MARKE=ef BASIS=/`, ausgeliefert von Caddy aus `/srv/notenbuch-ef`. Kein Abgleich über
  Geräte, keine Noten auf dem Server; Sicherung als Datei in der App.
- **Brücke:** `relay/webuntis_bruecke.py` (nur Python-Standardbibliothek) als systemd-Dienst auf `127.0.0.1:8095`, von
  Caddy unter `/webuntis` erreichbar. Zustandslos: speichert und protokolliert nichts, leitet nur an `*.webuntis.com`
  weiter, CORS nur für `https://notenbuch.endlich-feierabend-ki.de`, Drossel 40 Anfragen je Minute und IP.

## Einrichten (root, einmalig)

1. DNS `notenbuch.endlich-feierabend-ki.de` (bohm, Strato) wie die Website.
2. Repo auf Hetzner klonen (z. B. `/opt/notenbuch-repo`), dann `relay/deploy/bauen.sh` (braucht Node 20+, npm, rsync).
3. `cp relay/deploy/notenbuch-bruecke.service /etc/systemd/system/ && systemctl daemon-reload &&
   systemctl enable --now notenbuch-bruecke`
4. `relay/deploy/Caddyfile.notenbuch` in die Caddyfile übernehmen, `systemctl reload caddy`.
5. Prüfen: `curl -s -X POST -H 'Origin: https://notenbuch.endlich-feierabend-ki.de' -d '{}' https://notenbuch.endlich-feierabend-ki.de/webuntis`
   → `{"fehler": "WebUntis-Benutzername und Passwort fehlen."}`; andere Herkunft → 403.

## Aktualisieren

`relay/deploy/bauen.sh`, bei Änderungen an der Brücke danach `systemctl restart notenbuch-bruecke`.
Die LFSM-Fassung (GitHub Pages, `.github/workflows/deploy.yml`) ist davon unberührt.

## Grenzen [U]

- Die WebUntis-Aufrufe sind keine offizielle Schnittstelle (wie in der Schulfassung); ändert WebUntis die Oberfläche,
  brechen Kurse/Matrix. Mit echten WebUntis-Konten anderer Schulen nicht getestet.
- Der Lesezeichen-Knopf („Übertragungscode“) lädt `webuntis-bruecke.js` weiter von GitHub Pages (Schulfassung).
