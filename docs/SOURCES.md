# Portugal job sources: permission assessment (29 December 2026)
Engineering assessment from public material, not legal advice. Re-check before launch.

| Source / official site | Public listings; API | Submitting applications | Auth, limits, restrictions | Decision |
|---|---|---|---|---|
| Lever https://github.com/lever/postings-api | Yes; JSON per employer. README says published jobs may be scraped by third parties | POST needs the employer's API key; 2 POST/s | No auth to read; no published read limit | **Connector** |
| Greenhouse https://developers.greenhouse.io/job-board.html | Yes; JSON per employer board, meant for the employer's own site | POST needs the employer's Job Board API key | No auth to read; no published limit | **Connector, only with recorded employer permission** |
| SmartRecruiters https://developers.smartrecruiters.com/docs/posting-api | Posting API described for customers' career sites; docs mention API key/OAuth | Not verified; assume employer credentials | Third-party reuse not granted in what was read | Hold: ask vendor |
| Workday (myworkdayjobs.com) | Career pages public; no documented third-party API found (unofficial internal endpoints only) | None found | Terms vary by employer and were not reviewed | No connector |
| EURES https://eures.europa.eu/eures-legal-notice_en | Public portal. Notice allows reuse crediting ELA; no documented public API found | Via employer's instructions | Scope over employer-written ads unclear | Hold: ask ELA for an access route |
| IEFP https://www.iefp.pt | Listings via iefponline; no public API or feed found | Through a user's own account | Terms not located | Hold: ask IEFP |
| ITJobs.pt https://www.itjobs.pt/api/docs/job | Official API, IT jobs | No candidate-application method seen | API key required; terms and limits not reviewed. Do not scrape | Next: request key |
| Employer career sites | Varies | Varies | Check robots and terms per site | Per employer, not built |
| Net-Empregos, Sapo Emprego, others | Not assessed | Not assessed | Not assessed | No connector |

No source was found that lets us submit applications without the employer's credentials or the candidate acting themselves.

# Connector architecture
admin registers employer board (with permission basis) -> manual sync -> fetch from a fixed host, no redirects
-> normalise -> classify -> upsert by (source, external id) -> mark missing jobs removed -> candidate list.
No code path from here to applications. "Listed" means present in the employer's feed at the last sync, nothing more.
