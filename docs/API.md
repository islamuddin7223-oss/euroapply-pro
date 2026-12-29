# API
Session cookie `sid`; send `x-csrf-token` (from /auth/me) on every signed-in POST, PUT and DELETE. Errors: `{"error":CODE}`.
| Method and path | Purpose |
|---|---|
| POST /auth/register, /auth/login, /auth/logout; GET /auth/me | accounts |
| GET, PUT /me/profile | profile |
| POST /me/cv/uploads | raw bytes, application/octet-stream; 201, 409 duplicate, 413, 415, 422, 503 no scanner |
| GET, DELETE /me/cv/uploads/:id[/file] | download (GET .../file) or delete original |
| GET /me/cv/versions | history, newest first, with changed fields |
| POST /me/cv/versions | {baseVersion, data}; 409 if stale |
| POST /me/cv/versions/:id/approve | {confirmed: [every extracted field key]} |
| GET /me/cv/versions/:id/pdf | export |
| DELETE /me/cv | delete all CV versions and files |
| GET /jobs | listed Portugal jobs (100 newest) |
| POST /admin/sources; POST /admin/sources/:id/sync | {vendor, site, employer, region, permissionEvidence}; sync once an hour |
| GET /admin/candidates; POST /worker/ping | admin list; signed worker check |

`data`: personal{fullName,email,phone,address,nationality,summary}; arrays employment, education, skills, languages,
certifications, training (fields in cvdata.ts SECTIONS). Dates: YYYY, YYYY-MM, present or empty. `meta` is set by the server.
