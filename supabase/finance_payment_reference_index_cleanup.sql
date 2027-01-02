-- finance_payment_reference_unique already enforces uniqueness and supports equality lookups.
-- Remove the redundant non-unique copy.
drop index if exists public.finance_payment_reference_idx;