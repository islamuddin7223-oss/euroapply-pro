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
