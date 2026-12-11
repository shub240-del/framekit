# Framekit

Framekit is a cross-border rent-to-own storefront and a crop-and-export studio. Pack one campaign image into up to three named JPEGs in a ZIP. Licence decisions come from the server.

## Local development

Use Node 22 or newer. Run `npm ci`, then `npm run dev`. Open http://localhost:3000. Local development uses a persistent PostgreSQL-compatible PGlite directory at `.data/` when DATABASE_URL is absent. Use a dedicated PostgreSQL database on Vercel. The app initializes its schema on first connection.

Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`.

## Vercel Preview setup

Connect the existing Framekit project to this repository in Vercel’s Git settings. Use a Preview deployment for Sandbox testing.

Set these variables under Preview in [Framekit’s environment settings](https://vercel.com/shub240-dels-projects/framekit/settings/environment-variables), then redeploy.

| Variable | Value |
|---|---|
| DATABASE_URL | A dedicated PostgreSQL connection string, preferably pooled. A provider-injected POSTGRES_URL also works. |
| APP_URL | Stable preview origin if available. Defaults to the current deployment’s HTTPS origin |
| STRIPE_SECRET_KEY | Test API key from the organizer’s Sandbox |
| STRIPE_ACCOUNT_ID | Organizer-provided Sandbox account ID, enable account verification |
| STRIPE_WEBHOOK_SECRET | Signing secret from the Sandbox snapshot webhook destination |
| STRIPE_UPFRONT_PRICE_ID | One-time USD 60 Sandbox price (optional, defaults to an inline USD 60 price) |
| STRIPE_MONTHLY_PRICE_ID | Recurring licensed USD 20 monthly Sandbox price |
| SELLER_EMAIL | Dedicated demo seller identity |
| SELLER_PASSWORD_HASH | Salted scrypt hash in `saltHex:hashHex` form |

Reserve the seller email in the environment before sharing the app. For a seller password hash, run the following local command and enter the demo password on standard input.

```sh
node -e 'const c=require("node:crypto");const fs=require("node:fs");const salt=c.randomBytes(16).toString("hex");const pw=fs.readFileSync(0,"utf8").replace(/\r?\n$/,"");if(pw.length<12)process.exit(1);console.log(salt+":"+c.scryptSync(pw,salt,64).toString("hex"))'
```

Use a stable deployment URL, and register the Stripe Sandbox snapshot webhook at `<origin>/api/webhook` for API version `2026-11-18.endive`. A Vercel-authenticated preview requires a server-side Deployment Protection automation bypass for Stripe deliveries. Append `?x-vercel-protection-bypass=<automation-secret>` only in the Stripe destination’s URL settings. Use a scoped access method for judges and preserve existing deployment protection. Do not share the bypass URL.

Subscribe to `checkout.session.completed`, `checkout.session.expired`, `invoice.finalized`, `invoice.payment_failed`, `invoice.payment_action_required`, `invoice.paid`, `invoice.voided`, `invoice.marked_uncollectible`, `charge.refunded`, `refund.created`, `refund.updated`, `subscription_schedule.updated`, `subscription_schedule.completed`, `subscription_schedule.canceled`, and `subscription_schedule.released`.

For a full billing rehearsal use synthetic buyer data and the organizer's Sandbox only. Verify both Checkout paths. Advance a Stripe test clock beyond each invoice and finalization boundary when supported, test a declined renewal and pay the same invoice, then advance beyond the schedule end and confirm that a fourth invoice never appears. Confirm a signed webhook delivery from Stripe and that a second buyer cannot see or recover the order. See SUBMISSION.md for the demo.

## Client export kits

Sign in from Studio to save a named kit with a file prefix and one to three output formats. Each dimension must be 128–2048 pixels. Applying a kit changes both the preview and the ZIP filenames. The server reads the buyer's saved kit and checks their licence before rendering. Image inputs aren't stored by the app.

See [JUDGE-REVIEW.md](./JUDGE-REVIEW.md) for the scorecard and two-minute rehearsal.
