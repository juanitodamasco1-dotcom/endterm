-- Step 2: run only AFTER the new code is deployed and you have checked it works.
-- campus_records still contains password hashes; this stops the public key from
-- reading or changing it. The data stays, and you can still see it in the dashboard.
drop policy if exists campus_records_public_read on public.campus_records;
drop policy if exists campus_records_app_insert on public.campus_records;
drop policy if exists campus_records_app_update on public.campus_records;
drop policy if exists campus_records_app_delete on public.campus_records;
