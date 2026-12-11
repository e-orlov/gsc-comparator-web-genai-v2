// Google sign-in: Google Identity Services on the web, Chrome's own token handling in the extension build.
// The build mode is a constant, so each bundle contains only its own way.
import { chromeToken, forgetChromeAccount, forgetChromeToken } from './extensionAuth';

declare global {
  interface Window {
    google?: any;
  }
}

const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string; // web version only
const EXTENSION = import.meta.env.MODE === 'extension';
const CHROME_TOKEN_SECONDS = 55 * 60; // Google's access tokens live one hour

// The token is kept in sessionStorage: it survives a page reload, disappears when the tab is
// closed and is useless after about an hour (Google's own expiry).
const STORE_KEY = 'gsc_access_token';
// set by "Sign out": without it Chrome would sign the profile's account in again on the next start
const OUT_KEY = 'gsc_signed_out';
type Token = { value: string; exp: number };

function readStored(): Token | null {
  try {
    const t = JSON.parse(sessionStorage.getItem(STORE_KEY) ?? 'null') as Token | null;
    return t && t.exp > Date.now() ? t : null;
  } catch {
    return null;
  }
}

let token: Token | null = readStored();

function saveToken(t: Token) {
  token = t;
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify(t));
  } catch {
    /* storage blocked: the token then stays in memory only */
  }
}

export class AuthError extends Error {}

// whether a stored token is still valid; for the extension see also restoreSession()
export const isSignedIn = () => !!token && token.exp > Date.now();

function loadGsi(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new AuthError('Could not load Google sign-in script'));
    document.head.appendChild(s);
  });
}

const keep = (value: string, seconds: number) => saveToken({ value, exp: Date.now() + (seconds - 60) * 1000 });

/** Must be called from a click handler so the popup is not blocked. */
export async function signIn(): Promise<void> {
  if (import.meta.env.MODE === 'extension') {
    const value = await chromeToken(true).catch((e) => {
      throw new AuthError(`Sign-in was not completed: ${e instanceof Error ? e.message : e}`);
    });
    // Keep it: when the chosen account is not the one of the Chrome profile, Chrome hands the token out
    // only this once and a later silent request fails, which would ask to sign in again and again.
    keep(value, CHROME_TOKEN_SECONDS);
  } else await webSignIn();
  localStorage.removeItem(OUT_KEY);
}

export async function signOut(): Promise<void> {
  localStorage.setItem(OUT_KEY, '1');
  dropStored();
  if (EXTENSION) await forgetChromeAccount();
}

/** True when the user can start without clicking "Sign in": a token from earlier is still there. */
export async function restoreSession(): Promise<boolean> {
  if (localStorage.getItem(OUT_KEY)) return false;
  if (isSignedIn()) return true;
  if (!EXTENSION) return false;
  return chromeToken(false).then(() => true, () => false);
}

async function webSignIn(): Promise<void> {
  if (!CLIENT_ID) throw new AuthError('VITE_GOOGLE_CLIENT_ID is not set');
  await loadGsi();
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      callback: (r: any) => {
        if (r.error) return reject(new AuthError(r.error_description || r.error));
        keep(r.access_token, Number(r.expires_in));
        resolve();
      },
      error_callback: (e: any) => reject(new AuthError(e?.type || 'Sign-in failed')),
    });
    // after signing out, let the user pick the account again
    client.requestAccessToken({ prompt: localStorage.getItem(OUT_KEY) ? 'select_account' : '' });
  });
}

const EXPIRED = 'Session expired — sign in again';

export async function getToken(): Promise<string> {
  // first the token of the account the user chose, then whatever Chrome can renew without asking
  if (token && token.exp > Date.now()) return token.value;
  dropStored();
  if (EXTENSION) {
    return chromeToken(false).catch(() => {
      throw new AuthError(EXPIRED);
    });
  }
  throw new AuthError(EXPIRED);
}

/** Google refused a token: forget it, so the next request gets a new one (extension) or asks to sign in (web). */
export async function dropToken(value: string): Promise<void> {
  dropStored();
  if (EXTENSION) await forgetChromeToken(value);
}

function dropStored() {
  token = null;
  sessionStorage.removeItem(STORE_KEY);
}
