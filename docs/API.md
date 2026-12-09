# Mobile Shop Finance Manager — REST API Documentation

**Base URL:** `http://localhost:4000/api/v1`  
**Interactive OpenAPI / Swagger UI:** `http://localhost:4000/api/docs`  
**Authentication:** Dual support:
- **Web / PWA:** `HttpOnly` cookies (`access_token`, `refresh_token`)
- **Native Android App / Mobile Clients:** `Authorization: Bearer <accessToken>` header + `refreshToken` in JSON body.

**Money Precision:** All monetary values in request payloads must be decimal strings (`"15000.00"`). Never pass IEEE-754 floats.

---

## 1. Authentication (`/auth`)
- `POST /auth/login` — Authenticate with `{ username, password, deviceInfo? }`. Returns `{ accessToken, refreshToken, user, shop }`.
- `POST /auth/refresh` — Rotate refresh token (`{ refreshToken? }` or cookie).
- `POST /auth/logout` — Revoke active session and clear cookies.
- `GET /auth/me` — Current user profile, roles, permissions & shop settings.
- `PATCH /auth/language` — Persist `{ language: "hi" | "en" }`.

## 2. Dashboard (`/dashboard`)
- `GET /dashboard/summary?preset=TODAY|YESTERDAY|THIS_WEEK|THIS_MONTH|PREVIOUS_MONTH|CUSTOM&from=YYYY-MM-DD&to=YYYY-MM-DD` — Live PostgreSQL KPIs and 5 chart datasets.

## 3. Daily Hisab-Kitab (`/hisab`)
- `GET /hisab/categories` — Bilingual (`nameEn`, `nameHi`) transaction categories.
- `GET /hisab?from=&to=&flowType=&paymentMethod=&categoryId=&search=` — Filterable register + totals.
- `GET /hisab/:id` — Single transaction with linked double-entry journal lines.
- `POST /hisab` — Post `RECEIVED` or `PAID` transaction atomically (supports `idempotencyKey`).
- `PATCH /hisab/:id` — Update non-financial metadata (`description`, `notes`, `referenceNo`).
- `POST /hisab/:id/reverse` — Post an equal-and-opposite reversal journal entry & balance movement (`{ reason }`).

## 4. Customers, Udhaar & Ledger (`/customers`)
- `GET /customers?search=&onlyWithDue=true|false`
- `GET /customers/overdue`
- `POST /customers` — Create customer & linked Customer Receivable ledger account.
- `GET /customers/:id` — Full customer details, ledger running balances, sales, payments, EMI plans.
- `PATCH /customers/:id` — Update customer or soft-deactivate (`isActive: false`).
- `POST /customers/:id/udhaar` — Record credit sale or cash udhaar (`totalAmount`, `initialPaidAmount`, `dueDate`).
- `POST /customers/:id/payments` — Record repayment, partial payment, or advance (`amount`, `accountId`, `isAdvance`).

## 5. Mobile Sales (`/sales`)
- `GET /sales?from=&to=&saleType=&paymentStatus=&search=`
- `GET /sales/:id`
- `POST /sales` — Create `CASH`, `UPI`, `BANK`, `CREDIT`, `FINANCE`, or `MIXED` sale; locks & sells IMEI inventory (`product_imei`), computes Gross Profit & COGS, and generates EMI plans when `saleType=FINANCE`.

## 6. Finance Companies & EMI (`/finance`)
- `GET /finance/companies`, `POST /finance/companies`, `PATCH /finance/companies/:id`
- `POST /finance/emi/preview` — Preview `FLAT_RATE`, `REDUCING_BALANCE`, or `ZERO_COST` schedule with formula explanation.
- `GET /finance/sales`, `GET /finance/emi/plans`, `GET /finance/emi/overdue`
- `POST /finance/emi/installments/:installmentId/collect` — Full or partial installment payment.
- `POST /finance/settlements` — Reconcile third-party finance company bank settlements & commissions.

## 7. Cash, UPI & Bank Treasury (`/accounts`)
- `GET /accounts`, `GET /accounts/summary`, `POST /accounts`, `PATCH /accounts/:id/status`
- `POST /accounts/transfer` — Internal transfer (zero P&L impact).
- `GET /accounts/:id/statement`
- `POST /accounts/daily-closing`, `GET /accounts/daily-closings`
- `POST /accounts/reconciliations`, `GET /accounts/reconciliations`

## 8. Suppliers & Inventory (`/suppliers`)
- `GET /suppliers`, `POST /suppliers`, `PATCH /suppliers/:id`, `GET /suppliers/:id`
- `POST /suppliers/purchases` — Record stock purchase & register unique IMEIs (`IN_STOCK`).
- `GET /suppliers/inventory/imei?status=IN_STOCK|SOLD`

## 9. Expenses (`/expenses`)
- `GET /expenses`, `POST /expenses` (auto-routes over threshold to `PENDING` if Staff)
- `POST /expenses/:id/approve` (Owner-only `APPROVED` / `REJECTED`)
- `POST /expenses/:id/receipt` (Multipart file upload: JPG/PNG/WEBP/PDF up to 5MB)

## 10. Double-Entry Accounting & Reports (`/accounting`, `/reports`)
- `GET /accounting/coa`, `GET /accounting/journal-entries`, `GET /accounting/ledger/:coaId`
- `GET /accounting/trial-balance`, `GET /accounting/profit-and-loss`, `GET /accounting/balance-sheet`
- `GET /reports/receipts/:transactionId/pdf`, `GET /reports/sales/:saleId/invoice.pdf`, `GET /reports/customers/:customerId/statement.pdf`
- `GET /reports/hisab/pdf`, `GET /reports/hisab/excel`, `GET /reports/financials/excel`

## 11. Staff, Settings, Loans & Backups (`/staff`, `/settings`, `/loans`, `/backups`)
- `GET /staff`, `GET /staff/permissions`, `POST /staff`, `PATCH /staff/:id/permissions`, `PATCH /staff/:id/status`, `PATCH /staff/:id/password`
- `GET /settings/shop`, `PATCH /settings/shop`, `GET /settings/audit-logs`
- `GET /loans`, `POST /loans`
- `GET /backups`, `POST /backups` (`pg_dump` + SHA-256), `POST /backups/:id/restore` (`psql` + checksum verification)
