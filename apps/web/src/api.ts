let csrf = '';
const MESSAGES: Record<string, string> = {
  BAD_CREDENTIALS: 'Email or password is incorrect.', EMAIL_TAKEN: 'An account with this email already exists. Sign in instead.',
  RATE_LIMITED: 'Too many attempts. Wait 15 minutes, then try again.', INVALID_INPUT: 'Check the form and try again.',
  UNSUPPORTED_FILE: 'Upload a PDF or DOCX file without macros.', DUPLICATE_FILE: 'You have already uploaded this file.',
  TOO_LARGE: 'The file is larger than 5 MB.', SCANNER_UNAVAILABLE: 'Uploads are off because virus scanning is not available.',
  MALWARE_DETECTED: 'The file was rejected by the virus scan.', UNREADABLE_FILE: 'The file could not be read.',
  VERSION_CONFLICT: 'A newer version exists. Reload before saving.', MISSING_REQUIRED: 'Add a name and email, save, then approve.',
  UNCONFIRMED_FIELDS: 'Tick every extracted field after checking it, then approve.',
  UNAUTHENTICATED: 'Your session ended. Sign in again.',
};
export class ApiError extends Error { constructor(public code: string) { super(MESSAGES[code] ?? 'Something went wrong. Try again.'); } }
export async function api<T = any>(path: string, method = 'GET', body?: object, file?: File): Promise<T> {
  let res: Response;
  try {
    res = await fetch('/api' + path, { method, headers: { 'content-type': file ? 'application/octet-stream' : 'application/json', 'x-csrf-token': csrf,
        ...(file && { 'x-file-name': encodeURIComponent(file.name) }) },
      body: file ?? (body && JSON.stringify(body)) });
  } catch { throw new ApiError('NETWORK'); }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error ?? 'INTERNAL');
  if (path === '/auth/me') csrf = data.csrf;
  return data;
}
