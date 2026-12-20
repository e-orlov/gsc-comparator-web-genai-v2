# Organic vs GenAI for Google Search Console™

An unofficial dashboard that compares Web (organic) and generative AI performance from Google Search Console: clicks, impressions and CTR, for one property or several. It runs as a Chrome extension or as a local web page. There is no server of its own.

The screenshot shows made-up demo data.

![Filters on the left, the applied filter as a chip on top; totals, daily charts and the table of URLs on the right](docs/images/dashboard.png)

## What it does

- Totals and daily charts for **Web**, **GenAI** and **Web − GenAI**: clicks, impressions and CTR. A fourth chart shows the **GenAI share** (GenAI divided by Web) over time, with a button to switch between clicks and impressions.
- Periods of 7 days, 1, 3, 6, 12 or 16 months, or all data since generative AI data starts (2026-05-18). A month-based period becomes selectable once that data covers it.
- Moving average over 1, 7 or 28 days; 1 day shows the daily values. The 7-day period always shows daily values.
- Comparison with the previous period (PoP) or year over year (YoY), drawn on the charts. YoY becomes selectable once generative AI data is a year old.
- Several properties, path levels, pages or whole sections: add them up, compare them side by side, or look at one only.
- Clicks per URL: keep only URLs that get at least one click a day, a week or a month on average over the chosen period. With a comparison, a URL also stays if it reaches the rate in the compared period, so pages that fell to nothing remain visible.
- URL filter: begins with, contains, does not contain, is exactly, matches regex, doesn't match regex. A cross in the field clears it, and a broken regex is flagged.
- A strip above the charts and the table lists everything that decides the numbers: period with its dates (and the dates it is compared with), search type, every domain, path level, picked page or section and the URL filter. Each item is named, so a comparison shows what is compared with what, with the mark of its line. Up to four pages, sections, path levels or domains can be compared: a colour always stands for the source (blue Web, orange GenAI, grey Web − GenAI) and the compared items are shades of it. Items that can be removed have a cross; "Clear all" resets the filters and leaves period and comparison alone.
- One vertical line through all four charts with the values of that day.
- A straight trend line (least squares) through every line of the current period, thin and dash-dotted in the colour of its line. The "Trend" switch in any chart legend turns them on or off in all charts, and your choice is remembered.
- Comparing several pages, sections, levels or domains starts with one source (Web) and no trend lines, because three sources of four lines with trends and a previous period are up to 36 lines. The legend switches bring the other sources and the trends back, and the choice is remembered apart from the one for a single line. On the clicks and impressions charts a "Log scale" switch keeps small lines visible next to big ones.
- Ratios (CTR and GenAI share) are drawn as a pale dotted line on days with fewer than 20 impressions or 5 clicks behind them, because one more click would move the percentage a lot. A note under the chart says so, and so it does when there is no GenAI at all. Axes with small numbers count in whole numbers.
- A flow chart from the domain through four levels of path (Sankey): every node is a path prefix, sorted by size, with the biggest ones per level shown and the rest as "other". Switch it between clicks and impressions. A slider fades from Web − GenAI (left) to GenAI (right) on one shared layout, and both are visible in the middle. It follows the period, the URL filter and picked pages or sections.
- A table of the URLs behind the charts. You choose the metrics (clicks, impressions, CTR) and the sources (Web, GenAI, Web − GenAI, GenAI share), the share of each URL in the clicks or impressions, either of all pages of the domain ("of all") or of the rows left after your filters ("of filter", available while a filter is applied), and the change against the compared period. Sort by any column, move through pages of 10, 25 or 50 rows, and switch between compared domains, path levels or sections with tabs. Your choice is remembered.
- CSV export by URL, or by URL and day.

## Reading the numbers

- Web already includes generative AI. **Do not add the two numbers.** `Web − GenAI` is the Web figure with the AI figure subtracted.
- Without a URL, level or page filter, totals and charts use the property totals, as Search Console shows them. With a filter they are summed from page data, which can differ from the property totals.
- The table of URLs always uses page data, so its rows may not add up to the cards.
- For very large properties the API returns only part of the page rows (at most 5,000 generative AI rows per day). The dashboard shows a warning then.
- The newest three days are not final and are left out. Dates are Pacific time.
- Queries are not available for generative AI data.

## Requirements

- Chrome 120 or newer on a desktop computer.
- A Google account with access to a Search Console property that has generative AI data.
- Node.js to build it.

## Build

The tool signs you in with an OAuth client of your own Google Cloud project. Enable the Search Console API there, copy `.env.example` to `.env.local` and run `npm install`.

### As a Chrome extension

1. In Google Cloud, create an OAuth client of type **Chrome Extension** for the extension's ID.
2. Put its client ID into `VITE_EXTENSION_CLIENT_ID` in `.env.local`.
3. `npm run build:extension`
4. In `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select `dist-extension`.
5. Click the extension's icon, then **Sign in with Google**.

If you sign in with the Google account of the Chrome profile, Chrome keeps the access fresh. With another account the sign-in lasts about an hour and has to be repeated in a new tab.

While the OAuth app is in testing mode, only the test users listed in it can sign in.

### As a local web page

1. In Google Cloud, create an OAuth client of type **Web application** with the authorized JavaScript origin `http://localhost:5173`.
2. Put its client ID into `VITE_GOOGLE_CLIENT_ID` in `.env.local`.
3. `npm start`, then open http://localhost:5173

http://localhost:5173/?demo=1 shows the demo data without signing in.

## Maintenance

The generative AI data is requested from the Search Console API with `scope: "generativeAi"`. Google's API reference does not describe this parameter, so it can change without notice. The requests live in `src/gsc/api.ts` and `src/gsc/loader.ts`.

| Folder or file | Content |
|---|---|
| `src/gsc` | Sign-in, API requests, cache |
| `src/model` | Rows, filters, totals, rows of the URL table |
| `src/charts` | Cards, charts, legend |
| `src/UrlTable.tsx` | Table of URLs |
| `src/App.tsx` | Filters and page |
| `extension` | Manifest, icons and the toolbar button of the extension |

## Privacy

See the [privacy policy](PRIVACY.md).

## License

[MIT](LICENSE)

Google Search Console is a trademark of Google LLC. Use of this trademark is subject to Google Permissions. This tool is not affiliated with or endorsed by Google.
