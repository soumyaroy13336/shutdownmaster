-- Master_Shutdown Supabase Schema (Applied via MCP migrations)
-- Project: master-shutdown (pkgvjmgvyetjrlnyxfrh, ap-south-1)

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text unique,
  phone text unique,
  role text not null default 'user' check (role in ('admin', 'hr', 'planning', 'user')),
  designation text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon;
grant select, insert, update on public.profiles to authenticated;

create table if not exists public.auth_logs (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  event text not null,
  identifier text not null default '',
  method text not null default '',
  created_at timestamptz not null default now()
);

alter table public.auth_logs enable row level security;
revoke all on public.auth_logs from public, anon;
grant select, insert on public.auth_logs to authenticated;
