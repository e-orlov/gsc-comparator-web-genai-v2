# Privacy policy: Organic vs GenAI for Google Search Console™

Last updated: December 14, 2026

This policy covers the Chrome extension "Organic vs GenAI for Google Search Console™" and the same dashboard run locally from this repository. The tool is unofficial and is not affiliated with or endorsed by Google.

## What the tool handles

When you sign in with Google, you grant read-only access to Search Console (`https://www.googleapis.com/auth/webmasters.readonly`). With that access the tool handles:

- the list of Search Console properties your account can see;
- their performance data: clicks, impressions, dates and page URLs, for Web and for generative AI features;
- the access token that Google issues.

It does not see your password, your name or your email address. It cannot change anything in Search Console.

## How it is used

The data is used only to show the dashboard and to create a CSV file when you export one.

## Where it goes

The data is processed in your browser. Search Console data is requested from `www.googleapis.com` over HTTPS, with your access token. Google handles the sign-in: in the extension through Chrome, in the local web page through a script loaded from `accounts.google.com`.

The developer receives no data. There is no server, no analytics and no advertising. Data is not sold, not transferred to third parties and not used to determine creditworthiness or for lending. No person other than you reads it.

## What is stored in your browser

| What | How long |
|---|---|
| Loaded performance data, kept so that it is not requested again | until you sign out or remove the extension |
| Your settings, including the names of the selected properties | until you remove the extension or clear the data of the page |
| The access token | until you close the tab; Google's tokens expire after about an hour |

If you sign in with the account of your Chrome profile, Chrome itself also keeps the access and renews it until you sign out.

A CSV file is saved to your downloads folder only when you export it. It stays there until you delete it.

## Removing your data

"Sign out" removes the access token and the cached Search Console data from your browser. Your settings stay. To remove everything the extension stored, remove it in `chrome://extensions`. You can withdraw the access to your Google account at any time at https://myaccount.google.com/permissions.

## Limited use

The use of information received from Google APIs adheres to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including the Limited Use requirements, and to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy).

## Changes and contact

Changes to this policy are published at this address with a new date. For questions, open an issue at https://github.com/e-orlov/gsc-comparator-web-genai-v2/issues
