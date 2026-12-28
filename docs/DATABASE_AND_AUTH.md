# Database (PostgreSQL 16)
## Implemented (001_accounts.sql)
users 1-1 candidate_profiles; users 1-n sessions; users 1-n audit_log; worker_nonces.
## Proposed (later migrations, may change)
| Table | Key relations and constraints |
|---|---|
| cvs, cv_versions | cv -> user; unique(cv_id, version) |
| job_sources, jobs | job -> source; unique(source_id, external_id) |
| matches | unique(user_id, job_id) |
| applications | user, job; unique(user_id, job_id) |
| approvals | application; approved package hash |
| executions, evidence | execution -> application; evidence -> execution |
| transactions, subscriptions | user; unique gateway reference |
| notifications | user |

# Authentication
- Own server-side sessions: scrypt password hashes, random token in an HttpOnly SameSite=Strict cookie, only its SHA-256 stored, 12 h expiry.
- auth.ts has no SQL; storage is in server code, so the method can be replaced.
- Alternative: Keycloak (OIDC, MFA, reset built in) but another server to run. Reconsider before launch.
- Roles: candidate, admin (set only in the database). Workers are not users: HMAC-signed requests with timestamp and one-time nonce.
- Missing: email verification, password reset, MFA. Registration reveals whether an email exists. Needs security review.

# Backup and recovery
`DATABASE_URL=... scripts/backup.sh file.dump`, then restore into a NEW empty database:
`scripts/restore.sh file.dump postgres://.../newdb`. Keep encrypted copies off the server and test restores regularly.
Admin: `update users set role='admin' where email='...';`
