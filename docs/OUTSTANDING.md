# Outstanding: ClamAV production test (not done)
Official signatures could not be downloaded in the build environment. In a real environment:
1. Run `freshclam` and confirm it succeeds; schedule it.
2. Create the standard EICAR test file (from eicar.org) and run `clamscan` on it: it must report FOUND.
3. Set CLAMSCAN_PATH (leave CLAMSCAN_DB unset). Upload a test PDF containing EICAR as an attachment and a clean CV.
4. Record versions, signature date and results here.

# Outstanding: live connector test
Connectors have only run against fixtures written from the vendor documentation.
