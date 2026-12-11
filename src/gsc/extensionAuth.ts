// Sign-in inside the Chrome extension: extensions may not load Google's sign-in script, so the OAuth window is
// opened with chrome.identity. The user can pick any Google account, not only the one of the Chrome profile.
declare const chrome: {
  identity: {
    getRedirectURL: () => string;
    launchWebAuthFlow: (d: { url: string; interactive: boolean }) => Promise<string | undefined>;
  };
};

export function authUrl(clientId: string, scope: string, redirect: string, state: string): string {
  const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: 'token', scope, state, prompt: 'select_account' });
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + q;
}

/** Reads the token from the address Google redirects back to. */
export function readRedirect(url: string, state: string): { value: string; seconds: number } {
  const p = new URLSearchParams(new URL(url).hash.slice(1));
  const error = p.get('error');
  if (error) throw new Error(error);
  const value = p.get('access_token');
  if (!value || p.get('state') !== state) throw new Error('Google returned no usable token');
  return { value, seconds: Number(p.get('expires_in')) || 3600 };
}

export async function extensionSignIn(clientId: string, scope: string): Promise<{ value: string; seconds: number }> {
  const redirect = chrome.identity.getRedirectURL();
  const state = crypto.randomUUID();
  let back: string | undefined;
  try {
    back = await chrome.identity.launchWebAuthFlow({ url: authUrl(clientId, scope, redirect, state), interactive: true });
  } catch (e) {
    // also what happens when the window shows "redirect_uri_mismatch" and gets closed
    throw new Error(`Sign-in was not completed (${e instanceof Error ? e.message : e}). If Google reported redirect_uri_mismatch, add ${redirect} to the OAuth client.`);
  }
  if (!back) throw new Error('Sign-in was not completed');
  return readRedirect(back, state);
}
