import { PrismaClient, CoaClass, NormalBalance, AccountType, TransactionFlowType, CommissionType } from '@prisma/client';
import { hashPassword } from '../src/common/security/password.util';

const prisma = new PrismaClient();

const PERMISSIONS: Array<{ code: string; module: string; description: string }> = [
  { code: 'dashboard.view', module: 'dashboard', description: 'View executive dashboard & summaries' },
  { code: 'hisab.view', module: 'hisab', description: 'View Daily Hisab-Kitab transactions' },
  { code: 'hisab.create', module: 'hisab', description: 'Create Daily Hisab-Kitab entries' },
  { code: 'hisab.edit', module: 'hisab', description: 'Edit Daily Hisab-Kitab metadata' },
  { code: 'hisab.reverse', module: 'hisab', description: 'Reverse posted transactions' },
  { code: 'customer.view', module: 'customer', description: 'View customers & customer ledger' },
  { code: 'customer.create', module: 'customer', description: 'Create and update customers' },
  { code: 'udhaar.manage', module: 'udhaar', description: 'Record customer udhaar & collections' },
  { code: 'sales.view', module: 'sales', description: 'View mobile sales & inventory' },
  { code: 'sales.create', module: 'sales', description: 'Create mobile sales & invoices' },
  { code: 'purchase.manage', module: 'sales', description: 'Manage stock purchases & IMEI inventory' },
  { code: 'finance_company.manage', module: 'emi', description: 'Manage finance companies & settlements' },
  { code: 'emi.view', module: 'emi', description: 'View EMI plans & schedules' },
  { code: 'emi.create', module: 'emi', description: 'Create EMI plans' },
  { code: 'emi.collect', module: 'emi', description: 'Collect EMI installments' },
  { code: 'supplier.manage', module: 'supplier', description: 'Manage suppliers & payables' },
  { code: 'account.view', module: 'accounts', description: 'View Cash, UPI & Bank accounts' },
  { code: 'account.transfer', module: 'accounts', description: 'Transfer money between Cash, UPI & Bank' },
  { code: 'account.closing', module: 'accounts', description: 'Perform daily cash closing & bank reconciliation' },
  { code: 'expense.view', module: 'expenses', description: 'View expenses' },
  { code: 'expense.create', module: 'expenses', description: 'Create expenses' },
  { code: 'expense.approve', module: 'expenses', description: 'Approve or reject staff expenses' },
  { code: 'accounting.view', module: 'accounting', description: 'View Journal, Trial Balance, P&L & Balance Sheet' },
  { code: 'reports.view', module: 'reports', description: 'View analytics and financial reports' },
  { code: 'reports.export', module: 'reports', description: 'Export PDF & Excel reports' },
  { code: 'staff.manage', module: 'staff', description: 'Create users and configure staff permissions' },
  { code: 'backup.manage', module: 'backup', description: 'Create and restore database backups' },
  { code: 'settings.manage', module: 'settings', description: 'Modify shop & financial settings' },
  { code: 'audit.view', module: 'audit', description: 'View security audit trail' },
];

const STAFF_DEFAULT_PERMISSIONS = [
  'dashboard.view',
  'hisab.view',
  'hisab.create',
  'customer.view',
  'customer.create',
  'udhaar.manage',
  'sales.view',
  'sales.create',
  'emi.view',
  'emi.collect',
  'account.view',
  'expense.view',
  'expense.create',
];

