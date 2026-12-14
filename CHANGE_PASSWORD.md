# JDJS approved password changes

Registrar Settings now connects to the real JDJS connected-site password-change API.

1. Sign in with a JDJS Club administrator account.
2. Open Settings, enter a reason and request Super Admin approval.
3. In JDJS, an active Super Admin reviews the request under User Management > Connected site admins > Password change requests.
4. Use Check approval status in Registrar Settings.
5. Once approved, request the email code, enter it and matching new passwords, then submit.
6. Sign in again after completion.

Passwords require at least 12 characters with uppercase, lowercase, number and symbol, at most 72 UTF-8 bytes. Values are forwarded exactly, without trimming or normalization. Passwords, codes and capabilities never go into browser recovery storage. The approval capability is stripped from responses to the browser and retained in authenticated backend session metadata.

The backend uses the fixed /api/connected-sites/clubs/password-change-requests paths on JDJS_BASE_URL. Request creation and completion use separate idempotency keys. Retry a lost response with exactly the same entries. Completion alone may forward the original unexpired token to JDJS's scoped retry exception; ordinary endpoints always verify current access. A successful response clears the browser session cookie. The server retains the original expiring session metadata so a lost response can be retried; revoked JDJS tokens cannot authorize ordinary protected actions.

## Deployment
The JDJS operator must deploy its implementation and apply its own 045_connected_password_changes.sql migration in the JDJS project. This repository does not contain that migration or JDJS server source. Do not apply JDJS account migrations to the Club database.

For this Club backend, apply supabase/08_password_approval_session.sql. It adds only a private session metadata column, not approval/account/password storage. No new secret is required. Existing JDJS_BASE_URL and Club session storage settings are used.

The feature is not forgotten-password recovery: missing or expired authentication requires sign-in or JDJS-supported recovery. Club member registration and password-reset code flows remain separate.

## Checks
Run node scripts/check-password-request.cjs for mocked contract/security checks. A real approved change requires a signed-in JDJS account and a Super Admin decision. Do not test by changing a real user's password without their participation.
