# Feierabend-Notenbuch

> **Seit 2026-12-07:** Die Schulfassung (LFSM) lebt im Repo `unterricht-lfsm`, Ordner `lfsm-tools/`, und wird von dort
> auf `gh-pages` dieses Repos veröffentlicht. Dieses Repo ist nur noch die **Endlich-Feierabend-Fassung**.

Noten, SoMi, Klassenarbeiten und Aufgaben für Lehrkräfte, als Web-App (PWA). Daten bleiben auf dem Gerät,
Abgleich zwischen Geräten über das eigene OneDrive (Schulkonto), Kurse und Noten aus WebUntis.
Bis 2026-12-04 lag der Code im Website-Repo (`renebohm-endlichFeierabend.github.io`, Ordner `tool/`);
die Historie ist übernommen.

## Ein Code, zwei Marken

Die Marke wird **beim Bauen** gewählt (`marke.config.ts`):

| Aufruf | Fassung |
|---|---|
| `MARKE=lfsm npm run build` (Vorgabe) | Schulfassung LFS Mülhausen, Designsystem „LFSM-Tools“ (Fabian Derks) |
| `MARKE=ef npm run build` | Endlich-Feierabend-Fassung, Design „Dämmerung“ |
| `BASIS=/pfad/` | anderer Veröffentlichungspfad (Vorgabe `/tool/`) |

Farben behalten im Code die Tailwind-Namen (`stone`, `amber`, `emerald`, `red`, `blue`); welche Werte dahinter
stehen, legt die Marke fest. Neue Seiten also mit diesen Namen gestalten, nie mit festen Farbwerten.

## Veröffentlichung

`.github/workflows/deploy.yml` baut bei jedem Push auf `main` die **LFSM-Fassung** und veröffentlicht sie auf
GitHub Pages unter `https://renebohm-endlichfeierabend.github.io/tool/` (Projektseite dieses Repos).
Die Endlich-Feierabend-Fassung wird getrennt veröffentlicht (Hetzner/eigene Domain, noch offen).

## Zusammenarbeit

Gearbeitet wird in mehreren Klonen (Schulserver, Hetzner). Vor der Arbeit `git pull`, kleine Commits, danach `git push`.

## Weitere Teile

- `relay/webuntis.php` – WebUntis-Brücke auf dem Webspace der Schule (von Hand hochladen).
- `public/webuntis-bruecke.js` – Lesezeichen „Noten aus Lehrer-Tool“ für WebUntis.
