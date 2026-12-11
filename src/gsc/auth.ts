// Google sign-in: Google Identity Services on the web, Chrome's own token handling in the extension build.
// The build mode is a constant, so each bundle contains only its own way.
import { chromeToken, forgetChromeToken } from './extensionAuth';

declare global {
  interface Window {
    google?: any;
  }
}

const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string; // web version only
const EXTENSION = import.meta.env.MODE === 'extension';

// The token is kept in sessionStorage: it survives a page reload, disappears when the tab is
// closed and is useless after about an hour (Google's own expiry).
const STORE_KEY = 'gsc_access_token';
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

// web version: whether a stored token is still valid. In the extension see restoreSession().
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
    await chromeToken(true).catch((e) => {
      throw new AuthError(`Sign-in was not completed: ${e instanceof Error ? e.message : e}`);
    });
  } else await webSignIn();
}

/** True when the user can start without clicking "Sign in": a token from earlier is still there. */
export async function restoreSession(): Promise<boolean> {
  if (!EXTENSION) return isSignedIn();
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
    client.requestAccessToken({ prompt: '' });
  });
}

const EXPIRED = 'Session expired — sign in again';

export async function getToken(): Promise<string> {
  if (EXTENSION) {
    return chromeToken(false).catch(() => {
      throw new AuthError(EXPIRED);
    });
  }
  if (!token || token.exp <= Date.now()) {
    dropStored();
    throw new AuthError(EXPIRED);
  }
  return token.value;
}

/** Google refused a token: forget it, so the next request gets a new one (extension) or asks to sign in (web). */
export async function dropToken(value: string): Promise<void> {
  if (EXTENSION) await forgetChromeToken(value);
  else dropStored();
}

function dropStored() {
  token = null;
  sessionStorage.removeItem(STORE_KEY);
}
