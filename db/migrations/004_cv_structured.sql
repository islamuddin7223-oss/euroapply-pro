alter table cv_uploads add deleted_at timestamptz;
alter table cv_uploads drop constraint cv_uploads_user_id_sha256_key;
create unique index cv_uploads_live_hash on cv_uploads (user_id, sha256) where deleted_at is null;

-- Queryable copy of each immutable version, filled by trigger so it cannot drift.
create domain cv_date as text check (value ~ '^$|^(19|20)[0-9]{2}(-(0[1-9]|1[0-2]))?$|^present$');
create table cv_personal (version_id uuid primary key references cv_versions on delete cascade,
  "fullName" text, email text, phone text, address text, nationality text, summary text);
create table cv_employment (version_id uuid references cv_versions on delete cascade, position int,
  "jobTitle" text, employer text, country text, "startDate" cv_date, "endDate" cv_date, responsibilities text,
  primary key (version_id, position));
create table cv_education (version_id uuid references cv_versions on delete cascade, position int,
  qualification text, institution text, country text, "startDate" cv_date, "endDate" cv_date,
  primary key (version_id, position));
create table cv_skills (version_id uuid references cv_versions on delete cascade, position int, name text,
  primary key (version_id, position));
create table cv_languages (version_id uuid references cv_versions on delete cascade, position int, name text, level text,
  primary key (version_id, position));
create table cv_certifications (version_id uuid references cv_versions on delete cascade, position int,
  name text, issuer text, date cv_date, primary key (version_id, position));
create table cv_training (version_id uuid references cv_versions on delete cascade, position int,
  name text, provider text, date cv_date, primary key (version_id, position));
create table cv_field_sources (version_id uuid references cv_versions on delete cascade, field text,
  source text not null, confidence numeric check (confidence between 0 and 1), primary key (version_id, field));

create function project_cv() returns trigger language plpgsql as $$
declare s text;
begin
  if new.data ? 'personal' then
    insert into cv_personal select * from jsonb_populate_record(null::cv_personal,
      (new.data->'personal') || jsonb_build_object('version_id', new.id));
    foreach s in array array['employment','education','skills','languages','certifications','training'] loop
      execute format('insert into cv_%s select (jsonb_populate_record(null::cv_%s,
        e || jsonb_build_object(''version_id'', $1, ''position'', n))).*
        from jsonb_array_elements($2) with ordinality t(e, n)', s, s) using new.id, new.data->s;
    end loop;
    insert into cv_field_sources select new.id, key, value->>'source', (value->>'confidence')::numeric
      from jsonb_each(new.data->'meta');
  end if;
  return new;
end $$;
create trigger cv_project after insert on cv_versions for each row execute function project_cv();
