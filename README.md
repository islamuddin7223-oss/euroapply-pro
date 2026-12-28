# EuroApply Pro
Early backend; no web UI yet.

1. `docker compose up -d` (or a local PostgreSQL 16)
2. `npm install`
3. `export DATABASE_URL=...` (see .env.example)
4. `npm run migrate`

`npm test` ERASES accounts in DATABASE_URL: use a separate test database.

## Web
Run the API (`npm run build && node dist/apps/api/src/server.js`), then `npm run dev -w @euroapply/web`.
Tests: `npm test -w @euroapply/web`; browser flow: `python3 e2e/flow.py`.
