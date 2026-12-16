# Deploy MealScout on Oracle Cloud Always Free (Option A)

This guide puts MealScout on one free cloud VM. You then open it on your phone over HTTPS and install it as an app, and the laptop can stay off. The whole stack (website, API, AI service with OCR, MongoDB) runs in Docker on the VM. Only ports 80/443 are open to the internet.

**Status:** prepared, not deployed. These files have not yet been run on a real VM: Docker is not installed on the development laptop. The first build on the VM is the first test.

**You do the account steps yourself.** Never paste passwords, keys or the contents of `.env` into a chat.

Files in this folder:

| File | Purpose |
|---|---|
| `docker-compose.yml` | Production stack: Caddy (HTTPS) + website + API (`NODE_ENV=production`) + AI service + MongoDB |
| `Caddyfile` | Automatic Let's Encrypt certificate; `/api/*` goes to the API, everything else to the website |
| `setup-server.sh` | One-time VM setup: Docker, VM firewall, `.env` with fresh random secrets |
| `env.production.example` | Template for `.env` (no secrets) |
| `backup.sh` | Daily database backup on the VM, keeps the last 14 |
| `healthcheck.sh`, `install-cron.sh` | 5-minute health check with automatic restart; installs both cron jobs |

---

## Step 1: Free web address (DuckDNS), about 5 minutes

1. Go to https://www.duckdns.org and sign in (GitHub or Google).
2. Add a subdomain, for example `mealscout-yourname`. Your address becomes `mealscout-yourname.duckdns.org`.
3. Leave the IP for now. You fill it in at step 3.

## Step 2: Oracle Cloud account, about 15 minutes

1. Sign up at https://www.oracle.com/cloud/free/. Choose a **home region** close to you, for example India South (Hyderabad) or India West (Mumbai). It cannot be changed later.
2. A card is asked for **identity verification only**. Stay on the **Free Tier**: do **not** click "Upgrade to Pay As You Go".
3. Optional, recommended: Billing → **Budgets**: create a budget of ₹1 with an email alert, so any charge is visible at once.

## Step 3: Create the VM, about 10 minutes

1. Console → **Compute → Instances → Create instance**.
2. **Image:** Canonical Ubuntu 24.04. **Shape:** Ampere → `VM.Standard.A1.Flex`, **2 OCPU, 12 GB** (marked "Always Free-eligible").
   - If it says **"Out of capacity"**, try another availability domain, or try again later. This is common with free Arm VMs.
3. **SSH keys:** "Generate a key pair for me" → **download the private key** (keep it safe, for example `C:\Users\<you>\.ssh\mealscout-oracle.key`).
4. Boot volume: 50 GB is enough (up to 200 GB total is free).
5. Create, then copy the instance's **Public IP address**.
6. Open the ports. Instance → Subnet → **Security List** → *Add Ingress Rules*:
   - Source `0.0.0.0/0`, TCP, destination port `80`
   - Source `0.0.0.0/0`, TCP, destination port `443`
7. In DuckDNS, set your subdomain's **current ip** to the VM's public IP and click *update ip*.

## Step 4: Connect from the laptop and set up the server

In PowerShell on the laptop:

```powershell
icacls "$env:USERPROFILE\.ssh\mealscout-oracle.key" /inheritance:r /grant:r "$($env:USERNAME):R"
ssh -i "$env:USERPROFILE\.ssh\mealscout-oracle.key" ubuntu@<VM-PUBLIC-IP>
```

Now you are on the VM:

```bash
sudo apt-get update && sudo apt-get -y upgrade
git clone -b feat/final-functionality https://github.com/ashwinsg20-eng/Mealscout.git mealscout
cd mealscout
bash deploy/oracle/setup-server.sh mealscout-yourname.duckdns.org
exit        # log out once so Docker works without sudo, then ssh in again
```

- **If the repository is private**, `git clone` needs read access. On the VM:
  1. Run `ssh-keygen -t ed25519 -f ~/.ssh/github -N ""`, then `cat ~/.ssh/github.pub`.
  2. Add that public key on GitHub: repository → Settings → **Deploy keys** (read-only).
  3. Clone with `GIT_SSH_COMMAND="ssh -i ~/.ssh/github" git clone -b feat/final-functionality git@github.com:ashwinsg20-eng/Mealscout.git mealscout`.
- **After `main` is merged**, use `-b main` instead.

