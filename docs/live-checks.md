# Verify two disposable accounts

Run the [account check](../backend/tests/live.mjs) from the repository root with Node 24 and both projects’ dependencies installed. It is outside the regular test suite.

## Offline rehearsal

```sh
node backend/tests/live.mjs --self-test
```

The rehearsal uses in-memory identities, the application’s library operations, the actual API handler and PostgreSQL schema with the restricted role in PGlite. It simulates a viewer password reset, checks the original password is rejected and inspects the data left after cleanup. It makes no external requests.

## Live check

This creates two accounts, writes example library data, files one real report with reason `other`, blocks a connection and deletes the accounts. Coordinate with the moderation owner. Use the intended Firebase Spark and Neon Free deployment, verify remaining quotas first and keep billing disabled. A test consumes normal authentication, email, database and function allowances.

Use a private interactive terminal outside CI. Supply the four public client variables from [.env.example](../.env.example) in the process environment. Check that the HTTPS function URL and Firebase web app belong to the same Lumi deployment. The script does not read local environment files automatically. Never supply database credentials or administrator keys.

Set two additional environment variables to fresh email aliases you control. The addresses below illustrate the required tags. Replace the example inboxes and choose a new suffix for each run.

```sh
export LUMI_SMOKE_VIEWER_EMAIL='owner+lumi-smoke-viewer-001@example.invalid'
export LUMI_SMOKE_PUBLISHER_EMAIL='owner+lumi-smoke-publisher-001@example.invalid'
```

The inboxes must accept plus addressing. The script refuses existing accounts. Each new account gets a distinct random password held only in this process.

For one standard Firebase verification email to each newly created address, run the following command only after approving both recipients.

```sh
node backend/tests/live.mjs --live --send-verification
```

To also test password recovery, request one additional Firebase email to the newly created viewer only.

```sh
node backend/tests/live.mjs --live --send-verification --send-reset
```

Each email option is independent. Omit both to suppress all email requests. Without `--send-verification`, the operator must independently verify both addresses during the pause. Social checks and password reset require both verified identities.

1. Confirm the target by typing the Firebase project ID, an `@` and the API host, such as `example-project@api.example.invalid`. Leave out the protocol and path. Input stays hidden at all prompts. Use a private terminal without input recording.
2. Leave the terminal running. Open both verification links in your inboxes and confirm success. Never paste links or codes into the terminal. Type `VERIFIED` when both are complete. Press Enter without typing to cancel and attempt cleanup.
3. With `--send-reset`, wait for the viewer’s reset email. Open its link in your browser and set a strong, unique disposable password. After the browser confirms the change, type only the replacement password at the script’s hidden prompt. The script keeps it in memory for sign-in and cleanup. You have three attempts. If you cancel after changing the password, you may need to finish deleting the viewer manually.
4. Wait for both deletion checks and the final result. Record the date, deployment revision, and outcome without credentials, addresses, tokens, links or friend codes.

## What a pass establishes

Both app origins reject unauthenticated access. Two verified password sign-ins open separate empty libraries. A private note, manual title, watchlist, streaming preferences, viewing source and ranked films survive a fresh sign-in on the other origin. Before approval the viewer cannot read rankings. After approval the response contains exactly the publisher code and the two public movie IDs in order. Approval is one-way. The report succeeds, then blocking revokes ranking access and prevents a reverse request.

With `--send-reset`, the original password must fail. The replacement must authenticate the same verified Firebase identity and reopen its original Lumi profile and library.

Cleanup runs after success and handled failures. It requires a fresh sign-in matching a UID returned by this run’s successful account creation. Only a lost response or an explicit pending erasure permits one retry with the same token. Each deletion must return HTTP 204, invalidate the old API token and prevent sign-in with the old password. The backend retains the [deletion record](backend.md) and removes the report with its associated accounts.

If interrupted or if cleanup is unconfirmed, check the two reserved addresses in Firebase and the matching backend records with the deployment owner. A lost signup response or a hard stop can leave a disposable identity behind. Recover access through the owned inbox and use Lumi’s account deletion flow if needed. Resolve any pending deletion before another run. Do not reuse a surviving account or remove unrelated identities.

This command exercises the deployed API with web and native origin headers. Browser CORS preflights, actual devices, email delivery when emails are disabled and moderator response time need separate checks.
