delete from sessions;
alter table sessions add created_at timestamptz not null default now(),
  add last_seen_at timestamptz not null default now();
create table login_attempts (key text primary key, failures int not null, reset_at timestamptz not null);
create function revoke_sessions() returns trigger language plpgsql as $$
begin delete from sessions where user_id = new.id; return new; end $$;
create trigger role_change after update of role on users for each row
  when (old.role is distinct from new.role) execute function revoke_sessions();
