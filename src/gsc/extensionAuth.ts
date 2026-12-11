// Sign-in inside the Chrome extension: Chrome itself holds and renews the token (OAuth client of type
// "Chrome Extension", declared in the manifest). The account is the one connected to the Chrome profile.
declare const chrome: {
  identity: {
    getAuthToken: (d: { interactive: boolean }) => Promise<{ token?: string }>;
    removeCachedAuthToken: (d: { token: string }) => Promise<void>;
    clearAllCachedAuthTokens: () => Promise<void>;
  };
};

/** With `interactive` Chrome may show Google's consent window; without it, it only returns what it already has. */
export async function chromeToken(interactive: boolean): Promise<string> {
  const { token } = await chrome.identity.getAuthToken({ interactive });
  if (!token) throw new Error('Chrome returned no token');
  return token;
}

export const forgetChromeToken = (token: string) => chrome.identity.removeCachedAuthToken({ token });

/** Forgets every token and the chosen account, so the next sign-in asks again. */
export const forgetChromeAccount = () => chrome.identity.clearAllCachedAuthTokens();
