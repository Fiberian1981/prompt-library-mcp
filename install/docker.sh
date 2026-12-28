#!/usr/bin/env bash
# Called only after explicit --install-docker or an interactive affirmative answer.
set -euo pipefail
source /etc/os-release
case "$ID" in ubuntu|debian) ;; *) echo 'Automatic Docker installation supports Debian and Ubuntu. Install Docker Engine and Compose, then rerun.' >&2; exit 1 ;; esac
command -v docker >/dev/null && { echo 'Docker is already present; repair the existing installation manually.' >&2; exit 1; }
for package in docker.io docker-compose docker-compose-v2 podman-docker containerd runc; do
  if dpkg-query -W -f='${Status}' "$package" 2>/dev/null | grep -q 'install ok installed'; then
    echo "Existing package $package conflicts with Docker CE. Resolve it first; no packages were removed." >&2; exit 1
  fi
done
apt-get update
apt-get install -y ca-certificates curl
install -m 0755 -d /etc/apt/keyrings
curl -fsSL "https://download.docker.com/linux/$ID/gpg" -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
cat > /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/$ID
Suites: ${UBUNTU_CODENAME:-$VERSION_CODENAME}
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker
