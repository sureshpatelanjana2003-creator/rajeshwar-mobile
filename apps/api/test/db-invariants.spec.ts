import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';

const prisma = new PrismaClient();

describe('Phase 2: PostgreSQL Schema, Seeds & Accounting Invariants', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('has all 43 required tables in public schema', async () => {
    const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public'
    `;
    const names = new Set(tables.map((t) => t.tablename));

    const requiredTables = [
      'users', 'roles', 'permissions', 'user_roles', 'role_permissions', 'sessions',
      'shop_settings', 'customers', 'suppliers', 'products', 'product_imei',
      'accounts', 'account_transactions', 'transactions', 'transaction_categories',
      'payments', 'payment_allocations', 'customer_ledger', 'supplier_ledger',
      'loans', 'finance_companies', 'finance_sales', 'emi_plans',
      'emi_installments', 'emi_collections', 'finance_settlements',
      'sales', 'sale_items', 'sale_payments', 'purchases', 'purchase_items',
      'chart_of_accounts', 'journal_entries', 'journal_lines', 'ledger_accounts',
      'daily_closings', 'bank_reconciliations',
      'expenses', 'attachments', 'notifications', 'audit_logs', 'backups', 'app_settings',
    ];

    for (const table of requiredTables) {
      expect(names.has(table)).toBe(true);
    }
  });

  it('has seeded OWNER/STAFF roles, Chart of Accounts, Accounts & Finance Companies', async () => {
    const roles = await prisma.role.findMany();
    expect(roles.map((r) => r.code).sort()).toEqual(['OWNER', 'STAFF']);

    const coaCount = await prisma.chartOfAccount.count();
    expect(coaCount).toBeGreaterThanOrEqual(25);

    const accounts = await prisma.account.findMany();
    expect(accounts.map((a) => a.accountType).sort()).toEqual(['BANK', 'CASH', 'UPI']);

    const companies = await prisma.financeCompany.findMany();
    expect(companies.length).toBeGreaterThanOrEqual(4);
  });

  it('rejects unbalanced journal entries at PostgreSQL commit level', async () => {
    const owner = await prisma.user.findUniqueOrThrow({ where: { username: 'owner' } });
    const cashCoa = await prisma.chartOfAccount.findUniqueOrThrow({ where: { code: '1010' } });
    const salesCoa = await prisma.chartOfAccount.findUniqueOrThrow({ where: { code: '4010' } });
    const entryId = randomUUID();
    const sourceId = randomUUID();

    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`
          INSERT INTO journal_entries (id, entry_no, entry_date, source_type, source_id, description, total_debit, total_credit, created_by)
          VALUES (${entryId}::uuid, ${'TEST-UNBAL-' + Date.now()}, CURRENT_DATE, 'TEST', ${sourceId}::uuid, 'Unbalanced test', 1000.00, 1000.00, ${owner.id}::uuid)
        `;
        await tx.$executeRaw`
          INSERT INTO journal_lines (id, journal_entry_id, coa_id, debit_amount, credit_amount)
          VALUES (${randomUUID()}::uuid, ${entryId}::uuid, ${cashCoa.id}::uuid, 1000.00, 0.00)
        `;
        await tx.$executeRaw`
          INSERT INTO journal_lines (id, journal_entry_id, coa_id, debit_amount, credit_amount)
          VALUES (${randomUUID()}::uuid, ${entryId}::uuid, ${salesCoa.id}::uuid, 0.00, 900.00)
        `;
      }),
    ).rejects.toThrow(/Double-entry imbalance/i);
  });

  it('accepts balanced journal entries and blocks hard deletion (immutability)', async () => {
    const owner = await prisma.user.findUniqueOrThrow({ where: { username: 'owner' } });
    const cashCoa = await prisma.chartOfAccount.findUniqueOrThrow({ where: { code: '1010' } });
    const capitalCoa = await prisma.chartOfAccount.findUniqueOrThrow({ where: { code: '3010' } });
    const entryId = randomUUID();
    const sourceId = randomUUID();

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO journal_entries (id, entry_no, entry_date, source_type, source_id, description, total_debit, total_credit, created_by)
        VALUES (${entryId}::uuid, ${'TEST-BAL-' + Date.now()}, CURRENT_DATE, 'TEST', ${sourceId}::uuid, 'Balanced test', 5000.00, 5000.00, ${owner.id}::uuid)
      `;
      await tx.$executeRaw`
        INSERT INTO journal_lines (id, journal_entry_id, coa_id, debit_amount, credit_amount)
        VALUES (${randomUUID()}::uuid, ${entryId}::uuid, ${cashCoa.id}::uuid, 5000.00, 0.00)
      `;
      await tx.$executeRaw`
        INSERT INTO journal_lines (id, journal_entry_id, coa_id, debit_amount, credit_amount)
        VALUES (${randomUUID()}::uuid, ${entryId}::uuid, ${capitalCoa.id}::uuid, 0.00, 5000.00)
      `;
    });

    // Attempting to DELETE a posted journal entry must fail
    await expect(
      prisma.$executeRaw`DELETE FROM journal_entries WHERE id = ${entryId}::uuid`,
    ).rejects.toThrow(/Immutability violation/i);

    // Clean up test entry by checking it exists and keeping DB clean via test-only trigger disable?
    // Better: our test suite runs on TEST_DATABASE_URL (mobile_shop_finance_test), so test records stay isolated!
  });
});
