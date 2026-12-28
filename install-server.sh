#!/usr/bin/env bash
set -euo pipefail
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
[[ "$(uname -s)" == Linux ]] || { echo 'Run this installer on your Linux server.' >&2; exit 1; }
if ! command -v python3 >/dev/null; then
  for argument in "$@"; do
    if [[ "$argument" == --prepare-only ]]; then
      echo 'Python 3 is required for --prepare-only; no packages were installed.' >&2; exit 1
    fi
  done
  command -v apt-get >/dev/null || { echo 'Install Python 3 and run this installer again.' >&2; exit 1; }
  privilege=()
  if [[ $EUID -ne 0 ]]; then
    command -v sudo >/dev/null || { echo 'Install Python 3 as administrator and rerun.' >&2; exit 1; }
    privilege=(sudo)
  fi
  echo 'Installing Python 3 for the setup wizard / Installazione Python 3 per la procedura guidata.'
  "${privilege[@]}" apt-get update
  "${privilege[@]}" apt-get install -y python3
fi
exec python3 "$root/install/server.py" "$@"
