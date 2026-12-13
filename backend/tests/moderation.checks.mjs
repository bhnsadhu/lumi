import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { after, before, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { connectionOptions, moderate } from "../moderate.mjs";

const sql = new PGlite();
const code = "c".repeat(16);
const args = (action, row) => [action, "--target", row.target, "--confirm", row.confirmation];
const run = (argv = []) => moderate(sql, argv);
const select = async (query) => (await sql.query(query)).rows;

before(async () => {
  await sql.exec(await readFile(new URL("../schema.sql", import.meta.url), "utf8"));
  await sql.exec("create role lumi_moderator");
  await sql.exec(await readFile(new URL("../moderator-grants.sql", import.meta.url), "utf8"));
});
beforeEach(async () => {
  await sql.exec(`
    reset role;
    truncate lumi.accounts cascade;
    insert into lumi.accounts(owner,code,library)
      select repeat(i,64), repeat(i,16), '{"notes":{"arrival":"private"}}'
      from unnest(array['a','b','c','d']) as i;
    insert into lumi.reports(reporter,target,reason,created_at) values
      (repeat('a',64),repeat('c',64),'other','2026-01-01 00:00:00.001001+00'),
      (repeat('b',64),repeat('c',64),'spam','2026-01-02'),
      (repeat('a',64),repeat('d',64),'abuse','2026-01-03');
    set role lumi_moderator;`);
});
after(() => sql.close());

test("lists the oldest 50 pending reports read-only and exposes only review fields", async () => {
  await sql.exec(`
    reset role;
    insert into lumi.accounts(owner,code)
      select md5(i::text)||md5(i::text), left(md5(i::text),16) from generate_series(1,55) i;
    insert into lumi.reports(reporter,target,reason,created_at)
      select md5(i::text)||md5(i::text), repeat('c',64), 'other','2026-02-01' from generate_series(1,55) i;
    set role lumi_moderator;`);
  const rows = await moderate({ query(query, params) {
    if (query.startsWith("begin")) assert.equal(query, "begin read only");
    return sql.query(query, params);
  } });
  assert.equal(rows.length, 50);
  assert.deepEqual(rows, await run(["list"]));
  assert.deepEqual(rows.slice(0, 3).map((r) => r.reason), ["other", "spam", "abuse"]);
  assert.equal(new Set(rows.map((r) => r.confirmation)).size, 50);
  assert.equal(rows[0].target, code);
  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), ["confirmation", "created_at", "reason", "suspended", "target"]);
    assert.match(row.confirmation, /^[0-9a-f]{64}$/);
  }
});

test("moderator cannot inspect private data, remove accounts, edit reports or alter friend codes", async () => {
  for (const query of ["select library from lumi.accounts", "select ranking from lumi.accounts",
    "select name from lumi.friend_labels", "delete from lumi.accounts", "update lumi.accounts set code=code",
    "update lumi.reports set reason='abuse'", "delete from lumi.reports"]) {
    await assert.rejects(sql.query(query), { code: "42501" });
  }
  await sql.exec("reset role");
  await assert.rejects(run(), /dedicated moderator/);
});

test("dismissal and resolution close only the confirmed report and cannot be replayed", async () => {
  const [first, second] = await run();
  assert.deepEqual(await run(args("dismiss", first)), { target: code, resolution: "dismissed" });
  await assert.rejects(run(args("resolve", first)), /No change/);
  assert.deepEqual(await run(args("resolve", second)), { target: code, resolution: "resolved" });
  assert.equal((await run()).length, 1);
  assert.deepEqual(await select("select resolution from lumi.reports order by created_at"),
    [{ resolution: "dismissed" }, { resolution: "resolved" }, { resolution: null }]);
  assert.deepEqual(await select("select code from lumi.accounts where suspended"), []);
});

test("suspension is atomic and changes confirmations for the remaining reports on that account", async () => {
  const [first, second, third] = await run();
  const command = args("suspend", first);
  await assert.rejects(moderate({ query(query, params) {
    if (query.startsWith("update lumi.accounts")) throw new Error("interrupted");
    return sql.query(query, params);
  } }, command), /interrupted/);
  assert.deepEqual(await run(), [first, second, third]);
  assert.deepEqual(await run(command), { target: code, resolution: "suspended" });
  assert.deepEqual(await select("select code from lumi.accounts where suspended"), [{ code }]);
  assert.deepEqual(await select("select reason from lumi.reports where resolution='suspended'"), [{ reason: "other" }]);
  const [pending, unrelated] = await run();
  assert.equal(pending.suspended, true);
  assert.deepEqual(unrelated, third);
  await assert.rejects(run(args("resolve", second)), /No change/);
  await assert.rejects(run(args("suspend", pending)), /No change/);
  await run(args("resolve", pending));
  assert.deepEqual(await run(), [third]);
});

test("rejects wrong targets, malformed or blanket commands and changed severity, time or owner", async () => {
  const [first] = await run();
  for (const argv of [["suspend"], ["resolve", "--all"], [...args("dismiss", first), "--all"],
    args("dismiss", { ...first, target: "*" }), args("suspend", { ...first, confirmation: "invalid" })]) {
    await assert.rejects(run(argv), /Usage/);
  }
  await assert.rejects(run(args("suspend", { ...first, target: "d".repeat(16) })), /No change/);
  for (const change of [
    "update lumi.reports set reason='abuse'",
    "update lumi.reports set created_at=created_at + interval '1 microsecond'",
    `delete from lumi.accounts where code=repeat('c',16);
     insert into lumi.accounts(owner,code) values (repeat('f',64),repeat('c',16));
     insert into lumi.reports(reporter,target,reason,created_at)
       values (repeat('a',64),repeat('f',64),'abuse','2026-01-01 00:00:00.001002+00')`,
  ]) {
    const [before] = await run();
    await sql.exec("reset role; " + change + "; set role lumi_moderator");
    await assert.rejects(run(args("suspend", before)), /No change/);
  }
  assert.deepEqual(await select("select code from lumi.accounts where suspended"), []);
});

test("requires the dedicated TLS login without URL option overrides or secret-bearing errors", () => {
  const url = "postgresql://lumi_moderator:private%23password@db.example.test/lumi";
  const options = connectionOptions(url + "?sslmode=require&channel_binding=require");
  assert.equal(options.password, "private#password");
  assert.deepEqual(options.ssl, { rejectUnauthorized: true, servername: "db.example.test" });
  assert.equal(options.connectionString, undefined);
  for (const value of [undefined, "garbage", url.replace("lumi_moderator", "lumi_api"),
    url + "?sslmode=disable", url + "?sslmode=require&sslmode=verify-full", url + "?host=other",
    url + "?ssl=0", url.replace("postgresql:", "http:")]) {
    assert.throws(() => connectionOptions(value), /LUMI_MODERATOR_DATABASE_URL/);
  }
  const result = spawnSync(process.execPath, [fileURLToPath(new URL("../moderate.mjs", import.meta.url))],
    { env: { LUMI_MODERATOR_DATABASE_URL: url + "?sslmode=disable" }, encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /LUMI_MODERATOR_DATABASE_URL/);
  assert.doesNotMatch(result.stderr, /private|password|db\.example\.test/);
});
