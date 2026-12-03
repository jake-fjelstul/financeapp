-- Initial Supabase Schema for Ledger Personal Finance

-- 1. User Profiles (synced from auth.users for both Email & Google OAuth)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  first_name text not null default '',
  last_name text not null default '',
  avatar_url text,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

-- 2. Accounts
create table if not exists public.accounts (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  type text not null default 'CHECKING' check (type in ('CHECKING', 'SAVINGS', 'CREDIT', 'INVESTMENT', 'CASH')),
  starting_balance numeric(14, 2) not null default 0,
  archived boolean not null default false,
  created_at date not null default current_date
);

create unique index if not exists accounts_user_lower_name_uidx
  on public.accounts (user_id, lower(name));

alter table public.accounts enable row level security;

create policy "Users can manage own accounts"
  on public.accounts for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3. Transactions
create table if not exists public.transactions (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default 'Untitled',
  amount numeric(14, 2) not null check (amount >= 0),
  type text not null check (type in ('income', 'expense', 'transfer')),
  category text not null default 'Uncategorized',
  account text not null,
  to_account text,
  date date not null default current_date,
  notes text default '',
  is_recurring boolean not null default false,
  recurring_frequency text check (recurring_frequency in ('WEEKLY', 'BIWEEKLY', 'MONTHLY', 'YEARLY')),
  external_id text,
  created_at timestamptz not null default now()
);

create index if not exists transactions_user_date_idx
  on public.transactions (user_id, date desc);

create unique index if not exists transactions_user_external_id_uidx
  on public.transactions (user_id, external_id)
  where external_id is not null;

alter table public.transactions enable row level security;

create policy "Users can manage own transactions"
  on public.transactions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Budgets
create table if not exists public.budgets (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  month_key text not null check (month_key ~ '^\d{4}-\d{2}$'),
  expected_income numeric(14, 2) not null default 0,
  categories jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (user_id, month_key)
);

alter table public.budgets enable row level security;

create policy "Users can manage own budgets"
  on public.budgets for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 5. Savings Goals
create table if not exists public.goals (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  text text not null,
  steps jsonb,
  timeframe text,
  target_amount numeric(14, 2),
  current_amount numeric(14, 2) not null default 0,
  target_date date,
  completed boolean not null default false,
  created_at date not null default current_date,
  completed_at date
);

alter table public.goals enable row level security;

create policy "Users can manage own goals"
  on public.goals for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 6. Plaid Connections (client-visible metadata) + Secrets (service-role only)
create table if not exists public.plaid_connections (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id text not null,
  institution_name text not null,
  institution_id text default '',
  sync_cursor text,
  last_synced_at timestamptz,
  demo_mode boolean not null default false,
  created_at date not null default current_date
);

alter table public.plaid_connections enable row level security;

create policy "Users can manage own plaid connections"
  on public.plaid_connections for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.plaid_secrets (
  connection_id bigint primary key references public.plaid_connections(id) on delete cascade,
  access_token text not null
);

alter table public.plaid_secrets enable row level security;
-- Intentionally no RLS policies on plaid_secrets: only Edge Functions using service_role key can read/write access tokens.

-- 7. Account Rename Helper (atomically updates account + matching transaction references)
create or replace function public.rename_user_account(
  p_account_id bigint,
  p_new_name text,
  p_new_type text default null,
  p_new_starting_balance numeric default null,
  p_archived boolean default null
)
returns public.accounts
language plpgsql
security invoker
as $$
declare
  v_user_id uuid := auth.uid();
  v_existing public.accounts;
  v_old_name text;
  v_trimmed_name text := trim(coalesce(p_new_name, ''));
begin
  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;

  select * into v_existing
  from public.accounts
  where id = p_account_id and user_id = v_user_id;

  if not found then
    raise exception 'Account not found';
  end if;

  v_old_name := v_existing.name;

  if v_trimmed_name <> '' and lower(v_trimmed_name) <> lower(v_old_name) then
    if exists (
      select 1 from public.accounts
      where user_id = v_user_id and lower(name) = lower(v_trimmed_name) and id <> p_account_id
    ) then
      raise exception 'Another account with this name already exists';
    end if;

    update public.transactions
    set account = v_trimmed_name
    where user_id = v_user_id and lower(account) = lower(v_old_name);

    update public.transactions
    set to_account = v_trimmed_name
    where user_id = v_user_id and to_account is not null and lower(to_account) = lower(v_old_name);
  end if;

  update public.accounts
  set
    name = case when v_trimmed_name <> '' then v_trimmed_name else name end,
    type = coalesce(p_new_type, type),
    starting_balance = coalesce(p_new_starting_balance, starting_balance),
    archived = coalesce(p_archived, archived)
  where id = p_account_id and user_id = v_user_id
  returning * into v_existing;

  return v_existing;
end;
$$;

-- 8. Auto-provision profile + default accounts on user signup (Email or Google OAuth)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_first text;
  v_last text;
  v_full text;
begin
  v_full := coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    ''
  );

  v_first := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'first_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'firstName'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'given_name'), ''),
    nullif(split_part(trim(v_full), ' ', 1), ''),
    ''
  );

  v_last := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'last_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'lastName'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'family_name'), ''),
    ''
  );

  insert into public.profiles (id, email, first_name, last_name, avatar_url)
  values (
    new.id,
    new.email,
    v_first,
    v_last,
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do update
    set email = excluded.email,
        first_name = case when public.profiles.first_name = '' then excluded.first_name else public.profiles.first_name end,
        last_name = case when public.profiles.last_name = '' then excluded.last_name else public.profiles.last_name end,
        avatar_url = coalesce(excluded.avatar_url, public.profiles.avatar_url);

  insert into public.accounts (user_id, name, type, starting_balance)
  values
    (new.id, 'Checking', 'CHECKING', 0),
    (new.id, 'Savings', 'SAVINGS', 0),
    (new.id, 'Investing', 'INVESTMENT', 0)
  on conflict do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
