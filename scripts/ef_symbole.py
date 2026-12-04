"""App-Symbole der EF-Fassung erzeugen (einmalig, Ergebnis liegt in public-ef/): Bildmarke „Sonne am Horizont“ von
Endlich Feierabend (logo-mark.svg der Website) auf warmem Off-White. Braucht Python-Playwright mit Chromium.
Aufruf: python3 scripts/ef_symbole.py"""

from pathlib import Path

from playwright.sync_api import sync_playwright

ZIEL = Path(__file__).resolve().parent.parent / "public-ef"
MARKE = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 44" width="{w}" height="{h}">
<defs><clipPath id="h"><rect x="0" y="0" width="48" height="29"/></clipPath></defs>
<circle cx="24" cy="29" r="12.5" fill="#CE8A2C" clip-path="url(#h)"/>
<line x1="4" y1="29" x2="44" y2="29" stroke="#0B2240" stroke-width="3.2" stroke-linecap="round"/>
<line x1="13" y1="36" x2="35" y2="36" stroke="#0B2240" stroke-width="3.2" stroke-linecap="round" opacity="0.4"/></svg>"""
SEITE = """<!doctype html><html><head><style>html,body{{margin:0;background:transparent}}
.m{{width:{g}px;height:{g}px;display:grid;place-items:center;background:#FAF7F1;border-radius:{r}px}}</style></head>
<body><div class="m">{svg}</div></body></html>"""

# (Datei, Größe, Eckenradius, Anteil der Marke): maskable ohne Rundung, Marke in der sicheren Zone (ca. 60 %)
VARIANTEN = [("icon-192.png", 192, 40, .72), ("icon-512.png", 512, 104, .72), ("icon-maskable-512.png", 512, 0, .58),
             ("apple-touch-icon.png", 180, 0, .7), ("favicon-64.png", 64, 12, .86)]

ZIEL.mkdir(exist_ok=True)
with sync_playwright() as pw:
    b = pw.chromium.launch()
    for name, g, r, anteil in VARIANTEN:
        w = round(g * anteil)
        p = b.new_page(viewport={"width": g, "height": g})
        p.set_content(SEITE.format(g=g, r=r, svg=MARKE.format(w=w, h=round(w * 44 / 48))))
        p.locator(".m").screenshot(path=str(ZIEL / name), omit_background=True)
        p.close()
    b.close()
print("fertig:", ", ".join(v[0] for v in VARIANTEN))
