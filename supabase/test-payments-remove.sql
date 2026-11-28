-- Remove every TEST payment made by test-payments.sql (references starting with TEST).
-- Real payments are never touched. Each delete is still copied to audit_logs.
delete from public.payment_submissions where reference like 'TEST%' returning reference, student_name, status;
