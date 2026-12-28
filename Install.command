#!/usr/bin/env bash
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
bash "$root/install/local.sh" "$@"
result=$?
if [[ -t 0 && $# -eq 0 ]]; then read -r -p 'Premi Invio per chiudere / Press Enter to close. ' _; fi
exit "$result"
