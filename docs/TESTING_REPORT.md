# Automated Testing & Verification Report

**Project:** Mobile Shop Finance Manager  
**Database Verified:** PostgreSQL `16.16` (`mobile_shop_finance_test`)  
**Runtime Verified:** Node.js `v26.15.0`

## 1. Automated Test Suites

| Suite | Scope | Result |
| :--- | :--- | :--- |
| `packages/shared/src/__tests__/money.spec.ts` | Decimal precision (`0.10 + 0.20`), HALF_UP rounding, `en-IN` lakh/crore INR formatting | **Passed (3/3)** |
| `packages/shared/src/__tests__/emi.spec.ts` | Flat Rate, Reducing Balance & Zero-Cost EMI schedules, exact paisa reconciliation | **Passed (3/3)** |
| `apps/api/test/db-invariants.spec.ts` | All 43 PostgreSQL tables present, seed data, deferred double-entry balance trigger rejects imbalances, immutability trigger blocks deletes | **Passed (4/4)** |
| `apps/api/test/api-e2e.spec.ts` | Full end-to-end API + PostgreSQL accounting & backup/restore verification | **Passed (8/8)** |

### Verified End-to-End Business & Accounting Flows (`api-e2e.spec.ts`)
1. **Authentication & RBAC:** Owner & Staff login, JWT Bearer + cookie auth, Staff blocked (`403 Forbidden`) from staff management, backups, and shop settings.
2. **Treasury & Internal Transfers:** Owner Capital (`₹50,000.00`) and Cash -> Bank transfer (`₹10,000.00`) verified with zero P&L revenue impact.
3. **Customer Udhaar Arithmetic:** `₹30,000.00` credit sale with `₹10,000.00` initial payment (`₹20,000.00` remaining) followed by `₹5,000.00` collection (`₹15,000.00` remaining), confirming P&L Sales Revenue stays `₹30,000.00`.
4. **Inventory IMEI & Gross Profit:** Supplier purchase (`₹18,000.00` cost), mobile sale (`₹22,000.00`), Gross Profit verified at `₹4,000.00`, IMEI marked `SOLD`, COGS posted.
5. **Finance & EMI:** Shop-Managed Flat Rate EMI (`₹15,000.00` @ `12%` for 3 months -> `₹15,450.00` payable, `₹5,150.00`/mo), partial + full installment collection, and Third-Party Finance Company settlement (`₹25,000.00` minus `₹250.00` charges -> `₹24,750.00` net received).
6. **Expense Approval Workflow:** Staff expense above `₹5,000.00` threshold enters `PENDING`, Staff cannot self-approve (`403`), Owner approves and posts to accounting & cash balance.
7. **Accounting Statements & Closing:** Trial Balance balanced (`totalDebit == totalCredit`), Balance Sheet balanced (`totalAssets == totalLiabilitiesAndEquity`), Daily Closing variance `0.00`.
8. **Exports & Disaster Recovery:** Valid `%PDF` receipt & invoice downloads, valid `.xlsx` Hisab export, and `pg_dump` backup + SHA-256 verified `psql` restore.

## 2. Production Build & Live Server Smoke Probe
- `tsc -p packages/shared/tsconfig.json`: **Exited 0**
- `tsc -p apps/api/tsconfig.json`: **Exited 0**
- `next build` (`apps/web`, Next.js `14.2.25`): **Exited 0**, static prerender + typecheck + lint clean.
- Live runtime probe against `apps/api/dist/main.js` (`:4000`) & `next start` (`:3000`):
  - `GET http://127.0.0.1:4000/api/v1/health` -> `status=ok`, `database=connected`
  - `GET http://127.0.0.1:3000/api/v1/health` (Next.js rewrite proxy) -> `status=ok`
  - `GET http://127.0.0.1:4000/api/docs-json` -> `HTTP 200`
  - `GET http://127.0.0.1:3000/` -> `HTTP 200`
  - `GET http://127.0.0.1:3000/manifest.webmanifest` -> `HTTP 200`
