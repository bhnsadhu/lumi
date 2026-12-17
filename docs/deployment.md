# Publishing Lumi

## Current sites

[Lumi](https://lumi.bhanusadhu.com) serves the account build through Firebase Hosting on Spark. The production hostname stayed the same so existing guest libraries remain in the same browser storage. The [alternate Firebase address](https://lumi-ba457.web.app) uses separate browser storage. Use export and restore to move guest libraries between origins. Signing in keeps guest data separate until the owner explicitly imports it.

The [workflow](../.github/workflows/check.yml) verifies changes without publishing artifacts. The former Pages workflow is retired. Keep sign-in and password entry off GitHub Pages under its [usage limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits).

## Production release

Use Node 24 with the [client settings](ios-release.md#bundling-the-live-account-client) on the release machine. Use the official Firebase CLI installed at user scope. Verify the project is on Spark without linked billing before publishing. Keep Cloud Functions, App Hosting and billing disabled. The [cost limits](costs.md) apply even during testing.

1. Check the commit and the GitHub test run. Validate provider changes separately with the [live account procedure](live-checks.md).
2. Build the release and verify the license bundle. Use the same four public account settings for the web and iPhone clients. Keep the optional [catalog switch](catalog-sources.md#optional-tmdb-catalog) off until the release is covered. Only the API needs database access.
3. Publish only the contents of `dist`. The [Hosting configuration](../firebase.json) revalidates HTML and caches content-hashed assets for one year.
4. Confirm the homepage script matches `dist/index.html`. In a new iPhone browser session check guest persistence, account forms, help and privacy in all three languages. Verify an unauthenticated library read returns 401 and an unrelated origin gets 403. Verify the correct release over HTTPS before directing people to it.

```sh
npm run build:release
npm run licenses:check
firebase deploy --only hosting --project lumi-ba457 --non-interactive
```

Use the previous known-good static version in Firebase Hosting's release history if a web release fails. Reverting a website does not roll back the API, the database or installed copies of the iPhone app.

To test the account-enabled release before deployment, serve the configured `dist` with `npm run preview -- --host 127.0.0.1 --port 4173`. In a second terminal, run `LUMI_TEST_ACCOUNTS=1 LUMI_BASE_URL=http://127.0.0.1:4173 npm run test:e2e -- --workers 2`. The Friends checks exercise sign-in, recovery and signup accessibility instead of the example profiles in development. No credentials are submitted. Keep the production API's origin allowlist unchanged.

## Domain verification

The [advanced setup](https://firebase.google.com/docs/hosting/custom-domain) verifies the ownership TXT record and the separate certificate challenge. Leave the ownership record in place. Before moving the address record, verify the certificate and the deployed content together using the public hostname and the Hosting server. Only change records for the Lumi subdomain. Preserve the original HTTPS origin and recheck account availability after propagation.

## Traffic and private data

The [crawler rules](../public/robots.txt) block named bulk crawlers and query strings. The unused Vercel project is disconnected and denies automated crawlers. This setting applies only on Vercel. Keep the site static, use hash navigation and keep every account endpoint authenticated. Wikidata lookups go directly to Wikimedia. Enabled TMDB builds use a bounded anonymous POST endpoint for film details and load images directly from the provider.

The API accepts only the public domain, Lumi's two default Firebase Hosting addresses and the installed Capacitor origin by default. Each origin has its own sign-in session. Test the [server grants](backend.md) separately from the browser checks and never put a server or moderator credential in a client configuration.