## Step 5: Copy your data to the VM

Do this **before** the first full start. The restore only fills empty collections.

On the **laptop** (PowerShell, services running):

```powershell
cd C:\dev\mealscout
node scripts/dataset/backup_db.mjs                       # prints: Backup written to backups\<timestamp>
tar -czf "$env:TEMP\mealscout-data.tgz" -C backups <timestamp>
scp -i "$env:USERPROFILE\.ssh\mealscout-oracle.key" "$env:TEMP\mealscout-data.tgz" ubuntu@<VM-PUBLIC-IP>:~/
Remove-Item "$env:TEMP\mealscout-data.tgz"               # the copy in backups\ stays (git-ignored)
```

On the **VM**:

```bash
cd ~/mealscout/deploy/oracle
mkdir -p ~/restore && tar -xzf ~/mealscout-data.tgz -C ~/restore --strip-components=1 && chmod -R a+rX ~/restore
docker compose up -d mongo
docker compose run --rm --no-deps -v ~/restore:/restore:ro backend node ../scripts/dataset/backup_db.mjs --restore /restore
rm -rf ~/restore ~/mealscout-data.tgz       # the data is now in MongoDB
```

The full backup contains the local user accounts (with hashed passwords) and their history. **Default: copy only the food dataset.** Copy only the catalogue `.jsonl` files and a trimmed `manifest.json` (14 collections, about 292k documents, 10 MB compressed). User collections (`users`, `sessions`, `auditlogs`, `groupsessions`, …) are copied only with the owner's approval.

## Step 6: Start MealScout

```bash
cd ~/mealscout/deploy/oracle
docker compose up -d --build        # first build on Arm takes about 10–20 minutes
docker compose ps                   # all services "running"; mongo "healthy"
curl -s https://mealscout-yourname.duckdns.org/api/ready
```

`/api/ready` should report `"database":"up","aiService":"up"`. On the first start the API builds the database indexes, which can take a minute.

## Step 7: Admin account (password never typed into a terminal)

1. On the website, **sign up normally** with the email you want as admin.
2. On the VM: `docker compose exec backend npm run create-admin -- --email you@example.com`. This promotes that account to admin.
3. Sign in → Profile → Security → **turn on 2FA**. In production, admin pages require 2FA.

## Step 8: Install on your Android phone

1. Open `https://mealscout-yourname.duckdns.org` in **Chrome** on the phone.
2. Menu ⋮ → **Install app** (or *Add to Home screen*).
3. MealScout now opens like an app, with the laptop switched off.

## Step 9: Daily backups and health monitor

```bash
bash ~/mealscout/deploy/oracle/install-cron.sh   # daily backup at 02:30 + health check every 5 minutes
bash ~/mealscout/deploy/oracle/backup.sh         # run once now to test
```

- **Health check** (`healthcheck.sh`): calls the public `/api/ready`. If it fails twice in a row, it starts any stopped container, then restarts the API and AI service if needed. Everything goes to `~/mealscout-health.log`.
- **Restarts:** containers restart automatically (`restart: unless-stopped`), and Docker starts at boot, so the app comes back after a server reboot.
- **Copy a backup to the laptop** now and then: `scp -i ... ubuntu@<IP>:~/mealscout-backups/<file> .`

## Updating later

```bash
cd ~/mealscout && git pull && cd deploy/oracle && docker compose up -d --build
```

## Known limits on the server

- **Email:** set `SMTP_*` and `EMAIL_FROM` in `.env` before letting real people register (a Gmail app password is free; steps in `backend/.env.example`). Without it, email addresses are not verified and forgotten passwords cannot be reset.
- **One API instance:** rate limits and caches live in memory (see DEPLOYMENT.md §4).
- **Idle reclaim:** Oracle may reclaim Always Free VMs that stay idle for a long time. Normal use and the daily backup job help; keep backups on the laptop as well.
- **Prices and limits are simulated demo data,** labelled as such in the app, as locally.
- **AI assistant on Google's free tier:** put `GEMINI_API_KEY` in `deploy/oracle/.env` on the VM (`nano .env`, then `docker compose up -d backend`). It runs on the server and at Google, so your own PC can be off. Never link billing to the key's Google project: without billing, requests stop when the daily free quota is used up (it resets at midnight Pacific time) and nothing is charged. Google does not allow the free tier for apps offered to users in the EEA, Switzerland or the UK, or to people under 18.
