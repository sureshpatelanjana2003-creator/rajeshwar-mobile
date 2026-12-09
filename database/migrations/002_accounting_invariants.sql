-- =====================================================================
-- 002_accounting_invariants.sql
-- PostgreSQL-level financial integrity, double-entry & immutability rules
-- =====================================================================

-- 1. Non-negative amount constraints & single-sided journal line check
ALTER TABLE accounts
  ADD CONSTRAINT chk_accounts_opening_nonneg CHECK (opening_balance >= 0);

ALTER TABLE transactions
  ADD CONSTRAINT chk_transactions_amount_pos CHECK (amount > 0);

ALTER TABLE account_transactions
  ADD CONSTRAINT chk_acct_txn_amount_pos CHECK (amount > 0);

ALTER TABLE payments
  ADD CONSTRAINT chk_payments_amount_pos CHECK (amount > 0),
  ADD CONSTRAINT chk_payments_unallocated_nonneg CHECK (unallocated_amount >= 0);

ALTER TABLE payment_allocations
  ADD CONSTRAINT chk_alloc_amount_pos CHECK (allocated_amount > 0);

ALTER TABLE customer_ledger
  ADD CONSTRAINT chk_cust_ledger_nonneg CHECK (debit_amount >= 0 AND credit_amount >= 0);

ALTER TABLE supplier_ledger
  ADD CONSTRAINT chk_supp_ledger_nonneg CHECK (debit_amount >= 0 AND credit_amount >= 0);

ALTER TABLE journal_entries
  ADD CONSTRAINT chk_je_totals_pos CHECK (total_debit > 0 AND total_credit > 0 AND total_debit = total_credit);

ALTER TABLE journal_lines
  ADD CONSTRAINT chk_jl_nonneg CHECK (debit_amount >= 0 AND credit_amount >= 0),
  ADD CONSTRAINT chk_jl_single_side CHECK (
    (debit_amount > 0 AND credit_amount = 0) OR
    (credit_amount > 0 AND debit_amount = 0)
  );

ALTER TABLE emi_plans
  ADD CONSTRAINT chk_emi_plan_pos CHECK (principal_amount > 0 AND tenure_months > 0 AND emi_amount > 0 AND total_payable >= principal_amount);

ALTER TABLE emi_installments
  ADD CONSTRAINT chk_emi_inst_nonneg CHECK (amount_due > 0 AND amount_paid >= 0 AND late_fee >= 0);

ALTER TABLE sales
  ADD CONSTRAINT chk_sales_totals_nonneg CHECK (subtotal >= 0 AND discount_amount >= 0 AND tax_amount >= 0 AND total_amount >= 0 AND paid_amount >= 0 AND balance_due >= 0);

-- 2. Deferred Constraint Trigger: Verify SUM(debit_amount) == SUM(credit_amount)
--    for every posted journal entry at transaction commit time.
CREATE OR REPLACE FUNCTION fn_verify_journal_entry_balance()
RETURNS TRIGGER AS $$
DECLARE
  v_entry_id UUID;
  v_sum_debit NUMERIC(14,2);
  v_sum_credit NUMERIC(14,2);
  v_hdr_debit NUMERIC(14,2);
  v_hdr_credit NUMERIC(14,2);
  v_line_count INTEGER;
BEGIN
  IF TG_TABLE_NAME = 'journal_lines' THEN
    v_entry_id := COALESCE(NEW.journal_entry_id, OLD.journal_entry_id);
  ELSE
    v_entry_id := COALESCE(NEW.id, OLD.id);
  END IF;

  SELECT total_debit, total_credit
    INTO v_hdr_debit, v_hdr_credit
    FROM journal_entries
   WHERE id = v_entry_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(SUM(debit_amount), 0), COALESCE(SUM(credit_amount), 0), COUNT(*)
    INTO v_sum_debit, v_sum_credit, v_line_count
    FROM journal_lines
   WHERE journal_entry_id = v_entry_id;

  IF v_line_count < 2 THEN
    RAISE EXCEPTION 'Double-entry violation: journal_entry % must have at least 2 lines (found %)', v_entry_id, v_line_count;
  END IF;

  IF v_sum_debit <> v_sum_credit THEN
    RAISE EXCEPTION 'Double-entry imbalance for journal_entry %: debit (%) <> credit (%)', v_entry_id, v_sum_debit, v_sum_credit;
  END IF;

  IF v_sum_debit <> v_hdr_debit OR v_sum_credit <> v_hdr_credit THEN
    RAISE EXCEPTION 'Journal header mismatch for %: header (%/%) <> lines (%/%)', v_entry_id, v_hdr_debit, v_hdr_credit, v_sum_debit, v_sum_credit;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_verify_je_balance_lines ON journal_lines;
CREATE CONSTRAINT TRIGGER trg_verify_je_balance_lines
  AFTER INSERT OR UPDATE OR DELETE ON journal_lines
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION fn_verify_journal_entry_balance();

DROP TRIGGER IF EXISTS trg_verify_je_balance_header ON journal_entries;
CREATE CONSTRAINT TRIGGER trg_verify_je_balance_header
  AFTER INSERT OR UPDATE ON journal_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION fn_verify_journal_entry_balance();

-- 3. Immutability Trigger: Never permanently delete posted financial records
CREATE OR REPLACE FUNCTION fn_prevent_financial_delete()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Immutability violation: records in % cannot be deleted. Create a reversal entry instead.', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_no_delete_journal_entries ON journal_entries;
CREATE TRIGGER trg_no_delete_journal_entries
  BEFORE DELETE ON journal_entries
  FOR EACH ROW EXECUTE FUNCTION fn_prevent_financial_delete();

DROP TRIGGER IF EXISTS trg_no_delete_journal_lines ON journal_lines;
CREATE TRIGGER trg_no_delete_journal_lines
  BEFORE DELETE ON journal_lines
  FOR EACH ROW EXECUTE FUNCTION fn_prevent_financial_delete();

DROP TRIGGER IF EXISTS trg_no_delete_transactions ON transactions;
CREATE TRIGGER trg_no_delete_transactions
  BEFORE DELETE ON transactions
  FOR EACH ROW EXECUTE FUNCTION fn_prevent_financial_delete();

DROP TRIGGER IF EXISTS trg_no_delete_account_transactions ON account_transactions;
CREATE TRIGGER trg_no_delete_account_transactions
  BEFORE DELETE ON account_transactions
  FOR EACH ROW EXECUTE FUNCTION fn_prevent_financial_delete();

DROP TRIGGER IF EXISTS trg_no_delete_customer_ledger ON customer_ledger;
CREATE TRIGGER trg_no_delete_customer_ledger
  BEFORE DELETE ON customer_ledger
  FOR EACH ROW EXECUTE FUNCTION fn_prevent_financial_delete();

DROP TRIGGER IF EXISTS trg_no_delete_supplier_ledger ON supplier_ledger;
CREATE TRIGGER trg_no_delete_supplier_ledger
  BEFORE DELETE ON supplier_ledger
  FOR EACH ROW EXECUTE FUNCTION fn_prevent_financial_delete();
