# SMTP foundation

This branch adds server-only mail transport and templates, not active notification triggers or account recovery.

In each console run `npm install nodemailer server-only` and `npm install -D @types/nodemailer`, then commit the updated package manifest and lockfile.

Configure each application's ignored `.env.local` (or hosting environment):

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=your_sender@gmail.com
SMTP_PASS=your_new_app_password
```

Never commit actual credentials. Rotate any previously shared app password.

Before enabling delivery: implement server-verified registrar and adviser sessions and database authorization; derive recipients and decisions from committed database records; use a durable notification outbox with retry and deduplication. Do not expose a public arbitrary-recipient mail endpoint.

Password reset and email verification require server-side challenge storage, expiration, single-use atomic consumption, rate limits and attempt limits. Integrate with the existing password RPCs only after reviewing their SQL and permissions. Prefer managed authentication. No live email or build test has been performed.
