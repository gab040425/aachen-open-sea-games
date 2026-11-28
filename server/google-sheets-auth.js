import { JWT } from 'google-auth-library';

const READONLY_SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const TOKEN_TIMEOUT_MS = 8_000;

export function readSheetsConfig(env) {
  const sheetId = env.GOOGLE_SHEET_ID?.trim();
  const email = env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const key = env.GOOGLE_PRIVATE_KEY?.trim().replace(/\\r\\n|\\n|\r\n/g, '\n');
  if (!sheetId || !email || !key) return undefined;
  return { sheetId, email, key };
}

export async function authorizeSheets({ email, key }, Client = JWT) {
  const client = new Client({
    email, key, scopes: [READONLY_SCOPE],
    transporterOptions: { signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS) },
  });
  const credentials = await client.authorize();
  if (!credentials.access_token) throw new Error('Missing Google access token');
  return credentials.access_token;
}
