# Mobile Shop Finance Manager

Enterprise-grade, bilingual (**Hindi** default / **English**) Finance, Daily Hisab-Kitab, Udhaar, EMI, Mobile Sales & Double-Entry Accounting system built for Indian mobile phone retail shops.

## Tech Stack
- **Backend:** NestJS (TypeScript), Prisma ORM, PostgreSQL 16 (`NUMERIC(14,2)` exact decimal math + deferred double-entry & immutability triggers), `pdfkit`, `exceljs`
- **Frontend & PWA:** Next.js 14 (App Router, TypeScript), Tailwind CSS, Recharts, Lucide Icons, Service Worker + `manifest.webmanifest`
- **Shared Core:** `packages/shared` (`decimal.js` exact money helpers, `en-IN` ₹ formatting, Flat Rate / Reducing Balance / Zero-Cost EMI schedule calculator)

## Quick Start
See [docs/INSTALLATION_AND_DEPLOYMENT.md](docs/INSTALLATION_AND_DEPLOYMENT.md) and [docs/API.md](docs/API.md).

## Running Automated Tests
```bash
# Shared financial & EMI math tests
npm --workspace=packages/shared test

# API database invariant tests & full E2E accounting suite
npm --workspace=apps/api test
npm --workspace=apps/api run test:e2e
```
