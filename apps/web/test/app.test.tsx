// @vitest-environment jsdom
import { test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { App } from '../src/App';

test('signed-out visitor to a private page gets the sign-in form', async () => {
  vi.stubGlobal('fetch', async () => new Response('{"error":"UNAUTHENTICATED"}', { status: 401 }));
  location.hash = 'profile';
  render(<App />);
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy();
  expect(screen.queryByText('Your profile')).toBeNull();
});
