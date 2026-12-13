import pg from "pg";

class OperatorError extends Error {}
const usage = "Usage: node backend/moderate.mjs [list | (dismiss|resolve|suspend) --target CODE --confirm CONFIRMATION]";
const stale = "No change. List pending reports and review the current target and report again.";
const resolutions = new Map([["dismiss", "dismissed"], ["resolve", "resolved"], ["suspend", "suspended"]]);

export function connectionOptions(value) {
  try {
    const url = new URL(value);
    const database = decodeURIComponent(url.pathname.slice(1));
    const password = decodeURIComponent(url.password);
    if (!["postgresql:", "postgres:"].includes(url.protocol) || !/^[a-z0-9.-]+$/i.test(url.hostname)
      || url.username !== "lumi_moderator" || !password || password.includes("\0") || url.port === "0"
      || !/^[a-z0-9_-]+$/i.test(database) || url.hash) throw new Error();
    for (const [key, option] of url.searchParams) {
      if (url.searchParams.getAll(key).length !== 1 ||
        !(key === "sslmode" && ["require", "verify-full"].includes(option)
        || key === "channel_binding" && option === "require")) throw new Error();
    }
    // Do not let pg's connection-string parser replace certificate verification.
    return {
      host: url.hostname, port: Number(url.port || 5432), user: url.username, password, database,
      ssl: { rejectUnauthorized: true, servername: url.hostname }, enableChannelBinding: true,
      application_name: "lumi-moderation", connectionTimeoutMillis: 5000,
    };
  } catch {
    throw new OperatorError("Set LUMI_MODERATOR_DATABASE_URL to a valid TLS URL for lumi_moderator.");
  }
}

function command(argv) {
  if (!argv.length || (argv.length === 1 && argv[0] === "list")) return null;
  const [action, targetFlag, target, confirmFlag, confirmation] = argv;
  if (argv.length !== 5 || !resolutions.has(action) || targetFlag !== "--target" || confirmFlag !== "--confirm"
    || !/^[0-9a-f]{16}$/.test(target) || !/^[0-9a-f]{64}$/.test(confirmation)) throw new OperatorError(usage);
  return { target, confirmation, resolution: resolutions.get(action) };
}

// Bind a decision to one pending report and account without returning either owner ID.
// Keep microsecond precision in Postgres, including when a report is reopened.
const proof = `encode(sha256(convert_to(jsonb_build_array(
  r.reporter, r.target, a.code, a.suspended, r.reason, (extract(epoch from r.created_at)*1000000)::bigint
)::text, 'UTF8')), 'hex')`;

async function decide(client, { target, confirmation, resolution }) {
  // Match the app's lock order, account before report.
  const account = await client.query("select suspended from lumi.accounts where code=$1 for update", [target]);
  if (account.rows.length !== 1 || (resolution === "suspended" && account.rows[0].suspended)) {
    throw new OperatorError(stale);
  }
  const report = await client.query(`update lumi.reports r set resolution=$3 from lumi.accounts a
    where a.code=$1 and a.owner=r.target and r.resolution is null and ${proof}=$2 returning 1`,
  [target, confirmation, resolution]);
  if (report.rows.length !== 1) throw new OperatorError(stale);
  if (resolution === "suspended") {
    const accountChange = await client.query(
      "update lumi.accounts set suspended=true where code=$1 and not suspended returning 1", [target]);
    if (accountChange.rows.length !== 1) throw new OperatorError(stale);
  }
  return { target, resolution };
}

export async function moderate(client, argv = []) {
  const decision = command(argv);
  await client.query(decision ? "begin" : "begin read only");
  try {
    await client.query("set local statement_timeout = '5s'");
    const role = await client.query("select current_user as role");
    if (role.rows[0].role !== "lumi_moderator") throw new OperatorError("Use the dedicated moderator role.");
    const result = decision ? await decide(client, decision) : (await client.query(`
      select a.code as target, a.suspended, r.reason, r.created_at, ${proof} as confirmation
      from lumi.reports r join lumi.accounts a on a.owner=r.target
      where r.resolution is null order by r.created_at, a.code, confirmation limit 50`)).rows;
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  }
}

async function main(argv) {
  if (argv.length === 1 && argv[0] === "--help") return console.log(usage);
  command(argv);
  const client = new pg.Client(connectionOptions(process.env.LUMI_MODERATOR_DATABASE_URL));
  client.on("error", () => { process.exitCode = 1; });
  try {
    await client.connect();
    console.log(JSON.stringify(await moderate(client, argv), null, 2));
  } finally {
    await client.end();
  }
}

if (import.meta.main) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof OperatorError ? error.message : "Database operation failed. List again before retrying.");
    process.exitCode = 1;
  });
}
