#!/usr/bin/env bash
# Prüfungen, die zu keinem einzelnen Programm gehören. Called via ./project repo test.
set -euo pipefail
ROOT="${ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
IMAGE="${IMAGE:-disroop-sensor-playground-dev}"
if ! declare -F indev >/dev/null; then
  indev() {
    docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$ROOT":/workspace -w /workspace "$IMAGE" bash -c "$*"
  }
fi
case "${1:-help}" in
  test)
    indev 'set -e
      for f in project t scripts/*.sh; do bash -n "$f"; done
      node scripts/check-links.mjs
      node --test tests/*.test.mjs
      PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tasks/tests -t .
      python3 hardware/motion-one/regulatory/build_site.py --check
      make -B -C hardware/motion-one/firmware test' ;;
  *) echo "Usage: ./project repo test   (links, shell syntax, family games, ./t, Motion One docs and firmware host tests)" ;;
esac
