#!/usr/bin/env bash
# Relay für «Handy als Controller» (input/relay/). Called via ./project relay <cmd>.
set -euo pipefail
ROOT="${ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
IMAGE="${IMAGE:-disroop-sensor-playground-dev}"
if ! declare -F indev >/dev/null; then
  indev() {
    docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$ROOT":/workspace -v disroop-sensor-playground-cache:/opt/cache \
      -w /workspace "$IMAGE" bash -c "$*"
  }
fi
GOENV='export GOMODCACHE=/opt/cache/gomod GOFLAGS=-buildvcs=false; cd input/relay'
UNIT="$GOENV; set -e
  unformatted=\$(gofmt -l .); if [ -n \"\$unformatted\" ]; then echo \"gofmt needed: \$unformatted\"; exit 1; fi
  go vet ./... && staticcheck ./...
  if command -v gcc >/dev/null; then CGO_ENABLED=1 go test -race -count=1 ./...; else go test -count=1 ./...; fi"
BUILD="$GOENV; mkdir -p ../../build && CGO_ENABLED=0 go build -trimpath -o ../../build/relay-linux ."
SMOKE='bash scripts/site.sh && node games/tennis/dev/pad-smoke.js'

usage() {
  cat <<U
Usage: ./project relay <command>

  unit    gofmt, go vet, staticcheck, go test -race
  build   build/relay-linux
  smoke   simulated phone steers the ski game through the relay (needs ./project tennis build)
  test    unit + games build + relay build + smoke
  image   Docker image disroop-relay
  serve   build everything and serve games + relay on http://localhost:8070/
U
}

cmd="${1:-help}"; shift || true
case "$cmd" in
  unit)  indev "$UNIT" ;;
  build) indev "$BUILD" ;;
  smoke) indev "($BUILD) && $SMOKE" ;;
  test)  indev "$UNIT"; "$ROOT/scripts/tennis.sh" build; indev "($BUILD) && $SMOKE" ;;
  image) docker build -t disroop-relay "$ROOT/input/relay" ;;
  serve)
    "$ROOT/scripts/tennis.sh" build
    indev "($BUILD) && bash scripts/site.sh"
    exec docker run --rm -u "$(id -u):$(id -g)" -p 127.0.0.1:8070:8070 -v "$ROOT":/workspace:ro -w /workspace "$IMAGE" build/relay-linux --static build/site ;;
  help|-h|--help) usage ;;
  *) usage; exit 1 ;;
esac
