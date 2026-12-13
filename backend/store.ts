import { createHash, randomBytes } from "node:crypto";
import type { Account, FriendAction, FriendRanking, Friends, Report, SyncRequest } from "./contracts.ts";
import { applyChanges, historyLength, Problem, visibleRanking, type State } from "./domain.ts";

export type Query = <Row>(sql: string, args?: unknown[]) => Promise<Row[]>;
export type Database = { transaction<T>(run: (query: Query) => Promise<T>): Promise<T> };
type Member = { owner: string; code: string; suspended: boolean };
const notFound = () => new Problem(404, "not_found");

async function checkErasure(query: Query, owner: string) {
  if ((await query("select 1 from lumi.erasures where owner=$1", [owner])).length) {
    throw new Problem(503, "erasure_pending");
  }
}

function account(row: State & { code: string }): Account {
  return { revision: row.revision, library: row.library, profile: { code: row.code } };
}

// Lock both endpoints of a relationship in the same order for every mutation.
// Projection reads below never fetch the friend's private library.
async function lock(query: Query, owner: string, code?: string): Promise<Member | undefined> {
  const rows = await query<Member>(
    "select owner,code,suspended from lumi.accounts where owner=$1 or code=$2 order by owner for update",
    [owner, code ?? null],
  );
  const self = rows.find((row) => row.owner === owner);
  if (!self || self.suspended) throw new Problem(403, "forbidden");
  if (!code) return;
  const target = rows.find((row) => row.code === code);
  if (!target || target.suspended || target.owner === owner) throw notFound();
  return target;
}

async function allowed(query: Query, owner: string, target: string) {
  const rows = await query(
    "select 1 from lumi.blocks where (blocker=$1 and blocked=$2) or (blocker=$2 and blocked=$1)",
    [owner, target],
  );
  if (rows.length) throw notFound();
}

async function friends(query: Query, owner: string): Promise<Friends> {
  const list: Friends = { incoming: [], outgoing: [], following: [], followers: [], blocked: [] };
  const edges = await query<{ code: string; direction: Exclude<keyof Friends, "nicknames">; name: string | null }>(
    `select a.code, case when f.viewer=$1 then
      case when f.accepted then 'following' else 'outgoing' end
      else case when f.accepted then 'followers' else 'incoming' end end as direction, label.name
     from lumi.follows f join lumi.accounts a on a.owner=case when f.viewer=$1 then f.publisher else f.viewer end
     left join lumi.friend_labels label on label.owner=$1 and label.target=a.owner
     where (f.viewer=$1 or f.publisher=$1) and not a.suspended
     union all select a.code, 'blocked', null from lumi.blocks b join lumi.accounts a on a.owner=b.blocked
     where b.blocker=$1 order by code`, [owner]);
  for (const edge of edges) {
    list[edge.direction].push(edge.code);
    if (edge.name) (list.nicknames ??= {})[edge.code] = edge.name;
  }
  return list;
}

