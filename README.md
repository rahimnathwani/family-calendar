# Family Calendar

A standalone, glanceable next-7-days family calendar built for a kid's tablet or kitchen display — hosted for **$0/month** on Cloudflare Workers + D1 + KV, and updated conversationally from **Claude.ai** or **Gemini** via a remote OAuth-protected MCP server.

![Family Calendar desktop/tablet view](docs/screenshot-landscape.png)

<details>
<summary>Mobile portrait view</summary>

![Family Calendar mobile view](docs/screenshot-mobile.png)

</details>

## Why Not Just Embed Google Calendar?

Work calendars have too much noise for a 10-year-old. This is a curated digital replacement for a kitchen whiteboard — showing only the four things a family actually checks every day:

- **Who's away / traveling** — high-contrast red & orange banners across the top of each day
- **School lunch status** — unmistakable *"No packed lunch"* pill when lunch is ordered/delivered
- **After-school recurring routine + single-day exceptions** — weekly classes with support for canceling or overriding a single day (with an optional muted *"Canceled"* card so nobody thinks it was forgotten)
- **Medical, dental, eye & school appointments** — clear color coding per person, plus **Skylight-style 2-color and 3-color diagonal shading** when multiple family members attend together

## Features

- **100% Free Cloudflare Hosting**: Single Worker + D1 (SQLite) + Workers KV (zero Durable Objects).
- **MCP-Only Writes with Google OAuth 2.1**: Parents update the calendar from Claude.ai or Gemini (`gemini.google.com`) using an allowlisted Google account (`ALLOWED_EMAILS`).
- **Private Read-Only URL (`/v/<VIEW_TOKEN>`)**: Zero-login viewing on a kid's iPad or wall screen, served with `noindex, nofollow`, `Referrer-Policy: no-referrer`, and `Cache-Control: no-store`. Root `/` returns `404`.
- **iPad / Tablet PWA Mode**: Add to Home Screen for full-screen display with auto-refresh every 2 minutes.
- **Travel-Friendly Timezone Switcher**: Defaults to your home timezone with a dropdown for extra timezones. Selecting a non-home timezone displays an unmissable warning banner, live time comparison, converted event times, and `+1 day` badges when evening events cross midnight.
- **Fills the Screen**: Shows 7 days starting today. On landscape screens the board zooms to the largest size that fits without scrolling. Today fills the left half in type up to 5x larger, readable from across the room, with the other six days in a 3×2 grid on the right; from 6:30 PM tomorrow takes the left half instead. When neither is on the board, each day's column width follows how much it holds.
- **Night Dark Theme**: Switches to a dark board from sunset to sunrise at home, checked every 30 seconds. Add `?theme=dark` or `?theme=light` to the view URL to force one.
- **Easy Family Customization**: Configure calendar title, family member names, lunch program name, and timezones via `wrangler.jsonc` `vars` — no code edits required.

---

## Quick Deploy (For Your Own Family)

Prerequisites: **Node.js 20+**, a free **Cloudflare** account, and a free **Google Cloud** project (for parent OAuth).

### Option 1: Guided Setup (Recommended)

```bash
git clone https://github.com/rahimnathwani/family-calendar.git
cd family-calendar
npm install
npm run setup
```

`npm run setup` walks you through:
1. Customizing your Worker name, calendar title, family display names, lunch label, and home timezone (written to your gitignored `wrangler.jsonc`).
2. Logging into Cloudflare, creating your D1 database and `OAUTH_KV` namespace, and running migrations.
3. Deploying the Worker and generating a random secret `VIEW_TOKEN`.
4. Setting Worker secrets (`VIEW_TOKEN`, `ALLOWED_EMAILS`, `PARENT1_EMAIL`, `PARENT2_EMAIL`, and Google OAuth credentials).

### Option 2: Manual Setup

<details>
<summary>Step-by-step manual Cloudflare + Google Cloud instructions</summary>

1. **Copy the example Wrangler config & install dependencies:**
   ```bash
   npm install
   cp wrangler.example.jsonc wrangler.jsonc
   ```
2. **Create D1 & KV on Cloudflare and paste the IDs into `wrangler.jsonc`:**
   ```bash
   npx wrangler login
   npx wrangler d1 create family-calendar-db
   npx wrangler kv namespace create OAUTH_KV
   ```
   Apply the schema migrations remotely:
   ```bash
   npx wrangler d1 migrations apply family-calendar-db --remote
   ```
