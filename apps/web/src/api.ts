let csrf = '';
const MESSAGES: Record<string, string> = {
  BAD_CREDENTIALS: 'Email or password is incorrect.', EMAIL_TAKEN: 'An account with this email already exists. Sign in instead.',
  RATE_LIMITED: 'Too many attempts. Wait 15 minutes, then try again.', INVALID_INPUT: 'Check the form and try again.',
  UNAUTHENTICATED: 'Your session ended. Sign in again.',
};
export class ApiError extends Error { constructor(public code: string) { super(MESSAGES[code] ?? 'Something went wrong. Try again.'); } }
export async function api<T = any>(path: string, method = 'GET', body?: object): Promise<T> {
  let res: Response;
  try {
    res = await fetch('/api' + path, { method, headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
      body: body && JSON.stringify(body) });
  } catch { throw new ApiError('NETWORK'); }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error ?? 'INTERNAL');
  if (path === '/auth/me') csrf = data.csrf;
  return data;
}
