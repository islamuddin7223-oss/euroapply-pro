create table cv_uploads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  sha256 text not null, kind text not null check (kind in ('pdf','docx')),
  original_name text not null, size int not null, scanned boolean not null,
  created_at timestamptz not null default now(),
  unique (user_id, sha256), unique (user_id, id)
);
create table cv_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  version int not null check (version > 0),
  language char(2) not null default 'en',
  data jsonb not null,
  source_upload_id uuid,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  unique (user_id, version),
  foreign key (user_id, source_upload_id) references cv_uploads (user_id, id)
);
-- versions are immutable; the only change allowed is approving a draft once
create function guard_cv() returns trigger language plpgsql as $$
begin
  if old.approved_at is not null or new.data <> old.data or new.version <> old.version then
    raise exception 'cv versions are immutable';
  end if;
  return new;
end $$;
create trigger cv_immutable before update on cv_versions for each row execute function guard_cv();