3. **Deploy once to get your `workers.dev` URL:**
   ```bash
   npm run deploy
   ```
4. **Create a Google Cloud OAuth Web Client:**
   - Open [Google Cloud Console](https://console.cloud.google.com/).
   - Under **Google Auth Platform → Audience** (or **OAuth consent screen**), choose **External**, leave publishing status in **Testing**, and add both parents' Google emails as **Test users** (no Google app verification needed).
   - Under **Clients → Create Client → Web application**, add Authorized redirect URI:
     `https://<your-worker>.<your-subdomain>.workers.dev/callback`
5. **Set Worker secrets:**
   ```bash
   openssl rand -hex 24   # use this value for VIEW_TOKEN
   npx wrangler secret put VIEW_TOKEN
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   npx wrangler secret put ALLOWED_EMAILS   # e.g. parent1@gmail.com,parent2@gmail.com
   npx wrangler secret put PARENT1_EMAIL    # optional: labels updates by Parent 1
   npx wrangler secret put PARENT2_EMAIL    # optional: labels updates by Parent 2
   ```

</details>

---

## Customizing for Your Family

Edit `vars` in your local `wrangler.jsonc` (see [wrangler.example.jsonc](wrangler.example.jsonc)) and run `npm run deploy`:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `CALENDAR_TITLE` | `Family Calendar` | Page & PWA title |
| `CHILD_NAME` | `Rami` | Child display name (blue card + first-letter badge) |
| `PARENT1_NAME` | `Daddy` | Parent 1 display name (red card + away banner + badge) |
| `PARENT2_NAME` | `Mommy` | Parent 2 display name (orange card + away banner + badge) |
| `LUNCH_PROGRAM_NAME` | `School Foodies` | Label shown on `school_foodies` lunch pills |
| `DEFAULT_TIMEZONE` | `America/Los_Angeles` | Home IANA timezone for stored dates/times |
| `TIMEZONE_OPTIONS` | SF, Detroit, London | Optional JSON array of `{ id, label, shortLabel, cityName }` |
| `HOME_LATITUDE` / `HOME_LONGITUDE` | San Francisco, if `DEFAULT_TIMEZONE` is unchanged | Home coordinates for the automatic dark theme (sunset to sunrise). Without them, a non-default home timezone keeps the light theme |

---

## Connecting Claude.ai or Gemini

Both parents connect using the same MCP endpoint:

```text
https://<your-worker>.<your-subdomain>.workers.dev/mcp
```

- **Claude.ai:** Go to **Settings → Connectors → Add custom connector**, paste the `/mcp` URL, click **Connect**, and sign in with your allowlisted Google account.
- **Gemini (`gemini.google.com`):** Add the `/mcp` URL as an MCP app and authenticate with Google.
  - *Tip:* Gemini prioritizes its built-in Google Calendar extension on vague prompts like *"what's on the calendar today?"*. Adding one sentence in Gemini **Settings → Saved info** fixes this cleanly:
    > *"When I ask about the family calendar, after-school activities, school lunch, or when a parent is away, always use the Family Calendar MCP app — never Google Calendar."*
  - *(If you redeploy new MCP tools/descriptions later, remove and re-add the connector in Gemini so it refreshes the cached tool schema.)*

### Example Prompts
- *"What's on the family calendar this week and next?"*
- *"Add Daddy away in NYC Tuesday through Thursday, and no packed lunch on Wednesday."*
- *"Add Wushu every Tuesday and Thursday from 4:30 to 5:30 PM."*
- *"Add Family Movie Night Saturday at 6 PM for all three of us."*
- *"What is the read-only URL for the family calendar?"* (calls `get_calendar_url`)

---

## Pinning to an iPad / Tablet

1. Open your secret read-only URL (`https://<your-worker>.<your-subdomain>.workers.dev/v/<VIEW_TOKEN>`) in Safari on the tablet.
2. Tap **Share → Add to Home Screen**.
3. Launching from the Home Screen opens full-screen without browser toolbars and auto-refreshes every 2 minutes.

---

## Local Development

```bash
cp .dev.vars.example .dev.vars
npx wrangler d1 migrations apply family-calendar-db --local
# Optional sample data:
npx wrangler d1 execute family-calendar-db --local --file=scripts/seed-sample.sql
npm run dev
```

Run tests and typechecks:

```bash
npm run typecheck
npm test
```

## License

[MIT](LICENSE)
