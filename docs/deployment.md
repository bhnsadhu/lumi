# Free web deployment

The production site is a static GitHub Pages deployment of this public repository. A push to `main` runs TypeScript, unit tests, a production build and browser tests. Only a successful verification job can publish its `dist` artifact. No API function, database, image transformation or paid hosted build service runs for visitors.

The custom domain is `lumi.bhanusadhu.com`. Its specific CNAME points to `bhnsadhu.github.io`; the root domain and other subdomains are unchanged. HTTPS is managed by GitHub Pages. The application uses hash navigation, so bookmarks and shared ranking links do not need server routing.

The initial Vercel project has no active Git integration. Its managed AI Crawlers rule is Deny, but it is not the production host. GitHub Pages does not provide that Vercel firewall. The deployed `robots.txt` blocks named bulk crawlers and query-string routes; static delivery cannot run up function or database CPU. Robots rules remain voluntary instructions, not an access-control boundary.

Public search calls official Wikidata services directly from the browser. It is bounded and cached, and can fail or be rate-limited. The bundled catalog and manual entries still work when remote lookup fails. There are no API secrets or metered proxy services.

The public repository and current free project site fit the initial launch. Before adding paid services, review hosting terms and costs as recorded in [business direction](business.md). This configuration does not change existing account subscriptions, purchase domains or authorize future spending.
