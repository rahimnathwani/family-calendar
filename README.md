# Family Calendar

A standalone, glanceable Mon–Sun family calendar for **Rami's iPad Pro**, hosted for **$0/month** on Cloudflare Workers + D1 + KV, and updated via a **remote OAuth-protected MCP server** connected to **Claude.ai**.

## Highlights

- **Built for Rami's iPad Pro**: Clean 7-column Mon–Sun board, high-contrast color coding (**Rami** blue, **Daddy** red, **Mommy** orange), away/travel banners, `School Foodies — No packed lunch` pills, and Home Screen PWA support.
- **Travel-friendly Timezone Switcher**: Defaults to **San Francisco (PT)** with quick switching to **Detroit (ET)** or **London (UK)**. Non-SF views display a prominent warning banner, live time comparison, converted event times, and `+1 day` badges when evening SF events cross midnight.
- **MCP-Only Writes via Claude.ai**: Protected by OAuth 2.1 (`@cloudflare/workers-oauth-provider`) + Google Sign-In restricted to your `ALLOWED_EMAILS` allowlist.
- **Private Read-Only URL**: Served at `/v/<VIEW_TOKEN>` with `noindex, nofollow`, `Referrer-Policy: no-referrer`, and `Cache-Control: no-store`. Root `/` returns `404`.

---

## 1. Local Preview

> Note: This project requires Node 20+ (e.g. `/opt/homebrew/bin/node` on macOS).

```bash
cp .dev.vars.example .dev.vars
npm run db:migrate:local
# Optional sample data (Wushu, Mr Math, Synthesis, travel, School Foodies):
npx wrangler d1 execute family-calendar-db --local --file=scripts/seed-sample.sql
npm run dev
```

Then open `http://localhost:8787/v/dev-local-calendar-token` in your browser.

---

## 2. Deploy to Cloudflare (Free Plan)

### A. Log in and create D1 + KV

```bash
npx wrangler login
npx wrangler d1 create family-calendar-db
npx wrangler kv namespace create OAUTH_KV
```

Copy the returned `database_id` and KV `id` into `wrangler.jsonc`.

Apply the database schema to production D1:

```bash
npm run db:migrate:remote
```

### B. Create a Google Cloud OAuth Client

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create (or select) a project.
2. Go to **Google Auth Platform → Audience** (or **APIs & Services → OAuth consent screen**):
   - Choose **External**.
   - Leave publishing status in **Testing** (no Google app verification needed).
   - Under **Test users**, add both your and your wife's Gmail addresses.
3. Go to **Clients → Create Client → Web application**:
   - **Authorized redirect URI**: `https://<your-worker>.<your-subdomain>.workers.dev/callback`
     *(If you don't know your `workers.dev` URL yet, run `npm run deploy` once, note the URL Wrangler prints, and add `<url>/callback` here.)*

### C. Set Worker Secrets

Generate a strong random token for Rami's read-only URL:

```bash
openssl rand -hex 24
```

Set all required secrets:

```bash
npx wrangler secret put VIEW_TOKEN
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put ALLOWED_EMAILS       # e.g. daddy@gmail.com,mommy@gmail.com
npx wrangler secret put DADDY_EMAIL          # optional, labels updates "by Daddy"
npx wrangler secret put MOMMY_EMAIL          # optional, labels updates "by Mommy"
```

### D. Deploy

```bash
npm run deploy
```

---

## 3. Connect Claude.ai (Daddy & Mommy)

1. In **claude.ai**, go to **Settings → Connectors → Add custom connector**.
2. Set the URL to:
   `https://<your-worker>.<your-subdomain>.workers.dev/mcp`
3. Click **Connect** and sign in with your Google account.
4. Repeat on your wife's Claude.ai account with her Google account.

Example prompts in Claude:
- *"Check next week's schedule, then add Daddy away in NYC Tuesday through Thursday and School Foodies on Wednesday."*
- *"Add Wushu for Rami every Tuesday and Thursday from 4:30 to 5:30 PM at Wushu Studio."*
- *"Cancel Wushu this Thursday (coach is away) and add a dentist appointment at 2:30 PM."*

---

## 4. Pin to Rami's iPad Pro

1. Open `https://<your-worker>.<your-subdomain>.workers.dev/v/<VIEW_TOKEN>` in **Safari** on Rami's iPad Pro.
2. Tap **Share → Add to Home Screen** and name it **Family Cal**.
3. Launching from the Home Screen opens full-screen without Safari toolbars and auto-refreshes every 2 minutes.