const CHART_OF_ACCOUNTS: Array<{
  code: string;
  nameEn: string;
  nameHi: string;
  accountClass: CoaClass;
  normalBalance: NormalBalance;
}> = [
  { code: '1010', nameEn: 'Cash in Hand', nameHi: 'नकद शेष (कैश)', accountClass: 'ASSET', normalBalance: 'DEBIT' },
  { code: '1020', nameEn: 'UPI Accounts', nameHi: 'यूपीआई खाते', accountClass: 'ASSET', normalBalance: 'DEBIT' },
  { code: '1030', nameEn: 'Bank Accounts', nameHi: 'बैंक खाते', accountClass: 'ASSET', normalBalance: 'DEBIT' },
  { code: '1100', nameEn: 'Customer Receivables (Udhaar)', nameHi: 'ग्राहक उधार बकाया', accountClass: 'ASSET', normalBalance: 'DEBIT' },
  { code: '1110', nameEn: 'Finance Company Receivables', nameHi: 'फाइनेंस कंपनी बकाया', accountClass: 'ASSET', normalBalance: 'DEBIT' },
  { code: '1120', nameEn: 'Shop EMI Receivables', nameHi: 'दुकान ईएमआई बकाया', accountClass: 'ASSET', normalBalance: 'DEBIT' },
  { code: '1200', nameEn: 'Mobile & Accessory Inventory', nameHi: 'मोबाइल एवं एक्सेसरी स्टॉक', accountClass: 'ASSET', normalBalance: 'DEBIT' },
  { code: '1500', nameEn: 'Shop Equipment & Fixed Assets', nameHi: 'दुकान उपकरण एवं संपत्ति', accountClass: 'ASSET', normalBalance: 'DEBIT' },
  { code: '2010', nameEn: 'Supplier Payables', nameHi: 'सप्लायर देनदारी', accountClass: 'LIABILITY', normalBalance: 'CREDIT' },
  { code: '2020', nameEn: 'Customer Advance Deposits', nameHi: 'ग्राहक अग्रिम जमा', accountClass: 'LIABILITY', normalBalance: 'CREDIT' },
  { code: '2100', nameEn: 'Business Loans Payable', nameHi: 'व्यापार ऋण देनदारी', accountClass: 'LIABILITY', normalBalance: 'CREDIT' },
  { code: '3010', nameEn: 'Owner Capital', nameHi: 'मालिक की पूंजी', accountClass: 'EQUITY', normalBalance: 'CREDIT' },
  { code: '3020', nameEn: 'Owner Drawings', nameHi: 'मालिक आहरण', accountClass: 'EQUITY', normalBalance: 'DEBIT' },
  { code: '4010', nameEn: 'Mobile Sales Revenue', nameHi: 'मोबाइल बिक्री आय', accountClass: 'INCOME', normalBalance: 'CREDIT' },
  { code: '4020', nameEn: 'Service & Other Income', nameHi: 'सर्विस एवं अन्य आय', accountClass: 'INCOME', normalBalance: 'CREDIT' },
  { code: '4030', nameEn: 'Finance Commission & Interest Income', nameHi: 'फाइनेंस कमीशन एवं ब्याज आय', accountClass: 'INCOME', normalBalance: 'CREDIT' },
  { code: '5010', nameEn: 'Cost of Goods Sold (COGS)', nameHi: 'बेचे गए माल की लागत', accountClass: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '5110', nameEn: 'Shop Rent', nameHi: 'दुकान किराया', accountClass: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '5120', nameEn: 'Electricity Bill', nameHi: 'बिजली बिल', accountClass: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '5130', nameEn: 'Internet & Recharge', nameHi: 'इंटरनेट एवं रिचार्ज', accountClass: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '5140', nameEn: 'Staff Salary', nameHi: 'स्टाफ वेतन', accountClass: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '5150', nameEn: 'Transport & Delivery', nameHi: 'परिवहन एवं भाड़ा', accountClass: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '5160', nameEn: 'Food & Hospitality', nameHi: 'चाय-नाश्ता एवं भोजन', accountClass: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '5170', nameEn: 'Shop Maintenance', nameHi: 'दुकान रखरखाव', accountClass: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '5180', nameEn: 'Marketing & Advertising', nameHi: 'विज्ञापन एवं प्रचार', accountClass: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '5190', nameEn: 'Packaging & Supplies', nameHi: 'पैकेजिंग एवं स्टेशनरी', accountClass: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '5200', nameEn: 'Finance Processing Fees', nameHi: 'फाइनेंस प्रोसेसिंग शुल्क', accountClass: 'EXPENSE', normalBalance: 'DEBIT' },
  { code: '5290', nameEn: 'Other Expenses', nameHi: 'अन्य खर्च', accountClass: 'EXPENSE', normalBalance: 'DEBIT' },
];

