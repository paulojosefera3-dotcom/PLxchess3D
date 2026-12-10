-- Run once in Supabase SQL Editor before configuring the server secrets.
-- The service-role key is only used by the Node server and must never enter VITE_*.
create table if not exists public.chessbound_accounts (
  username text primary key check (username = lower(username)),
  record jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.chessbound_accounts enable row level security;
revoke all on table public.chessbound_accounts from anon, authenticated;
grant select, insert, update, delete on table public.chessbound_accounts to service_role;

create or replace function public.chessbound_touch_account_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists chessbound_accounts_touch_updated_at on public.chessbound_accounts;
create trigger chessbound_accounts_touch_updated_at
before update on public.chessbound_accounts
for each row execute function public.chessbound_touch_account_updated_at();

