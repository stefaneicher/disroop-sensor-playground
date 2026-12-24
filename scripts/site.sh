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
cp console/index.html "$OUT/"
cp docs/DATEI_AUDIT.html "$OUT/docs/"
cp -r games/tennis/dist "$OUT/tennis/static"
cp -r hardware/motion-one/media/presentation "$OUT/devices/motion-one/media/presentation"
node scripts/kids-catalog.mjs
cp -r console/kinder "$OUT/console/kinder"
cp -r games/kids-* "$OUT/games/"
touch "$OUT/.nojekyll"

# Jeder lokale Link der Startseite muss in der fertigen Seite existieren.
missing=0
while read -r ref; do
  [[ -e "$OUT/$ref" && ( "$ref" != */ || -f "$OUT/${ref}index.html" ) ]] || { echo "Link der Startseite fehlt: $ref" >&2; missing=1; }
done < <(grep -oE "(href|src|url)(=|: )[\"'][^\"'#\$?]+" "$OUT/index.html" | sed -E "s/^[a-z]+(=|: )[\"']//" | grep -vE '^(https?:|data:|mailto:)' | sort -u)
[[ $missing == 0 ]] || exit 1
echo "Seite: $OUT ($(find "$OUT" -type f | wc -l) Dateien)"
