-- ============================================================================
-- 게토(GETO) 피시방 매니지먼트 — 📊 화면 분석기 (page_events)
-- Supabase 대시보드 → SQL Editor 에서 실행하세요. (idempotent: 여러 번 실행해도 안전)
--
-- 구성
--  1. page_events : 화면 진입(enter) / 이탈(leave) 이벤트 append-only 로그
--  2. 인덱스      : 최근순 / 페이지별 최근순 / 세션별 시간순
--  3. RLS         : 활성화 + anon·authenticated 정책 없음
--                   → 읽기·쓰기 모두 Next.js 서버(/api/analytics)의 service_role 전용
--
-- 보안 모델
--  - anon key 로는 SELECT/INSERT 모두 불가 (정책을 만들지 않고 권한도 회수)
--  - 브라우저는 /api/analytics POST 로만 기록하고, 대시보드 조회도 서버 API를 통한다.
-- ============================================================================

-- ── 1. page_events ──────────────────────────────────────────────────────────
create table if not exists public.page_events (
  id          bigserial primary key,
  session_id  text not null,
  visitor_id  text not null,
  actor_name  text,
  device_type text not null default 'mobile' check (device_type in ('mobile', 'desktop')),
  event_type  text not null check (event_type in ('enter', 'leave')),
  path        text not null,
  from_path   text,
  duration_ms integer check (duration_ms is null or (duration_ms >= 0 and duration_ms <= 1800000)),
  created_at  timestamptz not null default now()
);

-- ── 2. 인덱스 ───────────────────────────────────────────────────────────────
create index if not exists page_events_created_at_idx on public.page_events (created_at desc);
create index if not exists page_events_path_created_at_idx on public.page_events (path, created_at desc);
create index if not exists page_events_session_created_at_idx on public.page_events (session_id, created_at asc);

-- ── 3. RLS + 권한 (서버 service_role 전용) ──────────────────────────────────
alter table public.page_events enable row level security;

drop policy if exists "page_events_public_read" on public.page_events;
drop policy if exists "page_events_public_insert" on public.page_events;

revoke all on public.page_events from anon, authenticated;
revoke all on sequence public.page_events_id_seq from anon, authenticated;
grant all on public.page_events to service_role;
grant usage, select on sequence public.page_events_id_seq to service_role;

comment on table public.page_events is '📊 화면 분석기 — 화면 진입(enter)·이탈(leave) 이벤트 append-only 로그 (서버 service_role 전용)';
