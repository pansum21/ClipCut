# ClipCut Studio engine on Oracle Cloud Always Free (life-time free, always on)

Always Free gives 4 ARM OCPU / 24 GB RAM / 200 GB block storage for as long as the
account exists. No hourly cost, no sleep. Card is used for identity verification only.

## 1. Create the instance (Oracle console)

- `https://cloud.oracle.com` → sign up (email verify + card verification).
- **Create Instance**
  - Image: **Ubuntu 24.04** (aarch64)
  - Shape: **VM.Standard.A1.Flex** — 4 OCPU, 24 GB (Always Free pool)
  - Boot volume: **100 GB** (stay under the 200 GB total)
  - Networking: keep **Assign a public IPv4 address**
  - SSH keys: **Generate a key pair** → download the private key and keep it outside the
    project folder, e.g. `C:\Users\supri\Documents\oracle\ssh-key-2026-12-08.key`
- Note the instance **Public IP** when it finishes provisioning.

If A1 capacity is unavailable in the home region, retry later or pick another
Availability Domain; the x86 `VM.Standard.E2.1.Micro` (1 GB) also fits Always Free but is
too small for transcription.

## 2. Allow the ports (one-time, in the console)

Instance → **Primary VNIC** → Subnet → **Security List** → add ingress rules:
TCP 80, 443, 8770 from `0.0.0.0/0`.
(The script also enables `ufw` on the host, but Oracle's cloud firewall is separate.)

## 3. Run the setup over SSH (from Git Bash on this laptop)

```bash
chmod 600 "/c/Users/supri/Documents/oracle/ssh-key-2026-12-08.key"
ssh -i "/c/Users/supri/Documents/oracle/ssh-key-2026-12-08.key" ubuntu@<PUBLIC_IP>
```

Then on the VM:

```bash
curl -fsSL https://raw.githubusercontent.com/pansum21/ClipCut/main/deploy/oracle-vps-setup-https.sh -o setup.sh
bash setup.sh
```

That URL only works after this new script is committed and pushed to `main`. Until then,
copy it straight from the laptop (run these on the laptop, in the repo folder):

```bash
scp -i "/c/Users/supri/Documents/oracle/ssh-key-2026-12-08.key" \
    deploy/oracle-vps-setup-https.sh ubuntu@<PUBLIC_IP>:~
ssh -i "/c/Users/supri/Documents/oracle/ssh-key-2026-12-08.key" ubuntu@<PUBLIC_IP> "bash setup.sh"
```

`setup.sh` installs Docker, clones the repo to `/opt/ClipCut`, builds the engine image,
runs it with `--restart unless-stopped` (survives reboots), and puts Caddy in front of it
on 443 with a free `*.nip.io` certificate — HTTPS is required because the Vercel frontend
is served over https and browsers block plain-http calls from it.

It prints the engine URL at the end, e.g. `https://152-67-1-9.nip.io`.

## 4. Verify

```bash
curl https://<domain>/healthz      # {"ok":true,"engine":"standalone","ffmpeg":true}
curl https://<domain>/readiness    # ffmpeg/encoder/youtube/disk all ok (ai optional)
curl https://<domain>/cloud/status # retention_hours 48, disk_free_gb ~
```

## 5. Point the Vercel app at the new engine

- Quick, per-browser: open `https://clipcut-ochre.vercel.app/?api=https://<domain>` once
  (the app stores it in `localStorage.clipcut_api_base`).
- Permanent, for everyone: in `app.js` change the `DEFAULT_CLOUD_API` fallback from
  `https://clipcut-engine.onrender.com` to `https://<domain>` and redeploy the static
  site to Vercel (`vercel --prod` from the repo root).

## Useful commands on the VM

| Task | Command |
| --- | --- |
| Live logs | `sudo docker logs -f clipcut-engine` |
| Restart | `sudo docker restart clipcut-engine` |
| Update + rebuild | `cd /opt/ClipCut && git pull && sudo docker build -t clipcut-engine:latest . && sudo docker restart clipcut-engine` |
| Disk use | `sudo docker system df && df -h /` |
| Caddy logs | `sudo docker logs -f clipcut-caddy` |

The container keeps generated clips in the `clipcut_data` volume and deletes them after
48 h (`CLIPCUT_RETENTION_HOURS`).
