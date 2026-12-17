# Accounts, private sync and following

The [account API](../backend/api.ts) is a separate Node 24 project. The [website](deployment.md) and the iPhone app share an API and maintain separate sessions. The [client configuration](../src/lib/account-config.ts) keeps the app in guest mode when an endpoint or Firebase setting is missing. The server has no production fallback to local test accounts or an in-memory database.

## Provider decision

Checked on December 13, 2026. Use Firebase Authentication on Spark for Lumi’s email and password accounts, plus a Neon Free Function and Postgres for application data. This separates the external credential service from the owner of each library. The API can revoke social access, delete related rows in one transaction and share an intentionally small subset of a ranking.

| Choice | What matters for Lumi |
| --- | --- |
| [Firebase Spark](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans) | No billing account is needed. [Firebase Auth](https://firebase.google.com/docs/auth/web/manage-users) sends verification and reset emails. The [published Spark limits](https://firebase.google.com/docs/auth/limits) include 1,000 verification emails and 150 password resets per day. Delivery and quotas need monitoring. Enable email/password only. Leave billing, SMS and additional paid services disabled. |
| [Neon Free](https://neon.com/docs/introduction/plans) | Per project, 100 database CU-hours and 5 GB of public transfer monthly, 1 GB of Postgres storage, and a 20 GB combined storage ceiling across free projects. Functions include 10 active and 400 waiting capacity-hours and one million invocations monthly. Exhausting compute or transfer can suspend the service. Exceeding egress can return HTTP 402. Storage exhaustion can block writes, including deletion. Keep headroom and retain local export. |
| [Managed Better Auth](https://neon.com/docs/auth/production-checklist) | Neon includes up to 60,000 active users monthly on Free. Its shared SMTP service is for development and testing. The production checklist calls for custom SMTP, also required for verification links. Firebase avoids another email provider for launch. |
| [Supabase Auth](https://supabase.com/docs/guides/auth/auth-smtp) | Its default SMTP server restricts delivery to project team addresses. Public signups require an email service. |
| [Firestore](https://firebase.google.com/docs/firestore/quotas) | It offers a free quota. An entirely client-driven design would spread multi-user authorization and account deletion across device code and security rules. A trusted API and database transactions keep these checks in one place. |

Create the project inside a [Neon-managed Free organization](https://neon.com/docs/manage/orgs-manage#create-an-organization). The [Vercel-managed integration](https://neon.com/docs/guides/vercel-managed-integration#managing--billing) requires project creation through Vercel. Its plan applies across the installation, and Vercel-managed identities need API key authentication for Neon CLI access. Using a dedicated Neon organization keeps Lumi independent of those settings.

Use free plans only. Do not attach billing, change plans or enable paid add-ons to clear a quota. Check provider dashboards before enabling new audiences. The per-instance burst guard is a partial defense. It cannot impose a global traffic budget. Limit refreshes, combine edits, stop retrying on authorization failures and back off on throttling or provider errors. Each sync returns a private snapshot, so a library near 1 MiB could use 5 GB of egress in fewer than 5,000 full downloads.

## Identity and data boundaries

- The client gives an email and password to Firebase. It sends the [ID token](https://firebase.google.com/docs/auth/admin/verify-id-tokens) as a bearer credential to Lumi over HTTPS. Firebase browser [persistence](https://firebase.google.com/docs/auth/web/auth-state-persistence) is scoped to an origin. Verify a cold launch on a real iPhone. A valid browser session says nothing about the app’s independent storage.
- The [identity adapter](../backend/identity.ts) checks the Google signing key, RS256 signature, issuer, project audience, subject, issue time, expiry and sign-in method. It also calls [Firebase account lookup](https://firebase.google.com/docs/reference/rest/auth#section-get-account-info) to check account status and revocation time. A disabled, deleted or revoked account cannot rely on an unexpired token. Social access requires verified email both in the current record and the token.
- The server derives the owner key from the verified issuer and subject. No request body can select a library owner. Postgres stores a one-way identifier, a random 16-character friend code, the private library, viewer-specific friend labels, the limited public ranking projection and sync records. Email addresses, passwords and raw tokens stay out of these tables. Private notes are readable by the account owner and privileged database operators. They are not end-to-end encrypted.
- The [allowed browser origins](../backend/api.ts) include the production domain, its two Firebase Hosting aliases and `capacitor://localhost`. [Neon Functions](https://neon.com/docs/compute/functions/authentication) are publicly reachable. Account requests require authentication. The optional [public catalog](catalog-sources.md#optional-tmdb-catalog) has a separate handler and no database access. Responses use `private, no-store`. Keep tokens, request bodies and database URLs out of logs.
- The database schema stays outside the public schema. Grant only the permissions in [grants.sql](../backend/grants.sql) to the function connection. Never expose this database to the browser or publish its Data API. The server owns row authorization. A compromised database credential could access private records.

## Request contract

Use [contracts.ts](../backend/contracts.ts) for request and response shapes. Send JSON without query parameters. Load the signed-in account before sending any edits. Keep device queues separate per authenticated ID. Changing users must cancel outstanding work and remove the old user’s private content from view.

| Endpoint | Behavior |
| --- | --- |
| `POST /v1/catalog` | Accepts an anonymous movie search, movie number batch or recent releases request. An unconfigured server returns 503. |
| `GET /v1/me` | Creates a private profile on first access. Returns the current revision, library and code. |
| `POST /v1/sync` | Applies 1–100 ordered operations in one transaction against the caller’s library. Returns the latest snapshot. |
| `GET /v1/friends` | Returns incoming and outgoing requests, accepted relationships and the caller’s blocked codes and only the caller’s own private friend labels. |
| `POST /v1/friends` | Requests or accepts a directional follow, declines a request, unfollows, removes a follower, sets a private label, blocks or unblocks. |
| `GET /v1/friends/{code}` | An approved follower gets at most 25 public film IDs. There is no account directory. Unavailable or unauthorized targets return 404. |
| `POST /v1/reports` | Queues one of three structured reasons. Reporting remains possible after a block. |
| `DELETE /v1/me` | Requires a sign-in or reauthentication within five minutes. Suspended and unverified users can still delete. |

A patch has a random request UUID, the last acknowledged revision and ordered edits. The [merge code](../backend/domain.ts) tracks revisions by field. Two devices can edit different notes or save different films. Changes to the same note, conflicting edits to the same film’s membership or two concurrent reorders return 409. Replays with the same request ID and payload return the latest snapshot without repeating the edit. Reusing the ID for another payload conflicts. The server retains 64 receipts per account. Older bases must reconcile against a fresh snapshot.

Use a single `replace` operation for an explicitly selected full restore. It requires an exact current revision and invalidates every stale edit. A conflict needs a fresh read and an explicit resolution. Silently changing the base revision can overwrite the other device’s work. Ordinary patches are capped at 512 KiB and replacements at 1.25 MiB on the wire. A validated library has at most 2,000 referenced films and 1 MiB of JSON. Per-film notes are limited to 4,000 characters. Source URLs are rebuilt from validated public IDs. TMDB-only films sync by ID with no provider metadata. The app never follows an uploaded poster URL.

## Social safety and deletion

A friend code identifies a potential connection. Only the recipient can approve a request. Approval is one-way. The [store](../backend/store.ts) reads a separate array of film identifiers for friends. It omits manual titles, metadata supplied by users, reactions, notes, watchlists, services and watch history. A block removes both directions and pending requests immediately. Unblocking grants no new access. A previously copied, self-contained ranking link remains a separate snapshot outside this permission system.

A viewer can privately label a pending or approved connection in either direction. The `nickname` action accepts a friend code and a name of up to 32 Unicode code points after trimming and normalization. An empty name removes the label. The server stores each viewer’s choice separately and returns it only to that viewer in the friends list. Labels stay out of profiles, rankings, reports, links and library backups. Ending the last connection or blocking removes both viewers’ labels. A new request starts without labels.

### Account deletion and recovery

After recent authentication, the server removes the library, sync receipts, private labels in both directions, profile, reports and social edges in one transaction. That transaction also records a permanent deletion marker. Only after commit does the server request [Firebase account deletion](https://firebase.google.com/docs/reference/rest/auth#section-delete-account) with the same token.

- **204** confirms both steps. A lost Firebase response triggers one lookup. Only an explicit `USER_NOT_FOUND` can establish absence. An optional timestamp failure leaves the deletion intact. A missing confirmation timestamp alone says nothing about the provider’s outcome.
- **503 with `erasure_pending`** means the app data is gone and the provider step needs verification. An authenticated account that still exists receives the same error on library reads and sync attempts from any device. No library is returned or recreated. Other connectivity or authentication failures do not prove either outcome.
- **A lost client response** can be retried with the same token within five minutes of authentication. A deleted identity can receive a 204 acknowledgement only for a valid signed token whose digest and owner match an unexpired deletion marker and whose Firebase lookup explicitly reports absence. This authorizes no data access. A disabled account, revoked credential, empty lookup result or different token cannot obtain this acknowledgement.

If the identity still exists, reauthenticate and retry the deletion. If the user cannot sign back in and the result remains uncertain, support must verify ownership privately before checking the provider record and the matching deletion marker. Never ask for a password or bearer token. Use the project’s trusted identity console and restricted database access. Confirm the original UID before taking action, since a newly registered user may have the same email. Escalate unresolved cases to the account operator. Never recreate the library to diagnose a failed deletion. Follow [Apple’s account deletion guidance](https://developer.apple.com/support/offering-account-deletion-in-your-app/).

The [retention migration](../backend/erasure-retention.sql) keeps a one-way owner key and timestamps while identity deletion is unresolved. After confirmation the record protects against delayed requests through the six-hour recovery window. A retry digest is usable until token expiry or five minutes after authentication, whichever comes first. The next successful account read or committed deletion clears expired digests and removes confirmed records that are at least six hours old with no active retry. A read stalled for a minute after verification began cannot create a profile.

There is no background job. Idle periods can extend retention, so include the following command in daily maintenance from a trusted database session. The API role can invoke this fixed operation and cannot delete arbitrary receipts. Review pending cases separately.

```sql
select lumi.prune_erasures();
```

Provider logs and database recovery history have separate retention periods. Never reintroduce erased accounts when recovering an older database backup. Reconcile current deletion markers before restoring service.

### Moderation

Each reporter and target pair has one queue entry. A report of abuse escalates an open spam or other report while preserving its original queue time. Repeated submissions cannot move or downgrade it. A new report after resolution reopens that entry.

The owner reviews the queue and support daily with a 24-hour response target. Follow the [moderation procedure](moderation.md) using the separate, limited database role. One action closes one reviewed report. A suspension blocks sync and social access while preserving deletion. Never review reports with the app credential or copy libraries, labels or notes into a case record.

[Apple’s user-generated content guidance](https://developer.apple.com/app-store/review/guidelines/#user-generated-content) covers filtering, reporting, blocking and contact details. Lumi allows only public movie identifiers in shared rankings. Review how external film records are filtered, especially before widening distribution.

## Configuration and checks

1. Run `npm ci --prefix backend`, `npm run check --prefix backend` and `npm test --prefix backend` with Node 24. The tests use a local PostgreSQL engine, the actual schema and grants, ephemeral RSA keys and simulated identity responses. No cloud credentials are needed. With the root application dependencies installed, run `npm run test:interop --prefix backend` to drive the actual client sync code through the request handler and restricted PostgreSQL role. It exercises ranking, restore, follow-up edits, offline replay, conflict detection and response loss.
2. Use a dedicated Firebase Spark project with email/password enabled. Register the web client, confirm the authorized domain and test verification, reset and deletion on test accounts. Provide only `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_API_KEY` and `VITE_LUMI_API_URL` to the client build. The API URL is the HTTPS function origin.
3. Use a dedicated Neon Free project in a [Functions region](https://neon.com/docs/compute/functions/overview) such as Ohio. Test first on an isolated branch. Apply [schema.sql](../backend/schema.sql) once through a direct migration connection. Create an unprivileged login named `lumi_api` with a generated secret. Apply [grants.sql](../backend/grants.sql) and then [erasure-retention.sql](../backend/erasure-retention.sql) as the schema owner. Existing deployments with the original grants need only the retention migration before updating the API. Check that the login owns no application tables and cannot suspend accounts.
4. Set `LUMI_DATABASE_URL` to the restricted role’s pooled URL with TLS certificate verification. Set `FIREBASE_PROJECT_ID` and `FIREBASE_WEB_API_KEY` on the server. Use the same Firebase project as the client. The [function configuration](../backend/neon.ts) declares these [runtime variables](https://neon.com/docs/compute/functions/environment-variables). Never put a database URL in a `VITE_` setting. Leave `LUMI_ALLOWED_ORIGINS` empty for production. It accepts only comma-separated HTTP loopback origins on ports 4173, 4187 and 5173 for local testing.
5. Confirm the linked branch from the `backend` directory before [deploying the function](https://neon.com/docs/compute/functions/get-started). Verify the HTTPS endpoint rejects unknown origins and invalid tokens. Use separate test users to exercise invitation, approval, revoke, block, report, suspension and deletion across two sessions. Try simultaneous edits, recovery after connectivity loss, duplicate delivery and account changes on one device. Verify the current privacy notice, deletion flow and store disclosures before enabling cloud features.

A passing local suite does not establish live mail delivery, a working provider configuration, simultaneous connection behavior, actual iOS persistence or App Review readiness. Record those checks separately against the deployed build.