export function store(db: Database) {
  return {
    read(owner: string, verificationStarted: number) {
      return db.transaction(async (query) => {
        await query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [owner]);
        await checkErasure(query, owner);
        // Only this path creates profiles. A request paused after provider
        // verification must not outlive a concurrent deletion and its receipt.
        if (Date.now() - verificationStarted >= 60_000) throw new Problem(503, "unavailable");
        await query("select lumi.prune_erasures()");
        await query("insert into lumi.accounts (owner,code) values($1,$2) on conflict (owner) do nothing",
          [owner, randomBytes(8).toString("hex")]);
        const [current] = await query<State & Member>(
          "select code,revision,library,suspended from lumi.accounts where owner=$1", [owner]);
        if (!current || current.suspended) throw new Problem(403, "forbidden");
        return account(current);
      });
    },
    sync(owner: string, patch: SyncRequest) {
      return db.transaction(async (query) => {
        const [row] = await query<State & Member>(
          "select code,revision,library,clocks,suspended from lumi.accounts where owner=$1 for update", [owner]);
        if (!row) await checkErasure(query, owner);
        if (!row || row.suspended) throw new Problem(403, "forbidden");
        const digest = createHash("sha256").update(JSON.stringify(patch)).digest("hex");
        const [prior] = await query<{ digest: string }>(
          "select digest from lumi.receipts where owner=$1 and request_id=$2", [owner, patch.requestId]);
        if (prior) {
          if (prior.digest !== digest) throw new Problem(409, "conflict");
          return account(row);
        }
        const next = applyChanges(row, patch);
        await query("update lumi.accounts set revision=$2,library=$3,clocks=$4,ranking=$5 where owner=$1",
          [owner, next.revision, next.library, next.clocks, visibleRanking(next.library)]);
        await query("insert into lumi.receipts (owner,request_id,digest,revision) values($1,$2,$3,$4)",
          [owner, patch.requestId, digest, next.revision]);
        await query("delete from lumi.receipts where owner=$1 and revision <= $2", [owner, next.revision - historyLength]);
        return account({ ...next, code: row.code });
      });
    },
    friends(owner: string, change?: FriendAction) {
      return db.transaction(async (query) => {
        const member = await lock(query, owner, change?.code);
        if (!change || !member) return friends(query, owner);
        const other = member.owner;
        const pair = [owner, other];
        if (change.action === "block") {
          await query("insert into lumi.blocks values($1,$2) on conflict do nothing", pair);
          await query("delete from lumi.follows where (viewer=$1 and publisher=$2) or (viewer=$2 and publisher=$1)", pair);
        } else if (change.action === "unblock") {
          await query("delete from lumi.blocks where blocker=$1 and blocked=$2", pair);
        } else {
          await allowed(query, owner, other);
          switch (change.action) {
            case "nickname": {
              const relationship = await query(
                "select 1 from lumi.follows where (viewer=$1 and publisher=$2) or (viewer=$2 and publisher=$1)", pair);
              if (!relationship.length) throw notFound();
              if (change.name) {
                await query(`insert into lumi.friend_labels (owner,target,name) values($1,$2,$3)
                  on conflict (owner,target) do update set name=excluded.name`, [owner, other, change.name]);
              } else {
                await query("delete from lumi.friend_labels where owner=$1 and target=$2", pair);
              }
              break;
            }
            case "request": {
              const [limits] = await query<{ capped: boolean }>(
                `select (select count(*) from lumi.follows where viewer=$1) >= 250 or
                 (select count(*) from lumi.follows where publisher=$2) >= 500 as capped`, pair);
              if (limits.capped) throw new Problem(429, "rate_limited");
              await query("insert into lumi.follows (viewer,publisher) values ($1,$2) on conflict do nothing", pair);
              break;
            }
            case "accept": {
              const result = await query(
                "update lumi.follows set accepted=true where viewer=$2 and publisher=$1 returning viewer", pair);
              if (!result.length) throw notFound();
              break;
            }
            case "decline":
              await query("delete from lumi.follows where viewer=$2 and publisher=$1 and not accepted", pair);
              break;
            case "remove":
              await query("delete from lumi.follows where viewer=$2 and publisher=$1", pair);
              break;
            case "unfollow":
              await query("delete from lumi.follows where viewer=$1 and publisher=$2", pair);
              break;
          }
        }
        // A mutual connection can survive the removal of one direction.
        // Once the last edge disappears, a future request starts unlabeled.
        if (["block", "remove", "decline", "unfollow"].includes(change.action)) {
          await query(`delete from lumi.friend_labels
            where ((owner=$1 and target=$2) or (owner=$2 and target=$1))
            and not exists (select 1 from lumi.follows where
              (viewer=$1 and publisher=$2) or (viewer=$2 and publisher=$1))`, pair);
        }
        return friends(query, owner);
      });
    },
    ranking(owner: string, code: string): Promise<FriendRanking> {
      return db.transaction(async (query) => {
        const other = (await lock(query, owner, code))!;
        await allowed(query, owner, other.owner);
        const [row] = await query<{ ranked: string[] }>(
          `select a.ranking as ranked from lumi.follows f join lumi.accounts a on f.publisher=a.owner
           where f.viewer=$1 and f.publisher=$2 and f.accepted`, [owner, other.owner]);
        if (!row) throw notFound();
        return { code, ranked: row.ranked };
      });
    },
    report(owner: string, report: Report) {
      return db.transaction(async (query) => {
        const other = (await lock(query, owner, report.code))!;
        // Keep one place in the queue. A new abuse report can raise the
        // severity of an open item without moving it behind newer reports.
        await query(`insert into lumi.reports(reporter,target,reason) values($1,$2,$3)
           on conflict (reporter,target) do update set reason=excluded.reason,
             created_at=case when lumi.reports.resolution is null then lumi.reports.created_at else now() end,
             resolution=null
           where lumi.reports.resolution is not null
             or (excluded.reason='abuse' and lumi.reports.reason<>'abuse')`, [owner, other.owner, report.reason]);
      });
    },
    erase(owner: string, proof: string, expires: number) {
      return db.transaction(async (query) => {
        await query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [owner]);
        if (Date.now() >= expires * 1000) throw new Problem(401, "reauthenticate");
        await query("select lumi.prune_erasures()");
        await query(`insert into lumi.erasures(owner,retry_hash,retry_until) values($1,$2,to_timestamp($3))
          on conflict (owner) do update set retry_hash=excluded.retry_hash, retry_until=excluded.retry_until`,
          [owner, proof, expires]);
        await query("delete from lumi.accounts where owner=$1", [owner]);
      });
    },
    hasErasure(owner: string, proof: string) {
      return db.transaction(async (query) => (await query(
        "select 1 from lumi.erasures where owner=$1 and retry_hash=$2 and retry_until > now()", [owner, proof],
      )).length === 1);
    },
    confirmErasure(owner: string) {
      return db.transaction(async (query) => {
        await query("update lumi.erasures set confirmed_at=now() where owner=$1 and confirmed_at is null", [owner]);
      });
    },
  };
}
