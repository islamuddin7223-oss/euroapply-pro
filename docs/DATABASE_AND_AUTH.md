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
- Server-side sessions; only the token's SHA-256 is stored. Cookie: HttpOnly, Secure, SameSite=Strict.
- 30 min idle and 12 h absolute expiry; new token at each login; a role change ends sessions.
- CSRF: per-session header token plus Origin check (set APP_ORIGIN).
- Argon2id (19 MiB, 2 iterations, parallelism 1).
- Brute force: 5 tries per email and IP per 15 min; 20 register/login requests per IP per minute (in memory).
- Roles: candidate, admin. Workers use HMAC-signed requests with a one-time nonce.

## Outstanding before real users
Email verification, password recovery, MFA; account-wide throttling against many-IP guessing; shared rate limiter and
trusted-proxy setting when deployed; registration reveals whether an email exists; security review.

# Backup and recovery
`DATABASE_URL=... scripts/backup.sh file.dump`, then restore into a NEW empty database:
`scripts/restore.sh file.dump postgres://.../newdb`. Keep encrypted copies off the server and test restores regularly.
Admin: `update users set role='admin' where email='...';`
