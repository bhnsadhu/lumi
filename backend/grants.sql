-- Provision the unprivileged login lumi_api separately. Never grant it a
-- database owner role or add it to neon_superuser.
begin;
grant usage on schema lumi to lumi_api;
grant select, insert (owner, code), update (library, revision, ranking, clocks), delete on lumi.accounts to lumi_api;
grant select, insert, delete on lumi.receipts, lumi.blocks to lumi_api;
grant select, insert, update (accepted), delete on lumi.follows to lumi_api;
grant select, insert, update (name), delete on lumi.friend_labels to lumi_api;
grant select, insert (reporter, target, reason), update (reason, created_at, resolution) on lumi.reports to lumi_api;
grant select, insert (owner, retry_hash, retry_until), update (confirmed_at, retry_hash, retry_until)
  on lumi.erasures to lumi_api;
commit;
