-- Apply once with the migration role on a private branch. Only a server
-- connection can use this schema. Never expose these tables via the Data API.
-- Follow with grants.sql and erasure-retention.sql before starting the API.
begin;
create schema lumi;
revoke all on schema lumi from public;
create table lumi.accounts (
  owner text primary key check (owner ~ '^[0-9a-f]{64}$'),
  code text not null unique check (code ~ '^[0-9a-f]{16}$'),
  suspended boolean not null default false,
  revision integer not null default 0 check (revision >= 0),
  library jsonb not null default '{"ranked":[],"reactions":{},"watchlist":[],"notes":{},"likes":[],"following":[]}',
  clocks jsonb not null default '{}',
  ranking text[] not null default '{}' check (cardinality(ranking) <= 25)
);
create table lumi.receipts (
  owner text references lumi.accounts on delete cascade,
  request_id uuid not null,
  digest text not null,
  revision integer not null,
  primary key (owner, request_id),
  unique (owner, revision)
);
create table lumi.follows (
  viewer text references lumi.accounts on delete cascade,
  publisher text references lumi.accounts on delete cascade,
  accepted boolean not null default false,
  primary key (viewer, publisher),
  check (viewer <> publisher)
);
create index follows_publisher on lumi.follows(publisher, viewer);
create table lumi.friend_labels (
  owner text references lumi.accounts on delete cascade,
  target text references lumi.accounts on delete cascade,
  name text not null check (char_length(name) between 1 and 32 and name = btrim(name) and name !~ '[[:cntrl:]]'),
  primary key (owner, target),
  check (owner <> target)
);
create index friend_labels_target on lumi.friend_labels(target);
create table lumi.blocks (
  blocker text references lumi.accounts on delete cascade,
  blocked text references lumi.accounts on delete cascade,
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index blocks_target on lumi.blocks(blocked, blocker);
create table lumi.reports (
  reporter text references lumi.accounts on delete cascade,
  target text references lumi.accounts on delete cascade,
  reason text not null check (reason in ('spam','abuse','other')),
  created_at timestamptz not null default now(),
  resolution text check (resolution in ('dismissed','suspended','resolved')),
  primary key (reporter, target),
  check (reporter <> target)
);
create index pending_reports on lumi.reports(created_at) where resolution is null;
create index reports_target on lumi.reports(target);
-- Keep a one-way identifier across an interrupted provider deletion. A valid
-- old session must never recreate a profile after its data was erased.
create table lumi.erasures (
  owner text primary key,
  started_at timestamptz not null default now(),
  confirmed_at timestamptz,
  retry_hash text check (retry_hash ~ '^[0-9a-f]{64}$'),
  retry_until timestamptz,
  check ((retry_hash is null) = (retry_until is null))
);
create index expired_erasure_retries on lumi.erasures(retry_until) where retry_until is not null;
revoke all on all tables in schema lumi from public;
commit;
