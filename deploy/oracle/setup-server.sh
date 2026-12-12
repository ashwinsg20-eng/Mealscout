#!/usr/bin/env bash
# One-time setup on a fresh Ubuntu 22.04/24.04 VM (Oracle Cloud Always Free, Arm or x86).
# Run from the repository:  bash deploy/oracle/setup-server.sh yourname.duckdns.org
# Installs Docker, opens ports 80/443 in the VM's own firewall, and writes deploy/oracle/.env
# with fresh random secrets (the secrets are never printed).
set -euo pipefail
DOMAIN="${1:-}"
if [[ -z "$DOMAIN" ]]; then echo "Usage: bash deploy/oracle/setup-server.sh <your-domain>"; exit 1; fi
HERE="$(cd "$(dirname "$0")" && pwd)"

echo "== 1/3 Docker"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
  echo "   Docker installed. Log out and back in once so 'docker' works without sudo."
else
  echo "   already installed: $(docker --version)"
fi

echo "== 2/3 Firewall (Oracle Ubuntu images block everything except SSH by default)"
for p in 80 443; do
  if ! sudo iptables -C INPUT -p tcp --dport "$p" -m state --state NEW -j ACCEPT 2>/dev/null; then
    sudo iptables -I INPUT 6 -p tcp --dport "$p" -m state --state NEW -j ACCEPT
  fi
done
sudo apt-get install -y -qq iptables-persistent >/dev/null 2>&1 || true
sudo netfilter-persistent save >/dev/null 2>&1 || true
echo "   ports 80 and 443 open on the VM (also add them to the VCN security list in the Oracle console)"

echo "== 3/3 Secrets file deploy/oracle/.env"
if [[ -f "$HERE/.env" ]]; then
  echo "   exists, left unchanged"
else
  umask 077
  sed -e "s|^DOMAIN=.*|DOMAIN=$DOMAIN|" \
      -e "s|^JWT_ACCESS_SECRET=.*|JWT_ACCESS_SECRET=$(openssl rand -hex 48)|" \
      -e "s|^DATA_ENCRYPTION_KEY=.*|DATA_ENCRYPTION_KEY=$(openssl rand -hex 48)|" \
      -e "s|^EMAIL_FROM=.*|EMAIL_FROM=\"MealScout <no-reply@$DOMAIN>\"|" \
      "$HERE/env.production.example" > "$HERE/.env"
  echo "   written with new random secrets (readable only by you)"
fi
echo
echo "Next: cd deploy/oracle && docker compose up -d --build   (see deploy/oracle/README.md)"
