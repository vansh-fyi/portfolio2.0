-- 013: unpublished edits for live posts, and redirects for renamed slugs
-- Run once (Supabase SQL editor or `supabase db push`) BEFORE deploying the code that uses it. Idempotent.
--
-- Both tables have row level security with no policies: only the service role can touch them.
-- Drafts are deliberately not a column on `posts`, whose published rows are publicly readable.

create table if not exists public.post_drafts (
  post_id    uuid primary key references public.posts(id) on delete cascade,
  fields     jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.post_slug_redirects (
  old_slug   text primary key,
  post_id    uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.post_drafts enable row level security;
alter table public.post_slug_redirects enable row level security;
