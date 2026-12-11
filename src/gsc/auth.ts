// Google token flow: Google Identity Services on the web, chrome.identity in the extension build.
import { extensionSignIn } from './extensionAuth';

declare global {
  interface Window {
    google?: any;
  }
}

const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string;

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
  if (!CLIENT_ID) throw new AuthError('VITE_GOOGLE_CLIENT_ID is not set');
  // decided at build time, so the extension bundle does not even contain the web sign-in script
  if (import.meta.env.MODE === 'extension') {
    const t = await extensionSignIn(CLIENT_ID, SCOPE).catch((e) => {
      throw new AuthError(e instanceof Error ? e.message : String(e));
    });
    keep(t.value, t.seconds);
  } else await webSignIn();
}

async function webSignIn(): Promise<void> {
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

export function getToken(): string {
  if (!token || token.exp <= Date.now()) {
    token = null;
    sessionStorage.removeItem(STORE_KEY);
    throw new AuthError('Session expired — sign in again');
  }
  return token.value;
}
