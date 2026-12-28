#!/usr/bin/env bash
set -euo pipefail
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
case "$(uname -s)" in
  Darwin) platform=darwin; runtime_default="$HOME/Library/Application Support/Prompt Library/runtime" ;;
  Linux) platform=linux; runtime_default="${XDG_DATA_HOME:-$HOME/.local/share}/prompt-library/runtime" ;;
  *) echo 'Use Install.cmd on Windows.' >&2; exit 1 ;;
esac
case "$(uname -m)" in
  x86_64|amd64) arch=x64 ;;
  aarch64|arm64) arch=arm64 ;;
  *) echo 'Supported architectures: x64 and arm64.' >&2; exit 1 ;;
esac
runtime="${PROMPT_LIBRARY_RUNTIME_DIR:-$runtime_default}"
node="$runtime/bin/node"
if [[ ! -x "$node" ]] || [[ "$("$node" -p 'process.versions.node.split(".")[0]')" != 22 ]]; then
  command -v curl >/dev/null || { echo 'Install curl and run this installer again.' >&2; exit 1; }
  command -v tar >/dev/null || { echo 'Install tar and run this installer again.' >&2; exit 1; }
  temporary=$(mktemp -d)
  trap 'rm -rf -- "$temporary"' EXIT
  base=https://nodejs.org/dist/latest-v22.x
  curl --fail --location --retry 3 "$base/SHASUMS256.txt" -o "$temporary/SHASUMS256.txt"
  line=$(awk -v suffix="-$platform-$arch.tar.gz" '$2 ~ /^node-v22\./ && substr($2,length($2)-length(suffix)+1)==suffix {print; exit}' "$temporary/SHASUMS256.txt")
  [[ -n "$line" ]] || { echo 'No compatible Node.js download found.' >&2; exit 1; }
  checksum=${line%% *}; archive=${line##* }
  [[ "$checksum" =~ ^[a-f0-9]{64}$ && "$archive" =~ ^node-v22\.[0-9]+\.[0-9]+-(darwin|linux)-(x64|arm64)\.tar\.gz$ ]] || exit 1
  curl --fail --location --retry 3 "$base/$archive" -o "$temporary/$archive"
  if command -v sha256sum >/dev/null; then actual=$(sha256sum "$temporary/$archive"); else actual=$(shasum -a 256 "$temporary/$archive"); fi
  [[ "${actual%% *}" == "$checksum" ]] || { echo 'Node.js checksum mismatch.' >&2; exit 1; }
  tar -xzf "$temporary/$archive" -C "$temporary"
  mkdir -p -- "$(dirname -- "$runtime")"
  # A runtime belongs exclusively to this installer; the system Node installation is untouched.
  staging="$runtime.new.$$"
  mv -- "$temporary/${archive%.tar.gz}" "$staging"
  if [[ -e "$runtime" ]]; then mv -- "$runtime" "$runtime.previous.$$"; fi
  mv -- "$staging" "$runtime"
fi
"$node" "$root/install/local.mjs" "$@" --node "$node"
