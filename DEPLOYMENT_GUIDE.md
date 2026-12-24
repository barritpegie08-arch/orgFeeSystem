# Beginner's Guide: Dockerize, Push to GitHub, and Deploy on Ubuntu Server (VMware)

This guide takes your **OrgFeeSystem Web** project from your Windows PC to a
running website served from an **Ubuntu Server virtual machine (VMware)**,
using **Docker** and **GitHub**. No prior Docker/Linux experience assumed —
copy the commands exactly as shown.

Big picture:

```
Windows PC ──push──> GitHub ──clone──> Ubuntu Server VM (VMware) ──docker compose──> Website
```

You will do four things:

1. **Part 1** — Test the whole app with Docker on your Windows PC.
2. **Part 2** — Push the project to GitHub from Windows.
3. **Part 3** — Create the Ubuntu Server VM in VMware.
4. **Part 4** — Pull the repo on Ubuntu and run it with Docker.

---

## Part 1 — Run everything with Docker (on Windows first)

> Do this once at home so you know it works before deploying. You need
> [Docker Desktop](https://www.docker.com/products/docker-desktop/) installed
> and running (whale icon in the system tray).

Open **PowerShell** in the project folder (`OrgFeeSystem-Web`) and run:

```powershell
copy .env.example .env     # then open .env and change JWT_SECRET to any long random text
docker compose up -d --build
```

What happens: Docker builds two images (API + web), starts a MariaDB
container, and **imports `database/schema_3nf.sql` automatically on first
run**. Wait ~1 minute on the first run.

Check that all three containers are up:

```powershell
docker compose ps
```

Then open:

- **http://localhost:8080** — the web app (login: `soce-admin` / `admin123`
  or student `2026200301` / `password`)
- **http://localhost:4000/api/health** — should show `{"ok":true,"db":"up"}`

Useful commands:

```powershell
docker compose logs -f server   # watch the API logs (Ctrl+C to stop watching)
docker compose down             # stop everything (data stays in the volume)
docker compose down -v          # stop AND wipe the database (fresh start)
```

> **Note:** the first-time database import only happens when the `db_data`
> volume is empty. If you change `schema_3nf.sql` later, run
> `docker compose down -v` then `docker compose up -d` to re-import.

---

## Part 2 — Push the project to GitHub

### 2.1 Install Git on Windows

Download from <https://git-scm.com/download/win> and install with the default
options ("Next" all the way). Restart PowerShell afterwards.

### 2.2 Create the empty repository on GitHub

1. Go to <https://github.com/new> (sign in / create a free account).
2. Repository name: `OrgFeeSystem-Web`.
3. Choose **Private** (recommended — it has your seed data) or Public.
4. **Do not** tick "Add a README" — we already have one. Click **Create repository**.
5. GitHub shows your repo URL, like `https://github.com/<your-username>/OrgFeeSystem-Web.git`.

### 2.3 Commit and push from PowerShell

Still inside `OrgFeeSystem-Web`:

```powershell
git init
git add .
git commit -m "OrgFeeSystem Web: React + Express + MySQL 3NF + Docker"
git branch -M main
git remote add origin https://github.com/<your-username>/OrgFeeSystem-Web.git
git push -u origin main
```

A browser window opens asking you to sign in to GitHub — authorize it.

> **Safety check:** the `.gitignore` in this project already excludes
> `node_modules`, `client/dist`, and every `.env` file, so your secrets and
> the heavy folders are NOT uploaded. The super-admin fallback password is
> configurable on the server via environment variables (see Part 4.3).

To upload future changes, the routine is just:

```powershell
git add .
git commit -m "describe your change"
git push
```

---

## Part 3 — Create the Ubuntu Server VM in VMware

### 3.1 Download the two things you need

- **VMware Workstation Pro** — now free for personal use:
  <https://www.vmware.com/products/desktop-hypervisor/workstation-and-fusion>
  (install it with default options).
- **Ubuntu Server 24.04 LTS ISO** (~2.6 GB):
  <https://ubuntu.com/download/server> — click *Download Ubuntu Server 24.04 LTS*.

### 3.2 Create the VM

1. Open VMware → **Create a New Virtual Machine** → *Installer disc image file (iso)* → select the Ubuntu ISO → Next.
2. Full name: `ubuntu-server`, username: `deploy` (your choice), password: pick one and **write it down**.
3. Disk size: **25 GB** (chose *Store virtual disk as a single file*), Finish.
4. Before powering on, open **VM → Settings**:
   - Memory: **4096 MB** (2 GB minimum)
   - Processors: **2**
   - Network Adapter: **NAT** (default — lets the VM reach the internet and be reachable from your PC)
5. Power on the VM. The Ubuntu installer starts.

### 3.3 Install Ubuntu Server (installer walkthrough)

Use the arrow keys + Enter. For anything not listed here, accept the default:

