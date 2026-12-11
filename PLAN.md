# Framekit build plan

Independent Indian software maker sells internationally to freelance designers who need campaign crops against deadline. Actual freelance jobs request multiple deliverable formats. Purchase intent and pricing are hypotheses. The seller needs bounded billing, payment recovery and fewer manual access changes.

- Adobe Express informs preset crops and previews. Splice informs installment transparency. Paddle informs hosted payment recovery. Capture One informs a clear perpetual-versus-recurring purchasing decision.
- Storefront → account → Stripe Checkout → buyer ledger → authenticated crop export. Seller sees payment and access status without editing the ledger.
- Next.js and TypeScript for a single application, PostgreSQL for web deployments, PGlite for persistent local validation, Sharp for server-side image exports. Vercel preview for deployment.
- Accounts use salted scrypt passwords and expiring server-side sessions. PostgreSQL stores accounts, sessions, orders, payments and invoices. Buyer reads are account scoped. Seller needs a configured administrator.
- One-time payment is $60. Installments collect $20 at Checkout, then set up two monthly payments using a finite Stripe subscription schedule. Signed Stripe webhooks reconcile confirmed payments and current invoice status. Unique payment IDs prevent duplicate ownership progress.
- First paid installment unlocks exports. A missed installment pauses exports until recovered. Cancellation stops future installments and ends temporary access. Previously exported files are retained. Refunds reduce valid paid balance and revoke ownership when it falls below $60. Hosted permanent access covers this product version while the service remains available.
- Verify successful upfront and installment payments, missed and recovered invoice, duplicate and stale notifications, refunds, cancellation, abandonment and account isolation. Test the server export and deployed redirects. Document anything the sandbox or deployment credentials prevent verifying.
- Demo one campaign crop in three formats, $20 progress, a failed renewal and recovery, then permanent access and the end of the schedule.

References: [Adobe Express](https://helpx.adobe.com/express/web/image-creation-and-editing/edit-images/resize-image.html), [Splice](https://support.splice.com/en/articles/8652687-about-rent-to-own), [Paddle](https://developer.paddle.com/concepts/sell/customer-portal/), [Capture One](https://support.captureone.com/hc/en-us/articles/360007791797-All-about-perpetual-and-subscription-licenses), [Stripe schedules](https://docs.stripe.com/billing/subscriptions/subscription-schedules), [organizer terms](https://www.theproductfolks.com/make-it-count-terms-and-conditions).
