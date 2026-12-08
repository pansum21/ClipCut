#!/usr/bin/env bash
set -euo pipefail

# One-step ClipCut Studio Cloud Engine setup for Oracle Cloud Always Free VPS
# (Ubuntu 22.04 / 24.04, ARM Ampere A1 or x86).
#
# Runs FastAPI + FFmpeg + yt-dlp + Streamlink + 48h auto-cleanup in Docker on port 8770,
# then puts Caddy in front of it on 80/443 so the https:// Vercel frontend can call it
# without mixed-content blocking.
#
# HTTPS hostname: <public-ip-with-dashes>.nip.io  (no domain purchase needed)
# Override with:  DOMAIN=clip.example.com ./oracle-vps-setup-https.sh
#
# Usage on the VM:  bash oracle-vps-setup-https.sh

REPO_URL="${REPO_URL:-https://github.com/pansum21/ClipCut.git}"
APP_DIR="${APP_DIR:-/opt/ClipCut}"
ENGINE_PORT="${ENGINE_PORT:-8770}"
ENGINE_NAME="${ENGINE_NAME:-clipcut-engine}"

echo "==> Installing packages"
sudo apt-get update -y
sudo apt-get install -y git docker.io curl ufw

sudo systemctl enable --now docker
sudo usermod -aG docker "$USER" || true

echo "==> Firewall"
sudo ufw allow 22/tcp || true
sudo ufw allow 80/tcp || true
sudo ufw allow 443/tcp || true
sudo ufw allow "${ENGINE_PORT}"/tcp || true
sudo ufw --force enable || true

echo "==> Fetching source"
if [ ! -d "$APP_DIR/.git" ]; then
  sudo mkdir -p "$APP_DIR"
  sudo chown "$USER":"$USER" "$APP_DIR"
  git clone "$REPO_URL" "$APP_DIR"
else
  git -C "$APP_DIR" pull --ff-only origin main
fi
cd "$APP_DIR"

echo "==> Building engine image (first build takes a few minutes)"
sudo docker build -t clipcut-engine:latest .

echo "==> Starting engine"
sudo docker rm -f "$ENGINE_NAME" 2>/dev/null || true
sudo docker run -d \
  --name "$ENGINE_NAME" \
  --restart unless-stopped \
  -p "127.0.0.1:${ENGINE_PORT}:${ENGINE_PORT}" \
  -e CLIPCUT_CLOUD=1 \
  -e CLIPCUT_RETENTION_HOURS=48 \
  -e CLIPCUT_TEMP_HOURS=6 \
  -v clipcut_data:/app/data \
  clipcut-engine:latest

echo "==> Waiting for engine to answer"
for i in $(seq 1 60); do
  if curl -fsS "http://127.0.0.1:${ENGINE_PORT}/healthz" >/dev/null 2>&1; then
    echo "    engine is up"
    break
  fi
  sleep 3
done

PUBLIC_IP="${PUBLIC_IP:-$(curl -s -4 ifconfig.me || true)}"
if [ -z "${DOMAIN:-}" ]; then
  DOMAIN="$(echo "${PUBLIC_IP:-127.0.0.1}" | tr '.' '-').nip.io"
fi
echo "==> HTTPS hostname: ${DOMAIN}"

echo "==> Starting Caddy (Let's Encrypt certificate)"
sudo mkdir -p /opt/caddy
cat <<EOF | sudo tee /opt/caddy/Caddyfile >/dev/null
${DOMAIN} {
	encode zstd gzip
	reverse_proxy host.docker.internal:${ENGINE_PORT}
}
EOF

sudo docker rm -f clipcut-caddy 2>/dev/null || true
sudo docker run -d \
  --name clipcut-caddy \
  --restart unless-stopped \
  --add-host=host.docker.internal:host-gateway \
  -p 80:80 \
  -p 443:443 \
  -v /opt/caddy/Caddyfile:/etc/caddy/Caddyfile:ro \
  -v caddy_data:/data \
  -v caddy_config:/config \
  caddy:2

echo "==> Waiting for the certificate (can take ~30s)"
for i in $(seq 1 30); do
  if curl -fsS "https://${DOMAIN}/healthz" >/dev/null 2>&1; then
    echo "    https is live"
    break
  fi
  sleep 3
done

echo ""
echo "ClipCut Studio Cloud Engine is running."
echo "  Engine URL : https://${DOMAIN}"
echo "  Health     : https://${DOMAIN}/healthz"
echo "  Readiness  : https://${DOMAIN}/readiness"
echo ""
echo "Point the Vercel app at it once:"
echo "  https://clipcut-ochre.vercel.app/?api=https://${DOMAIN}"
echo ""
echo "Logs:        sudo docker logs -f ${ENGINE_NAME}"
echo "Restart:     sudo docker restart ${ENGINE_NAME}"
echo "Rebuild:     cd ${APP_DIR} && git pull && sudo docker build -t clipcut-engine:latest . && sudo docker restart ${ENGINE_NAME}"
