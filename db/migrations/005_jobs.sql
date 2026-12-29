create table job_sources (
  id uuid primary key default gen_random_uuid(),
  vendor text not null check (vendor in ('lever','greenhouse')),
  site text not null check (site ~ '^[A-Za-z0-9_-]{1,80}$'),
  region text not null default 'global' check (region in ('global','eu')),
  employer text not null check (length(employer) between 1 and 200),
  permission_evidence text,
  created_at timestamptz not null default now(),
  last_synced_at timestamptz,
  unique (vendor, site),
  check (vendor <> 'greenhouse' or length(coalesce(permission_evidence,'')) >= 20)
);
create table jobs (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references job_sources on delete cascade,
  external_id text not null, url text not null, title text not null, location text not null,
  salary text, description text not null,
  contract text not null check (contract in ('recibos_verdes','contractor','fixed_term','permanent','unclear')),
  contract_evidence text,
  sponsorship text not null check (sponsorship in ('stated_available','stated_unavailable','not_mentioned')),
  sponsorship_evidence text,
  fingerprint text not null,
  status text not null default 'listed' check (status in ('listed','removed')),
  first_seen_at timestamptz not null default now(), last_seen_at timestamptz not null default now(),
  unique (source_id, external_id)
);
create index on jobs (status, first_seen_at desc);
create index on jobs (fingerprint);
