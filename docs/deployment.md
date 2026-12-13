# Web deployment

## Live guest site

[Lumi](https://lumi.bhanusadhu.com) is a static GitHub Pages site from this public repository. The [workflow](../.github/workflows/check.yml) checks the client, server, license bundle and browser flows. New artifact uploads and automatic Pages publishing are paused until a zero-dollar storage spending cap is verified; see [costs](costs.md). The last checked deployment remains live. The Pages build omits the [account configuration](../src/lib/account-config.ts). On December 13, 2026, the live site returned HTTPS 200 and the You screen showed guest library controls without sign-in or registration.

The CNAME for `lumi.bhanusadhu.com` points to `bhnsadhu.github.io`. GitHub handles HTTPS. Hash navigation keeps shared rankings out of the server path. Bounded catalog searches go directly from the client to Wikidata. The bundled catalog and manual entry remain available during search outages.

The initial Vercel project has no active Git integration. Its managed crawler rule is Deny. That rule does not extend to other hosts. The [robots file](../public/robots.txt) blocks named bulk crawlers and query-string routes. Crawlers can ignore it. Keep the frontend static and authenticate every private API request.

## Before enabling accounts

[GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) discourage password submissions and prohibit use as free hosting for an online business or commercial SaaS. Keep the Pages build guest-only and move the app before commercial operation. A native build can use its bundled assets and call the approved account services directly while the website remains guest-only.

The proposed web destination is static Firebase Hosting on Spark. No migration or DNS change has taken place. Check [costs and quota behavior](costs.md) first.

1. Confirm the project is on Spark without linked billing. Follow the [account setup and verification checks](backend.md). Keep credentials for the database and backend out of browser builds.
2. The prepared [firebase.json](../firebase.json) points [Firebase Hosting](https://firebase.google.com/docs/hosting/quickstart) at the tested `dist` folder. It has no function rewrites or paid products, caches hashed assets for a year and revalidates HTML. Use the user-installed Firebase CLI with an explicit Lumi project ID and `--only hosting`. Deploy only static files to the included project web address for staging. Skip App Hosting and Cloud Functions. Verify HTTPS, guest flows, localized Help and privacy pages, robots rules and license files.
3. Use [advanced custom-domain setup](https://firebase.google.com/docs/hosting/custom-domain) to verify ownership and provision TLS before moving traffic. Follow the records provided for the Lumi subdomain. Preserve unrelated records. Keeping the same HTTPS origin preserves access to existing browser storage. Export a backup before changing origins.
4. Once the staging and domain checks pass, switch traffic, retire the Pages publishing step and verify the new host. Confirm the production domain is authorized for Firebase Authentication and the API accepts only the intended web and native origins. Test sign-in, verification, reset, sync, blocking, reporting and deletion on the new host before opening registration. Keep a verified guest-only build available for rollback. The user authorized deployment to this subdomain; billing and legal-agreement restrictions still apply independently.
