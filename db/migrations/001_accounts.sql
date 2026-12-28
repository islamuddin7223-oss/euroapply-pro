create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  password_hash text not null,
  role text not null default 'candidate' check (role in ('candidate','admin')),
  created_at timestamptz not null default now()
);
create table sessions (
  token_hash text primary key,
  user_id uuid not null references users on delete cascade,
  expires_at timestamptz not null
);
create index on sessions (user_id);
create table candidate_profiles (
  user_id uuid primary key references users on delete cascade,
  full_name text not null check (length(full_name) between 1 and 200),
  country_of_residence char(2),
  nationality char(2),
  phone text check (length(phone) <= 30),
  updated_at timestamptz not null default now()
);
create table audit_log (
  id bigint generated always as identity primary key,
  user_id uuid references users on delete set null,
  action text not null,
  at timestamptz not null default now()
);
create index on audit_log (user_id, at);
create table worker_nonces (nonce text primary key, at timestamptz not null default now());
