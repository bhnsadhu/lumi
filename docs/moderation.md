# Reviewing reports

The app owner reviews this queue and the [support inbox](../public/support.html) daily, aiming to respond within 24 hours. There are no automatic alerts. Arrange cover for absences. A report records a category only. Investigate with the available evidence and escalate unclear or urgent cases through the published support process.

## Operator access

Use Node 24 with the backend dependencies installed. A database administrator provisions a separate `lumi_moderator` login with no ownership, elevated privileges or inherited application roles. Apply [moderator-grants.sql](../backend/moderator-grants.sql) to that login on the intended branch. Test on an isolated branch first. The grants allow reading the report fields and account identifiers needed for matching, and updating only report resolution and account suspension.

Keep the dedicated `LUMI_MODERATOR_DATABASE_URL` in an owner-only file outside the repository. This Mac uses `~/.config/lumi/moderator.env` with file mode `0600`. Check the intended branch and unset any existing shell variable of the same name before using the file, since Node gives the environment precedence. Keep this credential out of the application, the API runtime, shell history and logs. The command requires the moderator login and verifies TLS certificates and hostnames, including for connection URLs with `sslmode=require`.

## Check the queue

From the repository root, run the default read-only command.

```sh
node --env-file="$HOME/.config/lumi/moderator.env" backend/moderate.mjs
```

An empty JSON array means no pending reports. Otherwise the command prints up to 50 oldest pending entries with the reported friend code (`target`), suspension status, reason, submission time and `confirmation`. Treat this output as sensitive. It omits reporter identifiers, account IDs, email addresses, libraries, rankings and private labels.

## Decide one report

Review a single row. Set `TARGET` and `CONFIRMATION` from that same row and choose one command. Check the target and action before pressing Return. A matching command commits immediately.

| Action | Effect |
| --- | --- |
| `dismiss` | Close a report when the evidence does not substantiate a violation. |
| `resolve` | Close a report handled without a new suspension, for example after another report already led to suspension. |
| `suspend` | Suspend the reported account and close this report in a single transaction. Other reports remain pending for individual review. |

```sh
node --env-file="$HOME/.config/lumi/moderator.env" backend/moderate.mjs suspend --target "$TARGET" --confirm "$CONFIRMATION"
```

Replace `suspend` with `dismiss` or `resolve` for those decisions. The confirmation binds the report and its submission time, reason, account identity, friend code and suspension state. A changed or closed report requires a fresh review. After an error or lost response, check the queue again before taking any action. A repeat report after closure can reopen the case.

Suspension blocks sync and social access. Account deletion remains available. The command has no bulk actions, unsuspension or account deletion. Escalate appeals for separate review. The schema stores the current resolution without a decision timestamp or operator history. Record the decision, operator and response time in the restricted incident log, avoiding private user content.

Run `node --test backend/tests/moderation.checks.mjs` for local, in-memory checks of the permissions and command. See [backend operations](backend.md) for the wider release checks.

## Verification

On December 13, 2026, an isolated Neon branch with two synthetic accounts and a test report exercised the restricted login over TLS. The operator confirmed one suspension. The queue was empty afterward and the original confirmation failed on replay. Database permission checks on both branches denied access to library content, private labels, rankings and deletion records. The initial read-only production check found no open reports. No real account was suspended.
