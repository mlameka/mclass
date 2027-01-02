-- MCLASS Pesapal online admissions checkout.
-- Provider secrets are configured separately in Supabase Edge Function secrets.
alter table public.admissions_fee_payments drop constraint if exists admissions_fee_payments_payment_method_check;
alter table public.admissions_fee_payments add constraint admissions_fee_payments_payment_method_check
 check (payment_method = any(array['bank','mtn','airtel','card','other','pesapal']));

create table if not exists public.admissions_payment_gateway_orders(
 id uuid primary key default gen_random_uuid(),
 payment_id uuid not null references public.admissions_fee_payments(id) on delete cascade,
 provider text not null default 'pesapal' check(provider='pesapal'),
 merchant_reference text not null unique,
 order_tracking_id text unique,
 redirect_url text,
 provider_status text not null default 'initiated',
 provider_payload jsonb,
 amount numeric not null check(amount>0),
 currency text not null default 'UGX' check(currency='UGX'),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 provider_confirmed_at timestamptz,
 unique(payment_id,merchant_reference)
);
alter table public.admissions_payment_gateway_orders enable row level security;
revoke all on public.admissions_payment_gateway_orders from anon,authenticated;
grant all on public.admissions_payment_gateway_orders to service_role;
create index if not exists admissions_gateway_payment_idx
 on public.admissions_payment_gateway_orders(payment_id,created_at desc);
