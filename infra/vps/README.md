# Companion VPS Stack — Portal Guru

Paket siap pakai untuk memanfaatkan VPS nganggur (Ubuntu/Debian, mulai **1–2 GB RAM**) guna mendukung operasional **Portal Guru**:

| Layanan | Fungsi | Estimasi RAM |
|---|---|---|
| **Caddy** | Reverse proxy + HTTPS otomatis (Let's Encrypt) + proteksi token Gotenberg | ~30 MB |
| **Uptime Kuma** | Monitoring 24/7 Portal Guru, API, dan Supabase + alert langsung ke Telegram | ~120 MB |
| **Umami + Postgres 16** | Analitik pemakaian ringan & ramah privasi (jam sibuk guru, perangkat HP dominan) | ~200 MB |
| **Gotenberg 8** | Mesin render PDF Chromium cepat & stabil tanpa limit cold-start Vercel | ~150–450 MB saat render |

---

## 1. Persiapan VPS (Sekali Saja)

Login SSH ke VPS Ubuntu/Debian lalu jalankan:

```bash
# 1) Pasang Docker & Docker Compose plugin
curl -fsSL https://get.docker.com | sh

# 2) Tambah Swap 2 GB (sangat disarankan untuk VPS 1–2 GB RAM)
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# 3) Buka port HTTP/HTTPS jika pakai UFW
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp
```

---

## 2. Arahkan DNS Subdomain

Di panel DNS domain Anda (Cloudflare / Niagahoster / DomaiNesia / dll.), buat 3 **A Record** mengarah ke IP publik VPS:

- `status.domain-anda.sch.id` → `<IP_VPS>`
- `analytics.domain-anda.sch.id` → `<IP_VPS>`
- `pdf.domain-anda.sch.id` → `<IP_VPS>`

*(Jika memakai Cloudflare, set sementara ke **DNS Only / awan abu-abu** sampai sertifikat SSL Caddy terbit, atau gunakan mode SSL Full Strict).*

---

## 3. Jalankan Stack

Salin folder `infra/vps/` ke VPS (mis. `/opt/portal-guru-vps`), lalu:

```bash
cd /opt/portal-guru-vps
cp .env.example .env

# Generate secret acak yang kuat:
openssl rand -hex 32   # pakai untuk UMAMI_DB_PASSWORD
openssl rand -hex 32   # pakai untuk UMAMI_APP_SECRET
openssl rand -hex 32   # pakai untuk GOTENBERG_API_KEY

nano .env              # isi 3 subdomain & 3 secret di atas
docker compose up -d
docker compose ps
```

Cek log jika perlu:
```bash
docker compose logs -f caddy
```

---

## 4. Hubungkan ke Portal Guru

### A. Mesin PDF Gotenberg (Opsional, Fallback Otomatis)
Portal Guru (`api/_pdfRenderer.ts`) sudah mendukung jalur cepat ke Gotenberg dengan fallback otomatis ke Chromium serverless jika VPS sedang mati/maintenance.

Tambahkan 2 variabel berikut di **Vercel → Project Settings → Environment Variables** (Production & Preview — **jangan** pakai prefix `VITE_`):
- `GOTENBERG_URL` = `https://pdf.domain-anda.sch.id`
- `GOTENBERG_API_KEY` = *(sama persis dengan `GOTENBERG_API_KEY` di `.env` VPS)*

Uji koneksi dari komputer lokal/VPS:
```bash
curl -H "Authorization: Bearer <GOTENBERG_API_KEY>" https://pdf.domain-anda.sch.id/health
```

### B. Monitoring Telegram di Uptime Kuma
1. Buka `https://status.domain-anda.sch.id` dan buat akun admin.
2. Masuk **Settings → Notifications → Setup Notification → Telegram** (masukkan Bot Token & Chat ID Telegram yang sudah ada).
3. Tambahkan monitor HTTP(s):
   - URL utama Portal Guru (mis. `https://guru-cerdas.pages.dev` atau domain Vercel Anda)
   - Health check Gotenberg (`https://pdf.domain-anda.sch.id/health` dengan header `Authorization: Bearer ...`)
   - Endpoint Supabase (`https://<project-ref>.supabase.co/auth/v1/health`)

### C. Analitik Ringan di Umami
1. Buka `https://analytics.domain-anda.sch.id` (login default: `admin` / `umami` — **langsung ganti password!**).
2. Klik **Add Website** → masukkan domain Portal Guru Anda.
3. Simpan tracking script yang diberikan jika ingin memasangnya nanti.

---

## Pemeliharaan Harian

```bash
# Update image terbaru
docker compose pull && docker compose up -d

# Cek pemakaian RAM/CPU tiap container
docker stats --no-stream
```
