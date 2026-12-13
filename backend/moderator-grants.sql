-- A separate operator login handles reports. It cannot read libraries or
-- private labels, remove accounts, edit rankings or mint new reports.
begin;
grant usage on schema lumi to lumi_moderator;
grant select (owner, code, suspended), update (suspended)
  on lumi.accounts to lumi_moderator;
grant select (reporter, target, reason, created_at, resolution), update (resolution)
  on lumi.reports to lumi_moderator;
commit;