1. Language: **English**.
2. Keyboard: your layout (default).
3. Type: **Ubuntu Server** (default).
4. Network: accept the default — note the IP shown, e.g. `192.168.x.x`
   (you'll need it later; it is shown on this screen as the address of your
   network device).
5. Proxy: leave empty. Storage: **Use entire disk** (defaults are fine) → Done → Continue.
6. Profile setup: your name, the server name (`orgfee`), username (`deploy`), password.
7. **SSH Setup: tick "Install OpenSSH server"** ← important, this lets you SSH from Windows.
8. Featured snaps: select **Docker** with Space (we'll use the apt method in
   Part 4 anyway — ticking it here is also fine, just don't do both).
9. Wait for install → **Reboot Now** → remove/ignore the ISO prompt.

### 3.4 Connect from your Windows PC (nicer than typing in the VM window)

After the VM reboots and shows the login prompt, on **Windows PowerShell**:

```powershell
ssh deploy@192.168.x.x     # the IP you noted in step 4
```

Type `yes` when asked about the fingerprint, then your password. You are now
"inside" the server. (`exit` logs you out.)

> Find the IP again later with: `ip a` (look at the `ens`/`enp` adapter,
> `inet 192.168.x.x` line).

---

## Part 4 — Deploy on the Ubuntu VM

### 4.1 Install Docker Engine + Compose plugin on Ubuntu

Run these on the Ubuntu VM (via SSH), copying each block as-is:

```bash
sudo apt update && sudo apt upgrade -y
```

```bash
# Official Docker repository setup
sudo apt install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] \
https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
```

```bash
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin git
```

Let your user run docker without typing sudo every time (then log out with
`exit` and SSH back in once):

```bash
sudo usermod -aG docker $USER
```

Verify (after re-login):

```bash
docker --version
docker compose version
```

### 4.2 Get the code from GitHub on the VM

```bash
git clone https://github.com/<your-username>/OrgFeeSystem-Web.git
cd OrgFeeSystem-Web
```

Private repo? Git will ask for a username + password — **use a Personal
Access Token as the password** (GitHub → Settings → Developer settings →
Personal access tokens → Generate new token with the `repo` scope). A normal
account password does not work over HTTPS anymore.

### 4.3 Configure and start

```bash
cp .env.example .env
nano .env
```

In nano, change at least `JWT_SECRET` and `SUPERADMIN_PASSWORD` (arrow keys to
move, type to edit), then press **Ctrl+O, Enter** to save and **Ctrl+X** to exit.

```bash
docker compose up -d --build
```

First run takes a few minutes (downloading Node/nginx/MariaDB images +
building). Then check:

```bash
docker compose ps        # all three services should be Up
curl http://localhost:8080        # HTML of the React app
curl http://localhost:4000/api/health   # {"ok":true,"db":"up"}
```

### 4.4 Open the firewall (optional but standard)

```bash
sudo ufw allow OpenSSH
sudo ufw allow 8080/tcp
sudo ufw enable
sudo ufw status
```

### 4.5 Open the app from Windows

On your Windows browser go to:

```
http://192.168.x.x:8080
```

Login with `administrator` / (the SUPERADMIN_PASSWORD you set) — you're live
on your own Ubuntu server. 🎉

### 4.6 Updating the site later (the routine)

After pushing new changes to GitHub from Windows, on the VM:

```bash
cd ~/OrgFeeSystem-Web
git pull
docker compose up -d --build
```

Database data survives rebuilds (it lives in the `db_data` Docker volume).

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `docker: permission denied` on the VM | You skipped `sudo usermod -aG docker $USER` — run it, log out, SSH back in. |
| Web page opens but login says "DB error" | Wait ~30 s for MariaDB's first-run import; check `docker compose logs db`. |
| Port already in use | Something else uses 8080/4000: edit the `ports:` section of `docker-compose.yml` (e.g. `"9090:80"`) and rerun. |
| Can't reach the VM from Windows | Same **NAT** network? `ip a` on the VM for the current IP (DHCP IPs can change). For a fixed IP see VMware's *Virtual Network Editor → NAT → DHCP settings*. |
| Forgot to re-import DB after schema change | `docker compose down -v && docker compose up -d --build` (wipes demo data). |
| `git push` asks for password and fails | Use a **Personal Access Token** (Part 4.2), not your GitHub password. |
| First login as student `2026200301` / `password` forces a change screen | Working as intended — set a new password (same as the desktop app). |

## Security checklist before real use

- [ ] `JWT_SECRET` changed to a long random string (server `.env` / docker `.env`).
- [ ] `COOKIE_SECURE=true` set (server `.env`) when the site is served over
      HTTPS, so the session cookie is only sent over encrypted connections.
- [ ] `SUPERADMIN_PASSWORD` changed from `admin123`.
- [ ] Demo accounts (`soce-*`, `2026200301`) removed or deactivated
      (Super Admin → Account Management).
- [ ] HTTPS: when exposing beyond your lab, put the site behind a reverse
      proxy with TLS (e.g. Caddy/nginx + a domain) instead of plain port 8080.
