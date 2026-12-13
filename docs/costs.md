# Running Lumi without spending

Checked December 13, 2026. The spending limit is **$0**. Keep guest mode, export and restore usable if any service goes away. Stop an affected rollout if a provider requires payment, a card, an upgrade or a trial with automatic conversion. Pricing can change. Recheck the linked terms before enabling any service, changing plans or releasing a commercial version.

The public site currently runs in guest mode. The following account services are proposed. This review covers provider documentation. Live quotas, delivery and account settings still require verification.

## Identity and static hosting

Use a dedicated [Firebase Spark project](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans) without a Cloud Billing account. Spark supports production use. A quota breach can interrupt a product. Linking Cloud Billing, including a credit-backed trial, automatically upgrades the entire project to pay-as-you-go Blaze. Avoid services that require billing, including Cloud Run and Maps in the same project. Budget notifications cannot enforce zero spending.

- **Email and password.** [Authentication limits](https://firebase.google.com/docs/auth/limits) list 100 account creations per IP per hour, 1,000 verification emails per day and 150 password reset emails per day. Abuse controls can restrict requests sooner. Keep phone verification, email-link login and the Identity Platform upgrade disabled. Its separate daily user limits apply to upgraded Authentication.
- **Static Firebase Hosting.** The [pricing table](https://firebase.google.com/pricing) includes custom domains and SSL, 10 GB storage and 360 MB/day transfer on Spark. The [Hosting quota guide](https://firebase.google.com/docs/hosting/usage-quotas-pricing) describes 10 GB/month transfer across the project. Both cache hits and misses count. After a short grace period at the monthly limit, sites can go offline until next month. Full storage prevents new deployments. Plan below both published transfer figures. The documentation gives no guarantee of an exact daily cutoff.
- **Commercial use.** The [Firebase terms](https://firebase.google.com/terms) expressly contemplate business use and identify separate terms for Hosting and Authentication. Use the static Hosting product. Keep web password entry off [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits). See the [deployment plan](deployment.md) before enabling accounts.

## Database and account API

Choose [a separate organization](https://neon.com/docs/manage/orgs-manage) on [Neon Free](https://neon.com/pricing) with no payment method, paid products or prepaid credits. The [Vercel-managed integration](https://neon.com/docs/guides/vercel-managed-integration) routes billing through Vercel. Keep Lumi independent of that account. Neon's [service terms](https://neon.com/platform-terms) renew the selected plan monthly. The linked [master agreement](https://www.databricks.com/legal/mcsa) covers business use. Keep Neon access behind Lumi's API and never resell database access.

[Neon Functions](https://neon.com/docs/compute/functions/overview) are available on Free in Ohio, Northern Virginia, Frankfurt and Singapore. Use an Ohio project, an authenticated current CLI and Node 24 for parity with the [deployed runtime](https://neon.com/docs/compute/functions/get-started). Confirm the branch, restricted database role and server secrets using the [backend checks](backend.md).

| [Neon Free allowance](https://neon.com/docs/introduction/plans) | What can interrupt Lumi |
| --- | --- |
| 100 database CU-hours per project monthly | Compute suspends until the next billing period. A database continuously active at 0.25 CU would exhaust this in 400 hours. Avoid scheduled keep-alive requests. |
| 1 GB Postgres storage per project, 20 GB across projects | Writes can fail, including deletions. Storage does not reset monthly. |
| 5 GB outbound per project monthly, shared across services | Compute suspends and HTTP requests return 402 until reset. Database exports can also be blocked. |
| 10 active and 400 waiting capacity-hours plus one million function calls per project monthly | The plan lists no Free overage price or automatic paid upgrade. It does not specify the exact response at each monthly Functions limit. The separate [concurrency limit](https://neon.com/docs/compute/functions/reference/runtime-limits) defaults to 100 in flight per account and can return 429. |

Check the provider dashboards before expanding signups. Leave room for deletion, moderation and recovery requests. Treat a limit as an outage, preserve local changes and avoid retry loops. Do not upgrade to restore service or assume an alert prevents an invoice.

## Distribution

The [public repository's standard GitHub runners](https://docs.github.com/en/billing/concepts/product-billing/github-actions) have no compute charge. The verification job stops if the repository becomes private. Keep standard runners and the default cache ceiling; the default 10 GB limit cannot bill for extra cache storage unless that ceiling is raised.

GitHub's billing text does not clearly exempt public artifact storage. The [Pages upload action](https://github.com/actions/upload-pages-artifact/blob/v3/action.yml) uses ordinary artifact storage. A Lumi-scoped billing lookup was unavailable with the current CLI permissions, so no zero-dollar account cap has been verified. Optional failure-artifact uploads are removed, and new Pages uploads are paused. The existing live deployment stays available. Set the `LUMI_PAGES_UPLOADS` repository variable to `enabled` only after verifying a zero-dollar spending cap that stops usage; it keeps Pages artifacts for one day. Prefer the prepared Spark hosting migration once its free project is configured. No broader billing permissions or settings were changed.

[Apple’s standard program fee](https://developer.apple.com/help/account/membership/program-enrollment/) is US$99 annually, subject to regional pricing and [limited waivers](https://developer.apple.com/help/account/membership/fee-waivers/). Use existing active membership only. No purchase or renewal is authorized. If membership expires, [Apple removes download availability and blocks updates](https://developer.apple.com/help/account/membership/renewal/). Existing domain registration and membership renewal remain separate commitments. The included Firebase site address avoids a new domain purchase.
