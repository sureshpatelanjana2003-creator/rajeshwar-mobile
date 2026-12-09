import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export type SequenceType =
  | 'TXN'
  | 'INV'
  | 'RCPT'
  | 'JE'
  | 'EXP'
  | 'CUST'
  | 'SUP'
  | 'PUR';

@Injectable()
export class SequenceService {
  /**
   * Generates a unique, collision-free human-readable document number inside a DB transaction
   * using PostgreSQL transaction-scoped advisory locks.
   */
  async nextNumber(
    tx: Prisma.TransactionClient,
    type: SequenceType,
    date?: Date,
  ): Promise<string> {
    const d = date ?? new Date();
    const ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
    const lockKey = `${type}:${ymd}`;

    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

    let count = 0;
    switch (type) {
      case 'TXN': {
        const prefix = `TXN-${ymd}-`;
        const rows = await tx.$queryRaw<Array<{ cnt: bigint }>>`
          SELECT COUNT(*)::bigint AS cnt FROM transactions WHERE transaction_no LIKE ${prefix + '%'}
        `;
        count = Number(rows[0]?.cnt ?? 0);
        return `${prefix}${String(count + 1).padStart(4, '0')}`;
      }
      case 'INV': {
        const prefix = `INV-${ymd}-`;
        const rows = await tx.$queryRaw<Array<{ cnt: bigint }>>`
          SELECT COUNT(*)::bigint AS cnt FROM sales WHERE invoice_no LIKE ${prefix + '%'}
        `;
        count = Number(rows[0]?.cnt ?? 0);
        return `${prefix}${String(count + 1).padStart(4, '0')}`;
      }
      case 'RCPT': {
        const prefix = `RCPT-${ymd}-`;
        const rows = await tx.$queryRaw<Array<{ cnt: bigint }>>`
          SELECT COUNT(*)::bigint AS cnt FROM payments WHERE receipt_no LIKE ${prefix + '%'}
        `;
        count = Number(rows[0]?.cnt ?? 0);
        return `${prefix}${String(count + 1).padStart(4, '0')}`;
      }
      case 'JE': {
        const prefix = `JE-${ymd}-`;
        const rows = await tx.$queryRaw<Array<{ cnt: bigint }>>`
          SELECT COUNT(*)::bigint AS cnt FROM journal_entries WHERE entry_no LIKE ${prefix + '%'}
        `;
        count = Number(rows[0]?.cnt ?? 0);
        return `${prefix}${String(count + 1).padStart(4, '0')}`;
      }
      case 'EXP': {
        const prefix = `EXP-${ymd}-`;
        const rows = await tx.$queryRaw<Array<{ cnt: bigint }>>`
          SELECT COUNT(*)::bigint AS cnt FROM expenses WHERE expense_no LIKE ${prefix + '%'}
        `;
        count = Number(rows[0]?.cnt ?? 0);
        return `${prefix}${String(count + 1).padStart(4, '0')}`;
      }
      case 'CUST': {
        const rows = await tx.$queryRaw<Array<{ cnt: bigint }>>`
          SELECT COUNT(*)::bigint AS cnt FROM customers
        `;
        count = Number(rows[0]?.cnt ?? 0);
        return `CUST-${String(count + 1).padStart(5, '0')}`;
      }
      case 'SUP': {
        const rows = await tx.$queryRaw<Array<{ cnt: bigint }>>`
          SELECT COUNT(*)::bigint AS cnt FROM suppliers
        `;
        count = Number(rows[0]?.cnt ?? 0);
        return `SUP-${String(count + 1).padStart(5, '0')}`;
      }
      case 'PUR': {
        const prefix = `PUR-${ymd}-`;
        const rows = await tx.$queryRaw<Array<{ cnt: bigint }>>`
          SELECT COUNT(*)::bigint AS cnt FROM purchases WHERE bill_no LIKE ${prefix + '%'}
        `;
        count = Number(rows[0]?.cnt ?? 0);
        return `${prefix}${String(count + 1).padStart(4, '0')}`;
      }
    }
  }
}
