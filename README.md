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

Registrar staff sign in with the email and password assigned to Club Event Facilitation in JDJS. A blank JDJS_BASE_URL uses standalone staff accounts when email is enabled, or the original local login otherwise. For production, apply [the session migration](supabase/03_jdjs_sessions.sql) to the Club database and configure the Registrar server with that database's NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Local development without a database keeps sessions in process memory until expiry or restart. JDJS supplies only the API origin. Keep database service keys on the server.

Both apps use the Club database's NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY for shared records. With automatic email enabled, authenticated servers handle club and event writes and queue status notifications. Direct database access from the Club app still depends on the database policies.

See [SMTP setup](SMTP_SETUP.md) for verification, OTP, password recovery, notification triggers and deployment settings.