const TRANSACTION_CATEGORIES: Array<{
  code: string;
  nameEn: string;
  nameHi: string;
  flowType: TransactionFlowType;
  coaCode: string;
}> = [
  // MONEY RECEIVED
  { code: 'UDHAAR_COLLECTION', nameEn: 'Customer Udhaar Collection', nameHi: 'ग्राहक उधार वसूली', flowType: 'RECEIVED', coaCode: '1100' },
  { code: 'EMI_COLLECTION', nameEn: 'EMI Collection', nameHi: 'ईएमआई किस्त वसूली', flowType: 'RECEIVED', coaCode: '1120' },
  { code: 'ADVANCE_RECEIVED', nameEn: 'Customer Advance Received', nameHi: 'ग्राहक अग्रिम प्राप्त', flowType: 'RECEIVED', coaCode: '2020' },
  { code: 'DIRECT_SALE_RECEIPT', nameEn: 'Direct Sale Receipt', nameHi: 'नकद/सीधी बिक्री प्राप्ति', flowType: 'RECEIVED', coaCode: '4010' },
  { code: 'OTHER_INCOME', nameEn: 'Other Income / Repair', nameHi: 'अन्य आय / रिपेयर', flowType: 'RECEIVED', coaCode: '4020' },
  { code: 'OWNER_CAPITAL', nameEn: 'Owner Capital Introduced', nameHi: 'मालिक पूंजी जमा', flowType: 'RECEIVED', coaCode: '3010' },
  { code: 'LOAN_RECEIVED', nameEn: 'Loan Received', nameHi: 'ऋण प्राप्त', flowType: 'RECEIVED', coaCode: '2100' },

  // MONEY PAID (Expenses + Payables + Refunds)
  { code: 'SUPPLIER_PAYMENT', nameEn: 'Supplier Payment', nameHi: 'सप्लायर भुगतान', flowType: 'PAID', coaCode: '2010' },
  { code: 'CUSTOMER_REFUND', nameEn: 'Customer Refund', nameHi: 'ग्राहक रिफंड', flowType: 'PAID', coaCode: '2020' },
  { code: 'EXP_RENT', nameEn: 'Shop Rent', nameHi: 'दुकान किराया', flowType: 'PAID', coaCode: '5110' },
  { code: 'EXP_ELECTRICITY', nameEn: 'Electricity', nameHi: 'बिजली बिल', flowType: 'PAID', coaCode: '5120' },
  { code: 'EXP_INTERNET', nameEn: 'Internet', nameHi: 'इंटरनेट', flowType: 'PAID', coaCode: '5130' },
  { code: 'EXP_SALARY', nameEn: 'Staff Salary', nameHi: 'स्टाफ वेतन', flowType: 'PAID', coaCode: '5140' },
  { code: 'EXP_TRANSPORT', nameEn: 'Transport', nameHi: 'परिवहन', flowType: 'PAID', coaCode: '5150' },
  { code: 'EXP_FOOD', nameEn: 'Food', nameHi: 'भोजन एवं चाय-नाश्ता', flowType: 'PAID', coaCode: '5160' },
  { code: 'EXP_MAINTENANCE', nameEn: 'Maintenance', nameHi: 'रखरखाव', flowType: 'PAID', coaCode: '5170' },
  { code: 'EXP_MARKETING', nameEn: 'Marketing', nameHi: 'मार्केटिंग', flowType: 'PAID', coaCode: '5180' },
  { code: 'EXP_PACKAGING', nameEn: 'Packaging', nameHi: 'पैकेजिंग', flowType: 'PAID', coaCode: '5190' },
  { code: 'EXP_OTHER', nameEn: 'Other Expenses', nameHi: 'अन्य खर्च', flowType: 'PAID', coaCode: '5290' },
  { code: 'OWNER_DRAWINGS', nameEn: 'Owner Drawings', nameHi: 'मालिक आहरण', flowType: 'PAID', coaCode: '3020' },

  // INTERNAL TRANSFER
  { code: 'INTERNAL_TRANSFER', nameEn: 'Internal Account Transfer', nameHi: 'आंतरिक खाता ट्रांसफर', flowType: 'TRANSFER', coaCode: '1010' },
];

