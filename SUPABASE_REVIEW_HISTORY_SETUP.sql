-- ============================================================
--  中史溫習問答卡 · 課題完成日期與多輪溫習紀錄設定
--  前置條件：已執行 SUPABASE_SETUP.sql 及 SUPABASE_TEACHER_SETUP.sql
--  使用方法：Supabase 後台 → SQL Editor → New query → 貼上全部內容 → Run
--  此腳本具冪等性，可重複執行；不會影響既有資料表與 RLS 規則。
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1. 課題完成／重溫紀錄表 public.topic_completions
-- ------------------------------------------------------------
create table if not exists public.topic_completions (
  id                 uuid        primary key default gen_random_uuid(),
  user_id            uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  topic_id           text        not null check (char_length(topic_id) between 1 and 64),
  completed_at       timestamptz not null default now(),
  total_cards        integer     not null default 0 check (total_cards >= 0),
  mastered_count     integer     not null default 0 check (mastered_count >= 0),
  needs_review_count integer     not null default 0 check (needs_review_count >= 0),
  completion_type    text        not null default 'full_round' check (completion_type in ('initial_mastery', 'full_round'))
);

comment on table public.topic_completions is '學生課題完成日期與多輪重溫紀錄（保留完整學習軌跡，不可由前端刪除）';

create index if not exists idx_topic_completions_user_topic
  on public.topic_completions (user_id, topic_id, completed_at desc);

-- 啟用 RLS：學生僅可查詢及新增自己的紀錄（不可修改或刪除歷史軌跡）
alter table public.topic_completions enable row level security;

revoke all on public.topic_completions from anon;
revoke update, delete, truncate on public.topic_completions from authenticated;
grant select, insert on public.topic_completions to authenticated;

drop policy if exists "topic_completions_select_own" on public.topic_completions;
drop policy if exists "topic_completions_insert_own" on public.topic_completions;

create policy "topic_completions_select_own" on public.topic_completions
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "topic_completions_insert_own" on public.topic_completions
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

-- ------------------------------------------------------------
-- 2. 老師後台專用查詢函式（SECURITY DEFINER，強制檢查老師身份）
--    自動排除 public.teachers 內的老師帳號
-- ------------------------------------------------------------
create or replace function public.teacher_get_all_topic_completions()
returns table (
  id                 uuid,
  user_id            uuid,
  topic_id           text,
  completed_at       timestamptz,
  total_cards        integer,
  mastered_count     integer,
  needs_review_count integer,
  completion_type    text
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
#variable_conflict use_column
begin
  if not exists (select 1 from public.teachers t where t.user_id = auth.uid()) then
    raise exception 'Unauthorized';
  end if;

  return query
    select
      tc.id,
      tc.user_id,
      tc.topic_id,
      tc.completed_at,
      tc.total_cards,
      tc.mastered_count,
      tc.needs_review_count,
      tc.completion_type
    from public.topic_completions tc
    where not exists (select 1 from public.teachers t2 where t2.user_id = tc.user_id)
    order by tc.completed_at desc, tc.id;
end;
$$;

revoke all on function public.teacher_get_all_topic_completions() from public, anon;
grant execute on function public.teacher_get_all_topic_completions() to authenticated;

-- 完成！可在 Table Editor 確認 topic_completions 資料表已建立並標示 RLS enabled。
