# Architecture
React/Vite web -> Express/TypeScript API -> Firestore
API -> job queue -> Python Playwright worker (HMAC-signed requests)
API -> model provider interface -> local Ollama (no paid fallback)

- packages/core: domain rules, no framework or database code
- apps/web: public, candidate and admin areas (role-based routes)
- apps/api: auth checks, validation, orchestration, audit log
- workers/playwright: one isolated browser session per application

## Decision: database (proposed)
- Firestore + Firebase Auth (recommended): matches the brief, has a free quota, little to operate.
- PostgreSQL: better for job search and reporting, but you must host and back it up.
Database access stays behind interfaces.

## Safety
Live submission and live payments are off by default.
