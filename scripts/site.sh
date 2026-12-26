#!/usr/bin/env bash
# Stellt die GitHub-Pages-Seite zusammen: bash scripts/site.sh [zielordner]   (Standard: build/site)
# Braucht einen fertigen Spiele-Build (./project tennis build). Die öffentlichen Adressen bleiben stabil,
# auch wenn Ordner im Repo umziehen: /tennis/static/, /tennis/static/ski/, /devices/motion-one/media/presentation/.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
OUT="${1:-build/site}"
[[ -f games/tennis/dist/index.html ]] || { echo "Spiele-Build fehlt: ./project tennis build" >&2; exit 1; }
rm -rf "$OUT"
mkdir -p "$OUT"/{tennis,devices/motion-one/media,docs,console,games}
cp console/index.html console/projekt.html "$OUT/"
cp console/seite.css "$OUT/console/"
mkdir -p "$OUT/docs/img"
cp docs/DATEI_AUDIT.html docs/sensoren.html "$OUT/docs/"
cp docs/img/dashboard.png "$OUT/docs/img/"
cp -r games/tennis/dist "$OUT/tennis/static"
# Dashboard mit simulierten Werten; auf einem frischen Checkout (CI) erst bauen
if [[ ! -f hardware/thingy-bridge/web/static/js/app.js || ! -d hardware/thingy-bridge/web/static/vendor/three ]]; then
  (cd hardware/thingy-bridge/web && npm ci --no-audit --no-fund && npm run build && node dev/vendor.js)
fi
node scripts/sensoren-seite.mjs "$OUT/sensoren"
cp -r hardware/motion-one/media/presentation "$OUT/devices/motion-one/media/presentation"
cp hardware/motion-one/electronics/exports/SCHALTPLAN_r4_EINE_SEITE.pdf "$OUT/devices/motion-one/media/presentation/schaltplan.pdf"
node scripts/kids-catalog.mjs
cp -r console/kinder "$OUT/console/kinder"
cp -r games/kids-* "$OUT/games/"
touch "$OUT/.nojekyll"

node scripts/check-links.mjs "$OUT"
node scripts/check-kopf.mjs "$OUT"
echo "Seite: $OUT ($(find "$OUT" -type f | wc -l) Dateien)"
