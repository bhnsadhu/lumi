-- Run as the trusted schema owner after grants.sql, before deploying the API.
-- Safe to reapply to an existing database. Installation does not remove data.
begin;
create index if not exists confirmed_erasures on lumi.erasures(confirmed_at)
  where confirmed_at is not null;

-- Existing versions of the API stamp confirmation with an UPDATE. Preserve
-- that interface but prevent a backdated update from bypassing the grace period.
create or replace function lumi.stamp_erasure() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp
as $stamp$
begin
  new.confirmed_at := coalesce(old.confirmed_at, clock_timestamp());
  return new;
end;
$stamp$;
revoke all on function lumi.stamp_erasure() from public;
create or replace trigger stamp_erasure before update of confirmed_at on lumi.erasures
  for each row when (old.confirmed_at is distinct from new.confirmed_at)
  execute function lumi.stamp_erasure();

-- Only this fixed operation can remove a receipt. The API has no DELETE
-- privilege on erasures and cannot supply a cutoff, owner, or table name.
-- Six hours covers the recovery window and outlasts a one-hour ID token.
create or replace function lumi.prune_erasures() returns void
language sql security definer
set search_path = pg_catalog, pg_temp
as $cleanup$
  delete from lumi.erasures
    where confirmed_at <= statement_timestamp() - interval '6 hours'
      and (retry_until is null or retry_until <= statement_timestamp());
  update lumi.erasures set retry_hash = null, retry_until = null
    where retry_until <= statement_timestamp();
$cleanup$;
revoke all on function lumi.prune_erasures() from public;
grant execute on function lumi.prune_erasures() to lumi_api;
commit;
