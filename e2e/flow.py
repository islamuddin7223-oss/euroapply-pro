# Needs the API and web dev server running. Creates a test account.
import time
from playwright.sync_api import sync_playwright, expect
with sync_playwright() as p:
    b = p.chromium.launch(); page = b.new_page(); base = 'http://localhost:5173/'
    page.goto(base + '#register')
    page.fill('[name=email]', f'e2e{int(time.time())}@example.test'); page.fill('[name=password]', 'test-password-123')
    page.click('form button')
    expect(page.get_by_role('link', name='Create profile')).to_be_visible()
    page.click('text=Create profile'); page.fill('[name=fullName]', 'Test Person'); page.click('text=Save profile')
    expect(page.get_by_text('Profile saved.')).to_be_visible()
    page.reload(); expect(page.locator('[name=fullName]')).to_have_value('Test Person')
    page.fill('[name=fullName]', 'Test Edited'); page.click('text=Save profile')
    expect(page.get_by_text('Profile saved.')).to_be_visible()
    for w in (1280, 768, 375):
        page.set_viewport_size({'width': w, 'height': 800})
        for h in ('', 'dashboard', 'profile'):
            page.goto(base + '#' + h); page.wait_for_load_state('networkidle')
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (w, h)
    page.goto(base + '#dashboard'); expect(page.get_by_text('Welcome, Test Edited')).to_be_visible()
    page.screenshot(path='/tmp/mobile.png')
    page.click('text=Sign out'); expect(page.get_by_text('You are signed out.')).to_be_visible()
    page.goto(base + '#profile'); expect(page.get_by_role('heading', name='Sign in')).to_be_visible()
    page.fill('[name=email]', 'nobody@example.test'); page.fill('[name=password]', 'wrong-password-123'); page.click('form button')
    expect(page.get_by_role('alert')).to_have_text('Email or password is incorrect.')
    print('E2E PASS'); b.close()
