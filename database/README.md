# Mobile Shop Finance Manager — PostgreSQL Database Architecture

## Overview

This directory contains the PostgreSQL 16+ database schema, double-entry accounting invariants, and seeding scripts.

### Key Guarantees

1. **Exact Decimal Precision:** All monetary values use `NUMERIC(14, 2)` — zero floating-point types.
2. **Double-Entry Balance Enforcement:** A deferred PostgreSQL constraint trigger (`fn_verify_journal_entry_balance`) verifies at commit time that every `journal_entries` record has at least 2 `journal_lines` and `SUM(debit_amount) = SUM(credit_amount) = header.total_debit`.
3. **Financial Immutability:** A `BEFORE DELETE` trigger (`fn_prevent_financial_delete`) blocks permanent deletion of rows in `journal_entries`, `journal_lines`, `transactions`, `account_transactions`, `customer_ledger`, and `supplier_ledger`. Corrections must be posted via linked reversal entries.
4. **43 Normalized Tables:** Covering Authentication/RBAC (`users`, `roles`, `permissions`, `user_roles`, `role_permissions`, `sessions`), Business Masters (`shop_settings`, `customers`, `suppliers`, `products`, `product_imei`), Finance & Treasury (`accounts`, `account_transactions`, `transactions`, `transaction_categories`, `payments`, `payment_allocations`, `customer_ledger`, `supplier_ledger`, `loans`), Finance Company & EMI (`finance_companies`, `finance_sales`, `emi_plans`, `emi_installments`, `emi_collections`, `finance_settlements`), Sales & Purchases (`sales`, `sale_items`, `sale_payments`, `purchases`, `purchase_items`), Double-Entry Accounting (`chart_of_accounts`, `journal_entries`, `journal_lines`, `ledger_accounts`, `daily_closings`, `bank_reconciliations`), and Operations/Security (`expenses`, `attachments`, `notifications`, `audit_logs`, `backups`, `app_settings`).

## Commands

```bash
# Apply Prisma migrations (includes SQL accounting invariants)
npm run db:migrate

# Seed roles, permissions, default Owner/Staff accounts, Chart of Accounts, Cash/UPI/Bank accounts, categories & finance companies
npm run db:seed
```
