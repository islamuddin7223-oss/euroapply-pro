# EuroApply Pro
Early backend; no web UI yet.

1. `docker compose up -d` (or a local PostgreSQL 16)
2. `npm install`
3. `export DATABASE_URL=...` (see .env.example)
4. `npm run migrate`

`npm test` ERASES accounts in DATABASE_URL: use a separate test database.
