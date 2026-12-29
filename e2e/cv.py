# Needs API (with DOCUMENT_KEY) and web dev server, and /tmp/shots/sample.docx from npm test.
import time
from playwright.sync_api import sync_playwright, expect
with sync_playwright() as p:
    b = p.chromium.launch(); page = b.new_page(viewport={'width': 375, 'height': 800}); base = 'http://localhost:5173/'
    page.goto(base + '#register')
    page.fill('[name=email]', f'cv{int(time.time())}@example.test'); page.fill('[name=password]', 'test-password-123'); page.click('form button')
    page.click('text=Manage CV')
    page.set_input_files('input[type=file]', '/tmp/shots/sample.docx')
    expect(page.get_by_text('Version 1: draft')).to_be_visible()
    page.screenshot(path='/tmp/shots/review.png')
    for box in page.get_by_role('checkbox').all(): box.check()
    page.click('text=Approve version 1'); expect(page.get_by_text('Version 1: approved')).to_be_visible()
    page.fill('[name=summary]', 'Edited'); page.click('text=Save as new version')
    expect(page.get_by_text('Version 2: draft')).to_be_visible()
    with page.expect_download() as d: page.get_by_role('link', name='Download PDF').first.click()
    assert open(d.value.path(), 'rb').read(5) == b'%PDF-'
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    print('CV E2E PASS'); b.close()
