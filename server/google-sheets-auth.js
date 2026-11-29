import { JWT } from 'google-auth-library';
import { createPrivateKey } from 'node:crypto';

const READONLY_SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const TOKEN_TIMEOUT_MS = 8_000;
const TOKEN_STATUSES = new Set([400, 401, 403, 408, 429, 500, 502, 503, 504]);
const NETWORK_CODES = new Set([
  'ENOTFOUND', 'EAI_AGAIN', 'ECONNRESET', 'ECONNREFUSED', 'EPIPE',
  'ENETUNREACH', 'EHOSTUNREACH', 'ERR_TLS_CERT_ALTNAME_INVALID',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'SELF_SIGNED_CERT_IN_CHAIN',
]);
const TIMEOUT_CODES = new Set(['ETIMEDOUT', 'ESOCKETTIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT']);

class SheetsAuthError extends Error {
  constructor(category, status = null) {
    super('Google authentication failed');
    this.diagnostic = Object.freeze({ category, status });
  }
}

export function sheetsAuthDiagnostic(error) {
  return error instanceof SheetsAuthError ? error.diagnostic : { category: 'unknown', status: null };
}

function classifyTokenError(error, signal) {
  const response = error?.response;
  const status = TOKEN_STATUSES.has(response?.status) ? response.status : null;
  const codes = [error?.code, error?.cause?.code, error?.error?.code];
  const oauthCode = response?.data?.error;
  // Compare known Google descriptions internally and emit only fixed labels.
  const description = typeof response?.data?.error_description === 'string'
    ? response.data.error_description.trim().toLowerCase() : '';
  const diagnostic = (category) => new SheetsAuthError(category, status);

  if (signal.aborted || status === 408 || status === 504 || error?.name === 'TimeoutError' || codes.some((code) => TIMEOUT_CODES.has(code))) {
    return diagnostic('authentication_timeout');
  }
  if (!response && codes.some((code) => NETWORK_CODES.has(code))) return diagnostic('network_error');
  if (oauthCode === 'invalid_client' || oauthCode === 'unauthorized_client' ||
      (oauthCode === 'invalid_grant' && /^(?:not a valid email|invalid email or user id)\.?$/.test(description))) {
    return diagnostic('service_account_configuration');
  }
  if (['deleted_client', 'disabled_client', 'invalid_token'].includes(oauthCode) ||
      (oauthCode === 'invalid_grant' && /^(?:account has been deleted|account is disabled|key (?:has been deleted|is disabled|has expired))\.?$/.test(description))) {
    return diagnostic('credentials_invalid_or_revoked');
  }
  if (oauthCode === 'invalid_grant' && /^invalid jwt signature\.?$/.test(description)) {
    return diagnostic('jwt_signature_rejected');
  }
  if (oauthCode === 'invalid_grant' || oauthCode === 'invalid_request') return diagnostic('jwt_rejected');
  return diagnostic(response ? 'token_http_error' : 'unknown');
}

export function readSheetsConfig(env) {
  const sheetId = env.GOOGLE_SHEET_ID?.trim();
  const email = env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const key = env.GOOGLE_PRIVATE_KEY?.trim()
    .replace(/^(["'])([\s\S]*)\1$/, '$2')
    .replace(/\\r\\n|\\n|\r\n/g, '\n').trim();
  if (!sheetId || !email || !key) return undefined;
  return { sheetId, email, key };
}

export async function authorizeSheets({ email, key }, Client = JWT) {
  if (!/^[^\s@"']+@[^\s@"']+\.[^\s@"']+$/.test(email ?? '')) {
    throw new SheetsAuthError('service_account_configuration');
  }
  try {
    if (!/^-----BEGIN ((?:RSA )?PRIVATE KEY)-----\n[A-Za-z0-9+/=\n]+\n-----END \1-----$/.test(key) ||
        createPrivateKey(key).asymmetricKeyType !== 'rsa') throw new Error();
  } catch {
    throw new SheetsAuthError('invalid_pem');
  }

  const signal = AbortSignal.timeout(TOKEN_TIMEOUT_MS);
  try {
    const client = new Client({ email, key, scopes: [READONLY_SCOPE], transporterOptions: { signal } });
    const credentials = await client.authorize();
    if (credentials?.access_token) return credentials.access_token;
  } catch (error) {
    throw classifyTokenError(error, signal);
  }
  throw new SheetsAuthError('missing_access_token');
}
