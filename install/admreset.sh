#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
if docker info >/dev/null 2>&1; then
  exec docker compose exec prompt-library node scripts/admin-reset.mjs
else
  exec sudo docker compose exec prompt-library node scripts/admin-reset.mjs
fi
