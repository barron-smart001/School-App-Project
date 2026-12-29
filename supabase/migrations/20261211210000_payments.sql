create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null references auth.users (id) on delete cascade,
  paystack_reference text not null unique,
  amount_kobo bigint not null check (amount_kobo > 0),
  currency text not null default 'NGN',
  status text not null default 'pending',
  email text,
  paid_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.payments enable row level security;

revoke all on table public.payments from public, anon;
grant select on table public.payments to authenticated;

create policy "Students can read their own payments"
  on public.payments
  for select
  to authenticated
  using ((select auth.uid()) = auth_user_id);

create or replace function public.update_payments_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger payments_updated_at
  before update on public.payments
  for each row execute function public.update_payments_updated_at();
