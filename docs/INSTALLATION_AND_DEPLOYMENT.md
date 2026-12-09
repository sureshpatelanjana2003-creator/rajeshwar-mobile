# Installation, Deployment & Android Packaging Guide

## 1. Prerequisites
- **Node.js:** v20 LTS or newer (verified on v26.15.0)
- **PostgreSQL:** v16+ (verified on 16.16)
- **Environment Variables:** Configure `.env` and `apps/api/.env` from `.env.example`.

## 2. Database Setup & Migrations
```bash
# 1. Install dependencies
npm install

# 2. Generate Prisma Client
npx prisma generate --schema=apps/api/prisma/schema.prisma

# 3. Apply migrations (43 tables + PostgreSQL double-entry & immutability triggers)
npm run db:migrate

# 4. Seed roles, permissions, Chart of Accounts, Cash/UPI/Bank accounts & default users
npm run db:seed
```

### Default Seeded Accounts (Change passwords immediately in production!)
- **Owner:** `owner` / `Owner@12345`
- **Staff:** `staff1` / `Staff@12345`

## 3. Running in Development
```bash
# Terminal 1: Start NestJS Backend API (port 4000)
npm run dev:api

# Terminal 2: Start Next.js PWA Frontend (port 3000)
npm run dev:web
```
Open `http://localhost:3000` in your browser.

## 4. Running in Production
```bash
# Build all workspaces (shared, api, web)
npm run build

# Start API (port 4000)
npm --workspace=apps/api run start

# Start Web PWA (port 3000)
npm --workspace=apps/web run start
```
In production, place a TLS reverse proxy (Nginx / Caddy / Cloudflare) in front of `:3000` and `:4000`, set `COOKIE_SECURE=true`, and set strong 32+ character `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` values.

## 5. Installing as an Android PWA or Packaging as an Android APK
1. **Android Chrome PWA Install (Zero Build Needed):**
   - Open your HTTPS production URL in Android Chrome.
   - Tap **"Add to Home screen" / "Install App"**. Because `manifest.webmanifest` and `/sw.js` are configured with standalone display and mobile bottom navigation, it launches full-screen like a native app.
2. **Packaging as an Android APK later (Capacitor / TWA):**
   - **Trusted Web Activity (TWA / Bubblewrap):** Wrap your live HTTPS PWA URL with `@bubblewrap/cli` to produce a Play-Store-ready signed `.aab`/`.apk`.
   - **Native Android App:** Connect directly to `/api/v1/*` using `Authorization: Bearer <accessToken>` (documented in `docs/API.md` and `/api/docs` Swagger JSON).

## 6. Backup & Restore Runbook
- **From UI (Owner Only):** Go to **Backup & Settings** -> click **+ Create Backup**. This executes `pg_dump`, writes a `.sql` backup in `BACKUP_DIR`, and stores its SHA-256 checksum.
- **Restore:** Click **Restore** next to any verified backup. The API verifies the SHA-256 checksum before running `psql` restoration.
