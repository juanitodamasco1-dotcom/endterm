# Endterm Campus Systems

Two fully independent Next.js apps. Each has its own `package.json`, `node_modules`, and build.

| Folder | App | Dev port |
|---|---|---|
| `club-console/` | Club Console (customer side) | 3000 |
| `registrar-console/` | Registrar Console (main system) | 3001 |

```bash
cd club-console && npm install && npm run dev
cd registrar-console && npm install && npm run dev
```

## JDJS connection

Set JDJS_BASE_URL in both apps to the HTTPS origin of your JDJS portal. Use each app's .env.example as a template. The Club member editor suggests published programs and supports manual entry during catalog outages. Adviser accounts continue to use Club credentials.

Registrar staff sign in with the email and password assigned to Club Event Facilitation in JDJS. JDJS_BASE_URL is required for admin sign-in; a missing or unavailable API denies access. Admin credentials are never checked against Club Supabase accounts. For production, apply [the session migration](supabase/03_jdjs_sessions.sql) to the Club database and configure the Registrar server with that database's NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Local development without a database keeps sessions in process memory until expiry or restart. JDJS supplies only the API origin. Keep database service keys on the server.

Both apps use the Club database's NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY for shared records. With automatic email enabled, authenticated servers handle club and event writes and queue status notifications. Direct database access from the Club app still depends on the database policies.

See [SMTP setup](SMTP_SETUP.md) for verification, OTP, password recovery, notification triggers and deployment settings.

## Interruption recovery

Apply supabase/06_interruption_recovery.sql before deploying this update. Verification confirmations can be retried with the exact same email, password and code for two minutes after success; revoked sessions cannot be restored by retrying. The account, session, receipt and audit changes commit together. After a refresh the email challenge step is restored for up to ten minutes; re-enter your password and code. Passwords and codes are never saved to browser recovery storage.

Both consoles journal pending record saves in browser localStorage before sending them. Failed or interrupted saves remain queued in order, retry with backoff, and block refresh from replacing pending data. A visible notice offers Retry saves. Reconnect and remain signed in to finish syncing; do not clear browser data before pending saves complete. Individual row upserts and deletes are repeatable; a multi-table save may remain partially applied until recovery completes. This is recovery, not a cross-table transaction or conflict-resolution system. Existing transactional email queues retry delivery, but SMTP can deliver a duplicate when delivery succeeds and its acknowledgement is lost.

JDJS connected-site accounts use their own public account IDs and opaque signed tokens. Migrated administrators must use Set password in JDJS User Management before signing in. The Club backend preserves passwords exactly, limits them to 72 UTF-8 bytes, limits login bodies to 8192 bytes, and caps sessions at the shorter of the returned lifetime and one hour. Tokens are verified through the JDJS GET endpoint, never Supabase Auth. The JDJS account migration belongs on the JDJS portal database, not the Club database.
