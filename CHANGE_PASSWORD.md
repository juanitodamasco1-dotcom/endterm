# Password changes and Super Admin approval

## Current behavior
Club sign-in uses email and password without an email code. Club registration, forgotten-password recovery and signed-in password changes still require a six-digit email code. Registration is automatic after verification.

Registrar sign-in uses its dedicated JDJS Club connected-site account. Only the JDJS Super Admin may approve a Registrar password change. The Registrar console does not accept or update JDJS passwords locally. Settings shows the required approval workflow and a disabled request button until the JDJS integration exists.

## Required JDJS API addition (proposed, not currently available)
Keep all credentials, requests, approval decisions and password updates inside JDJS. Never apply JDJS account migrations to the Club database.

1. POST /api/connected-sites/clubs/password-change-requests
   Authenticate using the existing JDJS bearer token. Accept a reason (up to 1000 characters) and an Idempotency-Key header. Derive the account ID and site from the verified token. Return 201 with request ID, status pending, createdAt. Repeated identical keys return the same request. Limit one pending request per account. Do not accept a new password here.
2. GET /api/connected-sites/clubs/password-change-requests/current
   Return the signed-in account's request ID and status: pending, approved, rejected, expired or completed. Never expose another account's request.
3. JDJS Super Admin reviews requests in JDJS User Management.
   Require the existing Super Admin authorization on every approval or rejection. Registrar and connected-site tokens cannot approve requests, including their own. Record approver ID, decision time and reason in the JDJS audit log.
4. POST /api/connected-sites/clubs/password-change-requests/{id}/complete
   Require a still-valid JDJS identity and one-time, short-lived approval capability bound to the same account and request. Accept the new password exactly as entered (maximum 72 UTF-8 bytes). Reject pending, rejected, expired, wrong-owner, or consumed approval. Verify the inbox using a JDJS-managed email code before completion.
5. Atomically lock and consume the approval, update the password, invalidate older tokens and audit completion. An identical retry after a lost response must return the original outcome without changing the password again. Never log passwords, codes, bearer tokens or approval capabilities.

## Frontend integration after JDJS ships these endpoints
Replace the disabled Settings button with a reason form and request status. Keep password fields and submission disabled until the server confirms approval. All frontend actions must pass through authenticated Club backend handlers and JDJS must independently enforce approval. Do not enable the button merely by setting a client-side flag.

Forgotten-password requests need a separate JDJS-supported recovery identity flow; an expired or missing token must never permit bypassing approval. The current API only defines sign-in and access verification, so no recovery/approval endpoints are assumed.

## Acceptance checks
- Club login succeeds with a correct password and no OTP; wrong passwords fail.
- Club registration, password reset and password change still reject missing or invalid codes.
- Registrar request submission remains unavailable until the real JDJS endpoints exist.
- An unauthorized user cannot approve, change the owner, or consume another approval.
- Pending/rejected/expired approvals cannot change any password.
- Approved completion is single use; identical network retries are idempotent.
- Password changes revoke existing JDJS tokens; next protected access requires sign-in.
- Duplicate request clicks, concurrent completions, outages and lost responses never bypass approval.
