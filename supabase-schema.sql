-- Run this entire script in Supabase: SQL Editor -> New query -> Run.
-- Public visitors can see booked date/time only. They cannot read customer details
-- or cancellation tokens. Booking and cancellation happen through secure RPCs.

create table if not exists public.reservations (
  id uuid primary key default gen_random_uuid(),
  booking_date date not null,
  "time" text not null,
  status text not null default 'booked' check (status in ('booked','cancelled')),
  customer_name text not null,
  cancel_token uuid not null,
  created_at timestamptz not null default now()
);

-- A date/time can have only one active booking. Cancellation releases the slot.
create unique index if not exists one_active_booking_per_slot
on public.reservations (booking_date, "time")
where status = 'booked';

alter table public.reservations enable row level security;
revoke all on public.reservations from anon, authenticated;

-- Public availability exposes only active dates and times, never customer data.
drop view if exists public.booked_slots;
create view public.booked_slots
with (security_barrier = true)
as
select booking_date, "time"
from public.reservations
where status = 'booked';

grant select on public.booked_slots to anon, authenticated;

-- Safely create a booking. The unique index prevents simultaneous duplicate bookings.
create or replace function public.create_odd_job_reservation(
  requested_date date,
  requested_time text,
  customer_name text,
  supplied_cancel_token uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare new_id uuid;
begin
  if requested_date < current_date then
    raise exception 'Please choose a future date.';
  end if;
  if extract(isodow from requested_date) not in (1,4,5) then
    raise exception 'Bookings are available Monday, Thursday, and Friday only.';
  end if;
  if requested_time not in ('4:30 PM','5:00 PM','5:30 PM','Flexible (4:30–6:00 PM)') then
    raise exception 'That time is not available.';
  end if;
  insert into public.reservations (booking_date, "time", status, customer_name, cancel_token)
  values (requested_date, requested_time, 'booked', customer_name, supplied_cancel_token)
  returning id into new_id;
  return new_id;
end;
$$;

revoke all on function public.create_odd_job_reservation(date, text, text, uuid) from public;
grant execute on function public.create_odd_job_reservation(date, text, text, uuid) to anon, authenticated;

-- Only the matching random token can cancel a reservation.
create or replace function public.cancel_odd_job_reservation(
  reservation_id uuid,
  supplied_cancel_token uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare changed_count integer;
begin
  update public.reservations
  set status = 'cancelled'
  where id = reservation_id
    and cancel_token = supplied_cancel_token
    and status = 'booked';
  get diagnostics changed_count = row_count;
  return changed_count = 1;
end;
$$;

revoke all on function public.cancel_odd_job_reservation(uuid, uuid) from public;
grant execute on function public.cancel_odd_job_reservation(uuid, uuid) to anon, authenticated;
