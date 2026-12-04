#!/usr/bin/env bash
# Baut die EF-Fassung und legt sie nach /srv/notenbuch-ef; legt die Brücke nach /opt/notenbuch-bruecke.
# Aufruf als root im Repo-Verzeichnis (Stand von main):  relay/deploy/bauen.sh
# Danach: systemctl restart notenbuch-bruecke  (nur wenn sich die Brücke geändert hat)
set -euo pipefail
cd "$(dirname "$0")/../.."
ZIEL=${ZIEL:-/srv/notenbuch-ef}
BRUECKE=${BRUECKE:-/opt/notenbuch-bruecke}

git pull --ff-only
npm ci --no-audit --no-fund
rm -rf dist-ef
MARKE=ef BASIS=/ npx vite build --outDir dist-ef --emptyOutDir
npx tsc --noEmit   # Typprüfung wie „npm run build“
python3 -I -m unittest discover -s relay -p 'test_webuntis_bruecke.py'  # -I nimmt das aktuelle Verzeichnis aus dem Suchpfad; discover -s relay findet die Brücke

mkdir -p "$ZIEL" "$BRUECKE"
rsync -a --delete dist-ef/ "$ZIEL/"
install -m 0644 relay/webuntis_bruecke.py "$BRUECKE/webuntis_bruecke.py"
echo "Fertig: App in $ZIEL, Brücke in $BRUECKE (Dienst ggf. neu starten)."
