-- Run once in the SQL Editor of your existing Sacred Grace Supabase project.
-- Creates only a new table; existing profiles, community, and Line Art Rescue are untouched.
begin;
create table if not exists public.site_feedback (
    id uuid primary key default gen_random_uuid(),
    created_at timestamptz not null default now(),
    category text not null check (category in (
        'image_problem','download_problem','website_problem','artwork_request',
        'feature_request','experience','other'
    )),
    rating smallint check (rating between 1 and 5),
    message text not null check (char_length(btrim(message)) between 5 and 2000),
    email text check (char_length(email) <= 254),
    page_id integer check (page_id between 1 and 1000000),
    page_name text check (char_length(page_name) <= 160),
    status text not null default 'new' check (status in ('new','reviewed','resolved'))
);
alter table public.site_feedback enable row level security;
-- No anonymous or authenticated browser access. Only the verified server endpoint writes here.
revoke all on table public.site_feedback from anon, authenticated;
grant insert, select, update on table public.site_feedback to service_role;
create index if not exists site_feedback_created_at_idx on public.site_feedback (created_at desc);
commit;
