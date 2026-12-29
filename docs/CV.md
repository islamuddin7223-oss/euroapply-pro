# CV management
- Accepts PDF and DOCX up to 5 MB, identified by content. Macro files are refused.
- Set DOCUMENT_KEY (`openssl rand -hex 32`). Originals are AES-256-GCM encrypted under STORAGE_DIR.
  Back up that folder and the key (separately) with the database; losing the key loses the files.
- Set CLAMSCAN_PATH to ClamAV's clamscan and keep its signatures updated (freshclam). Without it uploads are
  refused; ALLOW_UNSCANNED_UPLOADS=true is for local development only.
- Versions are immutable. Editing makes a new draft, so nothing approved is current until approved again.
- Parsing is rule-based, English headings only. `language` column allows other parsers later.
- Europass-style layout only; not official, certified or endorsed.
## Limits
Sections are free text, not separate employer/date fields. No OCR. No file or account deletion screen.
Parsing runs in the API process without a time or memory sandbox.

## Structured model (3.1)
cv_versions.data is the immutable record. A trigger copies it into cv_personal, cv_employment, cv_education,
cv_skills, cv_languages, cv_certifications, cv_training and cv_field_sources (all cascade from cv_versions).
This replaces "sections are free text" above. Older versions are converted on read only and have no table rows.
Confidence values are fixed per parsing rule, not measured accuracy. CLAMSCAN_DB optionally sets the signature path.
Parsing runs in a worker thread (15 s, 256 MB heap; buffers outside the heap are not capped).
Backups keep deleted files until rotated.
Not yet: revoking application approvals (needs applications; plan: trigger on new cv_versions rows).
