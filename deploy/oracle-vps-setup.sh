#!/usr/bin/env bash
set -euo pipefail

# One-step ClipCut Studio Cloud Engine setup for Ubuntu 22.04 / 24.04 (Oracle Cloud Always Free ARM / x86 VPS)
# Runs FastAPI + FFmpeg + yt-dlp + Streamlink + 48-hour auto-cleanup inside Docker on port 8770

sudo apt-get update -y
sudo apt-get install -y git docker.io curl ufw

sudo systemctl enable --now docker
sudo usermod -aG docker "$USER" || true

# Open HTTP/HTTPS/8770 firewall rules on Ubuntu
sudo ufw allow 22/tcp || true
sudo ufw allow 80/tcp || true
sudo ufw allow 443/tcp || true
sudo ufw allow 8770/tcp || true
sudo ufw --force enable || true

if [ ! -d "$HOME/ClipCut" ]; then
  git clone https://github.com/pansum21/ClipCut.git "$HOME/ClipCut"
else
  git -C "$HOME/ClipCut" pull origin main
fi

cd "$HOME/ClipCut"
sudo docker build -t clipcut-engine:latest .

sudo docker rm -f clipcut-engine 2>/dev/null || true
sudo docker run -d \
  --name clipcut-engine \
  --restart unless-stopped \
  -p 8770:8770 \
  -e CLIPCUT_RETENTION_HOURS=48 \
  -e CLIPCUT_TEMP_HOURS=6 \
  -v clipcut_data:/app/data \
  clipcut-engine:latest

echo ""
echo "ClipCut Studio Cloud Engine is running!"
PUBLIC_IP=$(curl -s ifconfig.me || echo "YOUR_VM_IP")
echo "Health check: http://$PUBLIC_IP:8770/cloud/status"
