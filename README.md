# San Jose Downtown Events RSS Feed

An automated RSS 2.0 feed for upcoming Downtown San Jose events, powered by Vibemap's search API and updated on a schedule via GitHub Actions.

- **Feed URL (Raw XML):** `https://raw.githubusercontent.com/kevinung/sj-events-rss/main/rss.xml`
- **Source Page:** [Downtown San Jose Events](https://sjdowntown.com/dtsj-events/)

---

## How It Gets the Feed from Vibemap

### 1. Direct Search API Instead of Page Scraping
Rather than scraping HTML from `sjdowntown.com` or relying on browser-rendered widgets, `build-rss.mjs` queries Vibemap's search endpoint directly:

```text
https://api.vibemap.com/v0.3/search/events?boundary=downtown-san-jose&list=events-downtown-san-jose&page=1&page_size=50&is_approved=true
```

Key query parameters:
- `boundary=downtown-san-jose` & `list=events-downtown-san-jose`: Scopes results to Downtown San Jose's curated event set.
- `page=1` & `page_size=50`: Pulls a batch of 50 records per run so filtering out past events still leaves up to 20 upcoming items.
- `is_approved=true`: Returns only approved public events.

### 2. Request Headers & Timeouts
The script uses Node.js's built-in `fetch` with an `AbortController` timeout (10 seconds) and sends browser-like headers (`User-Agent`, `Accept`, `Referer: https://sjdowntown.com/`, and `Origin: https://sjdowntown.com`) so the request matches expected web client traffic without needing external npm packages or lock files.

### 3. Parsing GeoJSON Features
Vibemap responds with a GeoJSON `FeatureCollection` rather than a flat list of event objects. Individual events live in `data.results.features`, with event metadata inside each feature's `properties` object.

`build-rss.mjs` normalizes inconsistent field names across single and recurring events:
- **Title:** `title` or `name`
- **Link:** `website`, `url`, a slug-based URL (`https://sjdowntown.com/event/<slug>`), or `https://sjdowntown.com/dtsj-events/` as a fallback
- **GUID:** feature `id`, event `id`, or the resolved link
- **Dates:** checks `end_date`, `endDate`, `start_date`, `startDate`, and `date` to filter out past events (`endDate < now`) while keeping in-progress or multi-day events, and formats start dates in `America/Los_Angeles` time
- **Location:** combines venue name and address (when present)

### 4. Building Safe RSS XML
Each item's description places the formatted date above the location and event description, separated by `<br>` tags with surrounding spaces. Text inside `<![CDATA[...]]>` blocks escapes `]]>` sequences, and XML text nodes escape `&`, `<`, `>`, `"`, and `'` so feed readers like Feedly parse `rss.xml` reliably.

---

## Automation & Architecture

Why GitHub Actions + a committed `rss.xml` file instead of a live serverless webhook:
- **Avoids per-poll limits:** RSS readers poll feeds repeatedly; serving a static `rss.xml` from GitHub avoids burning serverless invocation or credit quotas on every reader check.
- **Zero runtime dependencies:** `build-rss.mjs` uses standard Node.js 20 APIs (`node:fs/promises`, `fetch`, `AbortController`).

### Workflow Schedule
`.github/workflows/update-events-rss.yml` runs on a cron schedule (every 24 hours at `00:15 UTC`) and supports manual triggers via `workflow_dispatch`:
- Checks out the repository and sets up Node.js 20.
- Runs `node build-rss.mjs` to regenerate `rss.xml`.
- Commits and pushes `rss.xml` back to `main` only when the file contents change.

---

## Subscribing & Manual Runs

1. **Subscribe in an RSS reader:** Add `https://raw.githubusercontent.com/kevinung/sj-events-rss/main/rss.xml`.
2. **Trigger a manual update:** Open the **Actions** tab in GitHub, select **Update San Jose Downtown Events RSS**, and click **Run workflow**.
3. **Run locally:**
   ```bash
   node build-rss.mjs
   ```
