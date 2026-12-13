# Automatic email for both consoles

## Enable delivery

1. Configure both consoles against the same Club Supabase database. Use the app-specific .env.example files. Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and server-only SUPABASE_SERVICE_ROLE_KEY. For JDJS sign-in also configure JDJS_BASE_URL and apply 03_jdjs_sessions.sql.
2. Set SMTP_HOST, SMTP_PORT, SMTP_SECURE=true, SMTP_USER and SMTP_PASS in both servers. Use a TLS SMTP endpoint such as port 465. SMTP_USER must be the sender email. Set REGISTRAR_EMAIL to the staff review inbox. Generate a random EMAIL_CODE_SECRET of at least 32 characters and a separate CRON_SECRET. Keep secrets on the servers.
3. Registrar administrators authenticate only through JDJS. Set JDJS_BASE_URL=https://jdjs-edu.devctr.com and assign the account active Club Event Facilitation access in JDJS. Local admin_accounts credentials are not accepted. JDJS staff use the portal's own password recovery page. Set JDJS_RECOVERY_URL to its HTTPS address, otherwise the link opens the portal home page.
4. Coordinate the database migration and both app releases. Apply supabase/04_email.sql after 01_move_to_tables.sql. It revokes browser access to legacy password functions and direct club and event writes. Set NEXT_PUBLIC_EMAIL_ENABLED=true in **both** apps before building and at runtime. Older builds cannot write these tables after migration.
5. Apply supabase/05_registration_verification_audit.sql and supabase/06_interruption_recovery.sql for verified-account logs and safe verification retries.
6. Schedule an authenticated GET to /api/email/deliver on one of the consoles every five minutes with an Authorization header containing Bearer followed by a space and CRON_SECRET. Each run processes up to ten queued messages. Both apps deliver immediately after writes. The schedule handles leftover messages and retries during idle periods.

## Account and notification behavior

Club registration verifies the adviser inbox before creating the account. Keep the verified email when submitting the application. Sign-in requires the password and an emailed code. Reset codes authorize a new password and invalidate existing email sessions. Codes expire after ten minutes, allow five attempts and have a 60-second resend interval. Existing SHA-256 password records continue to work. Newly registered and reset passwords use scrypt.

Club and event submissions send receipts and notify the registrar inbox. Decisions, revision requests, suspensions and reinstatements notify the adviser. Repeated saves of the same status do not enqueue another decision. Club password resets send a confirmation. Database-backed sessions expire after 12 hours. JDJS controls its own session lifetime.

Inspect email_queue for delivery status. Rows with sent_at empty and attempts at eight require operator review. After correcting SMTP configuration, reset attempts to zero and available_at to now() only for the affected unsent rows. Delivery is at least once. A crash after SMTP acceptance can cause a duplicate. Codes are sent directly and never stored in the delivery queue.
