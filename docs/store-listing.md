# Chrome Web Store texts

## Store listing

**Name**

Organic vs GenAI for Google Search Console™

**Short description** (taken from `extension/manifest.json`)

Multi-property dashboard of Web and generative AI clicks, impressions and CTR from Search Console. Unofficial. Runs in your browser.

**Category**

Developer Tools

**Detailed description**

```
A dashboard in its own tab that shows how much of your Google Search traffic comes from generative AI features, for one Search Console property or several at once.

WHAT YOU SEE
• Totals for Web and generative AI, the difference between them, and the AI share of clicks.
• Daily charts of clicks, impressions and CTR, with one vertical line that shows the values of a day in all three.
• Moving average over 7 or 28 days, or the daily values.
• A table of the URLs behind the charts. Pick the metrics and sources, including the GenAI share, see the change against the compared period, and sort by any column. When you compare domains, path levels or sections, a tab for each shows its own URLs.

WHAT YOU CAN COMPARE
• Properties: add them up or put them side by side.
• Parts of a site: path levels, whole sections or single pages.
• Time: with the previous period or year over year. Year over year becomes available once generative AI data is a year old.
Each compared item, up to eight, gets its own line in the charts and its own row on the cards.

FILTERS AND EXPORT
• Periods of 7 days, 1, 3, 6, 12 or 16 months, or all data. A longer period becomes available once there is data for it.
• URL filter: begins with, contains, does not contain, is exactly, matches regex, doesn't match regex. A cross in the field clears it.
• A strip above the charts and the table names everything that decides the numbers: period and its dates, search type, domains, path level, picked pages or sections and the URL filter. In a comparison each item has the colour of its line. Items can be removed with a cross, and "Clear all" resets the filters.
• Search type: Web, Web multimodal or Discover.
• CSV export of the current view, by URL or by URL and day.

HOW TO START
1. Click the extension's icon.
2. Click "Sign in with Google" and allow read-only access to Search Console.
3. Pick a property.
If you sign in with an account other than the one of your Chrome profile, the sign-in lasts about an hour.

GOOD TO KNOW
• Web already includes generative AI. Do not add the two numbers.
• Generative AI data starts on May 18, 2026. The newest three days are not final and are left out.
• Queries are not available for generative AI data, and the dashboard has no country or device breakdown.
• With a URL, path or page filter, numbers are summed from page data and can differ from the property totals. For very large properties Google returns only part of the pages, and the dashboard says so.
• The generative AI data is requested with a Search Console API setting that Google's API reference does not describe yet, so it can change without notice.

HOW IT DIFFERS FROM "WEB VS. AI COMPARE"
Web vs. AI Compare, by the same developer, adds a comparison panel inside the Search Console performance report of the property you have open. Organic vs GenAI is a separate dashboard with its own sign-in, built to look at several properties and parts of a site together.

PRIVACY
The data is processed and cached in your browser. The developer receives none of it. There is no server, no analytics and no advertising.

SOURCE CODE
Open source under the MIT license: https://github.com/e-orlov/gsc-comparator-web-genai-v2

This extension is unofficial. It is not affiliated with or endorsed by Google. Google Search Console is a trademark of Google LLC. Use of this trademark is subject to Google Permissions.
```

## Images

All in [store-images](store-images). The data in the screenshots is made up.

| Field in the dashboard | File |
|---|---|
| Store icon | `icon-128.png` |
| Screenshot 1 | `screenshot-1-overview.png`: totals and daily charts, with a URL filter in the strip of applied settings |
| Screenshot 2 | `screenshot-2-domains.png`: three properties compared on the cards |
| Screenshot 3 | `screenshot-3-hover.png`: values of one day with the dots on the lines |
| Screenshot 4 | `screenshot-4-sections.png`: three sections of a site compared |
| Screenshot 5 | `screenshot-5-table.png`: the table of URLs of three compared properties, with the GenAI share |
| Small promo tile | `promo-small-440x280.png` |
| Marquee promo tile | `promo-marquee-1400x560.png` |

The screenshots are 1280x800. The folder `640x400` holds the same five in the smaller size the store also accepts. Upload one size, not both: there is room for five screenshots.

## Privacy tab

**Single purpose description**

```
This extension has one purpose: to show the Web and generative AI performance data of the user's own Google Search Console properties as a dashboard, with comparisons, filters, a table of URLs and a CSV export.
```

**Justification for "identity"**

```
Used to sign the user in with Google and obtain a token with read-only access to Search Console (webmasters.readonly), through chrome.identity. The extension requests no host permissions and runs on no website.
```

**Remote code**

```
No. All JavaScript and CSS is inside the package.
```

**Data usage: what to tick**

- Authentication information: the access token that Google issues for Search Console.
- Website content: the property list and the performance data (clicks, impressions, dates, page URLs) read from Search Console.

Leave the other data types unticked. Tick all three certifications.

**Privacy policy URL**

https://github.com/e-orlov/gsc-comparator-web-genai-v2/blob/main/PRIVACY.md

**Homepage URL**

https://github.com/e-orlov/gsc-comparator-web-genai-v2

## Test instructions for the review

```
The dashboard can be checked without any Search Console data: open chrome-extension://<item ID>/index.html?demo=1 (the ID is shown in chrome://extensions). It shows made-up demo data, and all filters, comparisons, the table of URLs (under the charts) and the CSV export work.

With real data: click the extension's icon, then "Sign in with Google", and use a Google account that has access to a Search Console property with generative AI data.
```
