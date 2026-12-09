import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { execSync } from 'node:child_process';
import * as path from 'node:path';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';
import { moneyStr } from '@msfm/shared';

describe('Mobile Shop Finance Manager — Full API E2E & Accounting Suite', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let ownerToken = '';
  let staffToken = '';
  let cashAccountId = '';
  let upiAccountId = '';
  let bankAccountId = '';
  let customerId = '';
  let supplierId = '';
  let imeiId = '';
  let saleId = '';
  let hisabTxnId = '';
  let emiInstallmentId = '';
  let financeCompanyId = '';
  let financeSaleId = '';
  let pendingExpenseId = '';
  let backupId = '';

  beforeAll(async () => {
    // Reset test database cleanly and re-apply migrations + seed
    const apiDir = path.resolve(__dirname, '..');
    const rootDir = path.resolve(apiDir, '../..');
    execSync(
      `node "${path.join(rootDir, 'node_modules/prisma/build/index.js')}" migrate reset --force --skip-seed --schema="${path.join(apiDir, 'prisma/schema.prisma')}"`,
      { env: process.env, stdio: 'pipe' },
    );
    execSync(
      `node "${path.join(rootDir, 'node_modules/tsx/dist/cli.mjs')}" "${path.join(apiDir, 'prisma/seed.ts')}"`,
      { env: process.env, stdio: 'pipe' },
    );

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    prisma = app.get(PrismaService);
  }, 60000);

  afterAll(async () => {
    await app?.close();
  });

  it('1. Owner & Staff login and RBAC permission boundaries', async () => {
    const ownerRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: process.env.SEED_OWNER_PASSWORD || 'Owner@12345' })
      .expect(200);

    expect(ownerRes.body.data.accessToken).toBeTruthy();
    expect(ownerRes.body.data.user.roles).toContain('OWNER');
    ownerToken = ownerRes.body.data.accessToken;

    const staffRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'staff1', password: process.env.SEED_STAFF_PASSWORD || 'Staff@12345' })
      .expect(200);

    expect(staffRes.body.data.user.roles).toContain('STAFF');
    staffToken = staffRes.body.data.accessToken;

    // Staff must be blocked from owner-only endpoints
    await request(app.getHttpServer())
      .get('/api/v1/staff')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/backups')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch('/api/v1/settings/shop')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ shopName: 'Hacked Shop' })
      .expect(403);

    // Public staff registration creates inactive account pending owner approval
    const regRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'New Counter Staff',
        username: 'newstaff99',
        phone: '9911223344',
        password: 'StaffPassword@1',
      })
      .expect(201);
    expect(regRes.body.data.pendingOwnerApproval).toBe(true);

    // Cannot login before owner activates
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'newstaff99', password: 'StaffPassword@1' })
      .expect(401);
  });

  it('2. Treasury accounts, Owner Capital opening & Internal Transfer (zero P&L impact)', async () => {
    const acctsRes = await request(app.getHttpServer())
      .get('/api/v1/accounts')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    const accounts = acctsRes.body.data as Array<{ id: string; accountType: string }>;
    cashAccountId = accounts.find((a) => a.accountType === 'CASH')!.id;
    upiAccountId = accounts.find((a) => a.accountType === 'UPI')!.id;
    bankAccountId = accounts.find((a) => a.accountType === 'BANK')!.id;

    // Introduce ₹50,000 Owner Capital into Cash (must NOT count as Sales Revenue)
    const capRes = await request(app.getHttpServer())
      .post('/api/v1/hisab')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        flowType: 'RECEIVED',
        categoryCode: 'OWNER_CAPITAL',
        amount: '50000.00',
        accountId: cashAccountId,
        description: 'Initial shop cash capital',
      })
      .expect(201);
    hisabTxnId = capRes.body.data.id;

    // Internal transfer ₹10,000 Cash -> Bank
    await request(app.getHttpServer())
      .post('/api/v1/accounts/transfer')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        fromAccountId: cashAccountId,
        toAccountId: bankAccountId,
        amount: '10000.00',
        notes: 'Cash deposited to SBI',
      })
      .expect(201);

    const summaryRes = await request(app.getHttpServer())
      .get('/api/v1/accounts/summary')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    expect(summaryRes.body.data.cashBalance).toBe('40000.00');
    expect(summaryRes.body.data.bankBalance).toBe('10000.00');

    // Verify P&L income is still 0.00 (Owner capital & internal transfer do not create income)
    const pnlRes = await request(app.getHttpServer())
      .get('/api/v1/accounting/profit-and-loss')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(pnlRes.body.data.totalIncome).toBe('0.00');
  });

  it('3. Customer Udhaar exact arithmetic: ₹30,000 - ₹10,000 = ₹20,000; - ₹5,000 = ₹15,000', async () => {
    const custRes = await request(app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        name: 'Amit Sharma',
        mobile: '9988776655',
        address: 'Station Road',
      })
      .expect(201);
    customerId = custRes.body.data.id;

    // ₹30,000 credit sale, ₹10,000 paid immediately in Cash => ₹20,000 remaining
    const udhaarRes = await request(app.getHttpServer())
      .post(`/api/v1/customers/${customerId}/udhaar`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        totalAmount: '30000.00',
        initialPaidAmount: '10000.00',
        accountId: cashAccountId,
        udhaarType: 'CREDIT_SALE',
        dueDate: '2026-12-31',
        description: 'iPhone 14 Udhaar Sale',
      })
      .expect(201);

    expect(udhaarRes.body.data.remainingBalance).toBe('20000.00');

    // Collect ₹5,000 via UPI => remaining balance must become ₹15,000.00
    const payRes = await request(app.getHttpServer())
      .post(`/api/v1/customers/${customerId}/payments`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        amount: '5000.00',
        accountId: upiAccountId,
        referenceNo: 'UPI-REF-101',
        notes: 'Part payment',
      })
      .expect(201);

    expect(payRes.body.data.remainingBalance).toBe('15000.00');

    // Verify P&L Revenue is ₹30,000.00 (NOT ₹35,000 or ₹45,000 — repayments are not new revenue!)
    const pnlRes = await request(app.getHttpServer())
      .get('/api/v1/accounting/profit-and-loss')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(pnlRes.body.data.totalIncome).toBe('30000.00');
  });

  it('4. Supplier purchase with IMEI stock & Mobile Sale Gross Profit + COGS accounting', async () => {
    const suppRes = await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Metro Mobile Distributors',
        mobile: '9112233445',
      })
      .expect(201);
    supplierId = suppRes.body.data.id;

    // Purchase 1 phone at ₹18,000 (paid ₹8,000 from Bank, ₹10,000 supplier payable)
    const purRes = await request(app.getHttpServer())
      .post('/api/v1/suppliers/purchases')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        supplierId,
        paidAmount: '8000.00',
        accountId: bankAccountId,
        items: [
          {
            brand: 'Redmi',
            model: 'Note 14 Pro',
            imei1: '861234567890123',
            purchasePrice: '18000.00',
            sellingPrice: '22000.00',
          },
        ],
      })
      .expect(201);
    imeiId = purRes.body.data.items[0].imeis[0].id;

    // Sell that IMEI phone for ₹22,000 via UPI => Gross Profit = ₹4,000.00
    const saleRes = await request(app.getHttpServer())
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        customerId,
        saleType: 'UPI',
        accountId: upiAccountId,
        items: [
          {
            productImeiId: imeiId,
            brand: 'Redmi',
            model: 'Note 14 Pro',
            purchasePrice: '18000.00',
            sellingPrice: '22000.00',
          },
        ],
      })
      .expect(201);

    saleId = saleRes.body.data.id;
    expect(moneyStr(saleRes.body.data.grossProfit)).toBe('4000.00');

    // IMEI must now be SOLD
    const invRes = await request(app.getHttpServer())
      .get('/api/v1/suppliers/inventory/imei?status=SOLD')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(invRes.body.data.some((i: { id: string }) => i.id === imeiId)).toBe(true);
  });

  it('5. Shop-Managed EMI schedule, partial installment collection & Third-Party Finance Settlement', async () => {
    // 5a. Shop-managed EMI sale: ₹20,000 phone, ₹5,000 cash down payment, ₹15,000 financed at 12% flat for 3 months
    const shopEmiSaleRes = await request(app.getHttpServer())
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        customerId,
        saleType: 'FINANCE',
        accountId: cashAccountId,
        items: [
          {
            brand: 'Realme',
            model: '13 Pro',
            imei: '869999000011112',
            purchasePrice: '17000.00',
            sellingPrice: '20000.00',
          },
        ],
        financeConfig: {
          fundingMode: 'SHOP_EMI',
          downPayment: '5000.00',
          calculationMethod: 'FLAT_RATE',
          annualInterestRate: '12.00',
          tenureMonths: 3,
          firstDueDate: '2027-01-10',
        },
      })
      .expect(201);

    const emiPlan = shopEmiSaleRes.body.data.financeSale.emiPlans[0];
    // 15000 * 12% * (3/12) = 450 interest => totalPayable = 15450.00, EMI = 5150.00
    expect(moneyStr(emiPlan.totalPayable)).toBe('15450.00');
    expect(moneyStr(emiPlan.emiAmount)).toBe('5150.00');
    emiInstallmentId = emiPlan.installments[0].id;

    // Partial payment ₹2,000 on Installment #1
    const partCol = await request(app.getHttpServer())
      .post(`/api/v1/finance/emi/installments/${emiInstallmentId}/collect`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ amount: '2000.00', accountId: cashAccountId })
      .expect(201);
    expect(partCol.body.data.installmentStatus).toBe('PARTIAL');

    // Remaining ₹3,150 on Installment #1
    const fullCol = await request(app.getHttpServer())
      .post(`/api/v1/finance/emi/installments/${emiInstallmentId}/collect`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ amount: '3150.00', accountId: cashAccountId })
      .expect(201);
    expect(fullCol.body.data.installmentStatus).toBe('PAID');

    // 5b. Third-party finance sale & settlement
    const compRes = await request(app.getHttpServer())
      .get('/api/v1/finance/companies')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    financeCompanyId = compRes.body.data[0].id;

    const tpSaleRes = await request(app.getHttpServer())
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        customerId,
        saleType: 'FINANCE',
        accountId: upiAccountId,
        items: [
          {
            brand: 'Vivo',
            model: 'V40',
            imei: '868888111122223',
            purchasePrice: '28000.00',
            sellingPrice: '32000.00',
          },
        ],
        financeConfig: {
          fundingMode: 'THIRD_PARTY_FINANCE',
          financeCompanyId,
          financeRefNo: 'BF-99102',
          downPayment: '7000.00',
          tenureMonths: 6,
          calculationMethod: 'ZERO_COST',
          annualInterestRate: '0',
          firstDueDate: '2027-01-15',
        },
      })
      .expect(201);
    financeSaleId = tpSaleRes.body.data.financeSale.id;

    // Settle ₹25,000 principal minus ₹250 charges => ₹24,750 received in Bank
    const settleRes = await request(app.getHttpServer())
      .post('/api/v1/finance/settlements')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        financeSaleId,
        accountId: bankAccountId,
        grossPrincipal: '25000.00',
        deductedCharges: '250.00',
        referenceNo: 'NEFT-BF-001',
      })
      .expect(201);
    expect(moneyStr(settleRes.body.data.netReceived)).toBe('24750.00');
  });

  it('6. Staff Expense Approval workflow & Owner Approval', async () => {
    // Seed threshold is 5000.00 -> Staff creating ₹6,500 rent expense must be PENDING
    const expRes = await request(app.getHttpServer())
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        categoryCode: 'EXP_RENT',
        amount: '6500.00',
        accountId: cashAccountId,
        description: 'Monthly Shop Rent',
      })
      .expect(201);

    expect(expRes.body.data.approvalStatus).toBe('PENDING');
    pendingExpenseId = expRes.body.data.id;

    // Staff cannot approve
    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${pendingExpenseId}/approve`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ decision: 'APPROVED' })
      .expect(403);

    // Owner approves -> posts journal & deducts cash
    const appRes = await request(app.getHttpServer())
      .post(`/api/v1/expenses/${pendingExpenseId}/approve`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ decision: 'APPROVED' })
      .expect(201);
    expect(appRes.body.data.approvalStatus).toBe('APPROVED');
  });

  it('7. Accounting Invariants: Trial Balance, Balance Sheet, Daily Closing & Dashboard', async () => {
    const tbRes = await request(app.getHttpServer())
      .get('/api/v1/accounting/trial-balance')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(tbRes.body.data.isBalanced).toBe(true);
    expect(tbRes.body.data.totalDebit).toBe(tbRes.body.data.totalCredit);

    const bsRes = await request(app.getHttpServer())
      .get('/api/v1/accounting/balance-sheet')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(bsRes.body.data.isBalanced).toBe(true);
    expect(bsRes.body.data.totalAssets).toBe(bsRes.body.data.totalLiabilitiesAndEquity);

    const dashRes = await request(app.getHttpServer())
      .get('/api/v1/dashboard/summary?preset=TODAY')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(dashRes.body.data.kpis.totalCustomerOutstanding).toBe('15000.00');
    expect(dashRes.body.data.kpis.totalSupplierOutstanding).toBe('10000.00');

    // Daily closing
    const today = new Date().toISOString().slice(0, 10);
    const closeRes = await request(app.getHttpServer())
      .post('/api/v1/accounts/daily-closing')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        closingDate: today,
        actualCountedCash: dashRes.body.data.kpis.currentCashBalance,
        notes: 'Exact tally',
      })
      .expect(201);
    expect(moneyStr(closeRes.body.data.cashVariance)).toBe('0.00');
  });

  it('8. PDF & Excel Exports and Database Backup & Restore', async () => {
    const pdfRes = await request(app.getHttpServer())
      .get(`/api/v1/reports/receipts/${hisabTxnId}/pdf`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.body.slice(0, 4).toString()).toBe('%PDF');

    const invPdf = await request(app.getHttpServer())
      .get(`/api/v1/reports/sales/${saleId}/invoice.pdf`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(invPdf.body.slice(0, 4).toString()).toBe('%PDF');

    const xlsxRes = await request(app.getHttpServer())
      .get('/api/v1/reports/hisab/excel')
      .set('Authorization', `Bearer ${ownerToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(xlsxRes.headers['content-type']).toContain('spreadsheetml.sheet');
    expect((xlsxRes.body as Buffer).slice(0, 2).toString()).toBe('PK');

    const finXlsx = await request(app.getHttpServer())
      .get('/api/v1/reports/financials/excel')
      .set('Authorization', `Bearer ${ownerToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect((finXlsx.body as Buffer).slice(0, 2).toString()).toBe('PK');

    // Backup & Restore roundtrip on test database
    const bkpRes = await request(app.getHttpServer())
      .post('/api/v1/backups')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(201);
    backupId = bkpRes.body.data.id;
    expect(bkpRes.body.data.status).toBe('COMPLETED');
    expect(bkpRes.body.data.fileSize).toBeGreaterThan(1000);

    // Disconnect Prisma pool momentarily or run restore
    const restoreRes = await request(app.getHttpServer())
      .post(`/api/v1/backups/${backupId}/restore`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(201);
    expect(restoreRes.body.data.restored).toBe(true);

    // Verify customer still exists after restore
    const custCount = await prisma.customer.count();
    expect(custCount).toBeGreaterThanOrEqual(1);
  }, 30000);
});
