-- ============================================================
--  中史溫習問答卡 · Supabase 資料庫設定
--  使用方法：Supabase 後台 → SQL Editor → New query → 貼上全部內容 → Run
--  此腳本可重複執行（不會刪除既有資料）
-- ============================================================

-- gen_random_uuid() 所需擴充（Supabase 預設已啟用）
create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1. 學生熟練度紀錄
-- ------------------------------------------------------------
create table if not exists public.user_progress (
  user_id          uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  card_id          text        not null check (char_length(card_id) between 1 and 100),
  status           text        not null check (status in ('mastered', 'needs_review')),
  review_count     integer     not null default 0 check (review_count >= 0),
  last_reviewed_at timestamptz not null default now(),
  primary key (user_id, card_id)
);

comment on table public.user_progress is '學生對每張問答卡（官方或自訂）的熟練度紀錄';

-- ------------------------------------------------------------
-- 2. 學生自訂問答卡
-- ------------------------------------------------------------
create table if not exists public.custom_cards (
  id          uuid        primary key default gen_random_uuid(),
  user_id     uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  topic_id    text        not null check (char_length(topic_id) between 1 and 64),
  question    text        not null check (char_length(btrim(question)) between 1 and 1000),
  answer      text        not null check (char_length(btrim(answer)) between 1 and 5000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.custom_cards is '學生個人自訂的問答卡';

create index if not exists custom_cards_user_id_idx on public.custom_cards (user_id, created_at);

-- 自動更新 updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists custom_cards_set_updated_at on public.custom_cards;
create trigger custom_cards_set_updated_at
  before update on public.custom_cards
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------
-- 3. Row Level Security：每位學生只能存取自己的紀錄
-- ------------------------------------------------------------
alter table public.user_progress enable row level security;
alter table public.custom_cards  enable row level security;

-- 未登入（anon）不可存取；已登入（authenticated）由 RLS 限制
revoke all on public.user_progress from anon;
revoke all on public.custom_cards  from anon;
grant select, insert, update, delete on public.user_progress to authenticated;
grant select, insert, update, delete on public.custom_cards  to authenticated;

-- user_progress 政策
drop policy if exists "user_progress_select_own" on public.user_progress;
drop policy if exists "user_progress_insert_own" on public.user_progress;
drop policy if exists "user_progress_update_own" on public.user_progress;
drop policy if exists "user_progress_delete_own" on public.user_progress;

create policy "user_progress_select_own" on public.user_progress
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "user_progress_insert_own" on public.user_progress
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "user_progress_update_own" on public.user_progress
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "user_progress_delete_own" on public.user_progress
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- custom_cards 政策
drop policy if exists "custom_cards_select_own" on public.custom_cards;
drop policy if exists "custom_cards_insert_own" on public.custom_cards;
drop policy if exists "custom_cards_update_own" on public.custom_cards;
drop policy if exists "custom_cards_delete_own" on public.custom_cards;

create policy "custom_cards_select_own" on public.custom_cards
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "custom_cards_insert_own" on public.custom_cards
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "custom_cards_update_own" on public.custom_cards
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "custom_cards_delete_own" on public.custom_cards
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 完成！可在 Table Editor 看到 user_progress 及 custom_cards 兩個資料表（顯示 RLS enabled）。