export async function main() {
  console.log('Seeding Mobile Shop Finance Manager database...');

  // 1. Permissions
  for (const perm of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: perm.code },
      update: { module: perm.module, description: perm.description },
      create: perm,
    });
  }
  const allPerms = await prisma.permission.findMany();
  const permByCode = new Map(allPerms.map((p) => [p.code, p]));

  // 2. Roles (OWNER & STAFF)
  const ownerRole = await prisma.role.upsert({
    where: { code: 'OWNER' },
    update: { name: 'Shop Owner', description: 'Full access to all financial modules and settings' },
    create: { code: 'OWNER', name: 'Shop Owner', description: 'Full access to all financial modules and settings', isSystem: true },
  });

  const staffRole = await prisma.role.upsert({
    where: { code: 'STAFF' },
    update: { name: 'Shop Staff', description: 'Configurable permissions for sales, daily entries & collections' },
    create: { code: 'STAFF', name: 'Shop Staff', description: 'Configurable permissions for sales, daily entries & collections', isSystem: true },
  });

  // Assign all permissions to OWNER
  for (const perm of allPerms) {
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: ownerRole.id, permissionId: perm.id } },
      update: {},
      create: { roleId: ownerRole.id, permissionId: perm.id },
    });
  }

  // Assign default permissions to STAFF
  for (const code of STAFF_DEFAULT_PERMISSIONS) {
    const perm = permByCode.get(code);
    if (perm) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: staffRole.id, permissionId: perm.id } },
        update: {},
        create: { roleId: staffRole.id, permissionId: perm.id },
      });
    }
  }

  // 3. Default Users (Owner & Staff)
  const ownerPasswordHash = await hashPassword(process.env.SEED_OWNER_PASSWORD || 'Owner@12345');
  const staffPasswordHash = await hashPassword(process.env.SEED_STAFF_PASSWORD || 'Staff@12345');

  const ownerUser = await prisma.user.upsert({
    where: { username: 'owner' },
    update: {},
    create: {
      fullName: 'Rajeshwar Shop Owner',
      username: 'owner',
      phone: '9876543210',
      email: 'owner@mobileshop.local',
      passwordHash: ownerPasswordHash,
      preferredLanguage: 'hi',
      isActive: true,
    },
  });

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: ownerUser.id, roleId: ownerRole.id } },
    update: {},
    create: { userId: ownerUser.id, roleId: ownerRole.id },
  });

  const staffUser = await prisma.user.upsert({
    where: { username: 'staff1' },
    update: {},
    create: {
      fullName: 'Ramesh Kumar (Staff)',
      username: 'staff1',
      phone: '9876543211',
      email: 'staff1@mobileshop.local',
      passwordHash: staffPasswordHash,
      preferredLanguage: 'hi',
      isActive: true,
    },
  });

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: staffUser.id, roleId: staffRole.id } },
    update: {},
    create: { userId: staffUser.id, roleId: staffRole.id },
  });

  // 4. Shop Settings
  const existingShop = await prisma.shopSetting.findFirst();
  if (!existingShop) {
    await prisma.shopSetting.create({
      data: {
        shopName: 'Rajeshwar Mobile Shop',
        shopNameHi: 'राजेश्वर मोबाइल शॉप',
        ownerName: 'Rajeshwar',
        phone: '9876543210',
        address: 'Main Market, India',
        invoicePrefix: 'RMS',
        defaultLanguage: 'hi',
        financialYearStartMonth: 4,
        staffApprovalThreshold: '5000.00',
      },
    });
  }

  // 5. Chart of Accounts
  const coaMap = new Map<string, string>();
  for (const coa of CHART_OF_ACCOUNTS) {
    const rec = await prisma.chartOfAccount.upsert({
      where: { code: coa.code },
      update: { nameEn: coa.nameEn, nameHi: coa.nameHi },
      create: coa,
    });
    coaMap.set(coa.code, rec.id);
  }

  // 6. Default Cash, UPI & Bank Accounts
  const defaultAccounts: Array<{
    code: string;
    name: string;
    accountType: AccountType;
    coaCode: string;
    upiId?: string;
    bankName?: string;
    accountNumberMasked?: string;
    ifsc?: string;
    isDefault: boolean;
  }> = [
    {
      code: 'CASH-MAIN',
      name: 'Shop Cash Counter',
      accountType: 'CASH',
      coaCode: '1010',
      isDefault: true,
    },
    {
      code: 'UPI-MAIN',
      name: 'Shop PhonePe / GPay UPI',
      accountType: 'UPI',
      coaCode: '1020',
      upiId: 'mobileshop@upi',
      isDefault: true,
    },
    {
      code: 'BANK-MAIN',
      name: 'Primary Shop Bank A/c',
      accountType: 'BANK',
      coaCode: '1030',
      bankName: 'State Bank of India',
      accountNumberMasked: 'XXXXXX1234',
      ifsc: 'SBIN0001234',
      isDefault: true,
    },
  ];

  for (const acc of defaultAccounts) {
    const coaId = coaMap.get(acc.coaCode)!;
    const createdAcc = await prisma.account.upsert({
      where: { code: acc.code },
      update: {},
      create: {
        code: acc.code,
        name: acc.name,
        accountType: acc.accountType,
        bankName: acc.bankName,
        accountNumberMasked: acc.accountNumberMasked,
        ifsc: acc.ifsc,
        upiId: acc.upiId,
        openingBalance: '0.00',
        currentBalance: '0.00',
        coaId,
        isDefault: acc.isDefault,
        isActive: true,
      },
    });

    const existingLedger = await prisma.ledgerAccount.findFirst({
      where: { referenceType: 'CASH_UPI_BANK', referenceId: createdAcc.id },
    });
    if (!existingLedger) {
      await prisma.ledgerAccount.create({
        data: {
          coaId,
          name: acc.name,
          referenceType: 'CASH_UPI_BANK',
          referenceId: createdAcc.id,
        },
      });
    }
  }

  // 7. Transaction Categories
  for (const cat of TRANSACTION_CATEGORIES) {
    const defaultCoaId = coaMap.get(cat.coaCode)!;
    await prisma.transactionCategory.upsert({
      where: { code: cat.code },
      update: { nameEn: cat.nameEn, nameHi: cat.nameHi, defaultCoaId },
      create: {
        code: cat.code,
        nameEn: cat.nameEn,
        nameHi: cat.nameHi,
        flowType: cat.flowType,
        defaultCoaId,
        isSystem: true,
      },
    });
  }

  // 8. Default Finance Companies
  const financeCompanies: Array<{
    name: string;
    commissionType: CommissionType;
    commissionValue: string;
    settlementDays: number;
  }> = [
    { name: 'Bajaj Finserv', commissionType: 'PERCENTAGE', commissionValue: '1.50', settlementDays: 2 },
    { name: 'TVS Credit', commissionType: 'PERCENTAGE', commissionValue: '1.25', settlementDays: 3 },
    { name: 'HDB Financial Services', commissionType: 'FIXED', commissionValue: '250.00', settlementDays: 3 },
    { name: 'HDFC Consumer Finance', commissionType: 'PERCENTAGE', commissionValue: '1.00', settlementDays: 2 },
  ];

  for (const fc of financeCompanies) {
    await prisma.financeCompany.upsert({
      where: { name: fc.name },
      update: {},
      create: {
        name: fc.name,
        commissionType: fc.commissionType,
        commissionValue: fc.commissionValue,
        settlementDays: fc.settlementDays,
        isActive: true,
      },
    });
  }

  // 9. App Settings
  await prisma.appSetting.upsert({
    where: { key: 'finance_rules' },
    update: {},
    create: {
      key: 'finance_rules',
      value: {
        defaultEmiMethod: 'FLAT_RATE',
        gstMode: 'INCLUSIVE',
        requireExpenseApprovalOverThreshold: true,
        autoBackupEnabled: true,
      },
    },
  });

  console.log('Seed completed successfully.');
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
