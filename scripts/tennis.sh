#!/usr/bin/env bash
# Tennis (games/tennis/). Called via ./project tennis <cmd>. Everything runs inside the devcontainer image.
set -euo pipefail
ROOT="${ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
IMAGE="${IMAGE:-disroop-sensor-playground-dev}"
if ! declare -F indev >/dev/null; then
  indev() {
    docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$ROOT":/workspace -v disroop-sensor-playground-cache:/opt/cache \
      -w /workspace "$IMAGE" bash -c "$*"
  }
fi
EMBED=hardware/thingy-bridge/internal/tennisapp/dist

# tsc (src -> dist/js) + static + vendored three.js -> games/tennis/dist, then copied into the Go embed folder.
BUILD="cd games/tennis && export npm_config_cache=/opt/cache/npm npm_config_update_notifier=false npm_config_fund=false npm_config_audit=false \
  && { [ node_modules/.package-lock.json -nt package-lock.json ] || npm ci --no-progress; } \
  && node dev/build.js && cd /workspace \
  && find $EMBED -mindepth 1 ! -name .keep -exec rm -rf {} + && cp -r games/tennis/dist/. $EMBED/"
TYPECHECK="cd games/tennis && npx --no-install tsc -p tsconfig.test.json && cd /workspace"
UNIT="node --test input/test/*.test.ts games/ski/test/*.test.ts games/skicross/test/*.test.ts games/fussball/test/*.test.ts games/tennis/test/*.test.ts"
SMOKE="node games/tennis/dev/smoke.js && node games/tennis/dev/ski-smoke.js && node games/tennis/dev/fussball-smoke.js && bash scripts/site.sh && node games/tennis/dev/phone-check.js"

usage() {
  cat <<U
Usage: ./project tennis <command>

  build        games/tennis/dist (tsc + static + vendored three.js), copied to $EMBED for the bridge
  typecheck    tsc --noEmit (strict) over src, tests, dev
  unit         node --test unit tests of the game core (.ts via type stripping)
  smoke        build + headless Chromium (software WebGL): scene renders, demo rally runs, no JS errors; Pages site in phone sizes: nothing overlaps, no dead menu links
  test         build + typecheck + unit + smoke
  screenshot   docs/img/tennis.png and docs/img/ski-*.png (1280×720)
U
}

cmd="${1:-help}"; shift || true
case "$cmd" in
  build)      indev "$BUILD" ;;
  typecheck)  indev "$BUILD && $TYPECHECK" ;;
  unit)       indev "$UNIT" ;;
  smoke)      indev "$BUILD && $SMOKE" ;;
  test)       indev "$BUILD && $TYPECHECK && $UNIT && $SMOKE" ;;
  screenshot) indev "$BUILD && node games/tennis/dev/smoke.js --screenshot docs/img/tennis.png && node games/tennis/dev/ski-smoke.js --shots docs/img && node games/tennis/dev/fussball-smoke.js --shots docs/img" ;;
  help|-h|--help) usage ;;
  *) usage; exit 1 ;;
esac
