-- Mass Diamond private domain workspaces.
-- These records are private to their owner until a separately reviewed public
-- marketplace/publishing workflow is implemented.

create table if not exists public.workspace_records (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  domain text not null check (domain in (
    'education', 'trade', 'marketplace', 'business', 'real_estate', 'advertising'
  )),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  status text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists workspace_records_owner_domain_updated_idx
  on public.workspace_records (owner_id, domain, updated_at desc);

alter table public.workspace_records enable row level security;

grant select, insert, update, delete on public.workspace_records to authenticated;
revoke all on public.workspace_records from anon, public;

drop policy if exists workspace_records_select_own on public.workspace_records;
create policy workspace_records_select_own
  on public.workspace_records for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists workspace_records_insert_own on public.workspace_records;
create policy workspace_records_insert_own
  on public.workspace_records for insert to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists workspace_records_update_own on public.workspace_records;
create policy workspace_records_update_own
  on public.workspace_records for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists workspace_records_delete_own on public.workspace_records;
create policy workspace_records_delete_own
  on public.workspace_records for delete to authenticated
  using (owner_id = (select auth.uid()));

create or replace function public.workspace_records_set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function public.workspace_records_set_updated_at() from public, anon, authenticated;
drop trigger if exists workspace_records_set_updated_at on public.workspace_records;
create trigger workspace_records_set_updated_at
  before update on public.workspace_records
  for each row execute function public.workspace_records_set_updated_at();
