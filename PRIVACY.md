# Privacy policy: Organic vs GenAI for Google Search Console™

Last updated: December 11, 2026

This policy covers the Chrome extension "Organic vs GenAI for Google Search Console™" and the same page run locally from this repository. The tool is unofficial and is not affiliated with or endorsed by Google.

## What the tool handles

When you sign in with Google, you grant read-only access to Search Console (`https://www.googleapis.com/auth/webmasters.readonly`). With that access the tool handles:

- the list of Search Console properties your account can see;
- their performance data: clicks, impressions, dates and page URLs, for Web and for generative AI features;
- the access token Google issues.

It does not see your password. It cannot change anything in Search Console.

## How it is used

The data is used only to draw the dashboard and to create a CSV file when you choose to export one.

## Where it goes

Everything is processed in your browser. Sign-in is handled by Google (in the extension through Chrome, in the local web page through `accounts.google.com`). Search Console data is read from `www.googleapis.com`, over HTTPS.

The developer receives no data. There is no server, no analytics and no advertising. Data is not sold, shared with third parties or used to determine creditworthiness or for lending.

## What is stored in your browser

- Loaded performance data, as a cache, so that it does not have to be requested again.
- Your filter settings, including the selected properties.
- The access token, until you close the tab. It expires after about an hour. In the extension Chrome may also keep and renew it for the account of the Chrome profile.

A CSV file is saved to your downloads folder only when you export it.

## Removing your data

"Sign out" removes the access token and the cached Search Console data from your browser. Remove the extension in `chrome://extensions` and Chrome deletes what it stored. You can withdraw the Google access at any time at https://myaccount.google.com/permissions.

## Limited use

The use of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements.

## Changes and contact

Changes to this policy are published at this address with a new date. For questions, open an issue at https://github.com/e-orlov/gsc-comparator-web-genai-v2/issues
