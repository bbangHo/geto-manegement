-- ============================================================================
-- 게토(GETO) 피시방 매니지먼트 — 알바 가이드 & 레시피 위키 Supabase 스키마
-- Supabase 대시보드 → SQL Editor 에 전체 붙여넣고 실행하세요.
--
-- 구성
--  1. menus        : 활성 156개 + 숨김 아카이브 메뉴 (레시피·단계·사진 포함 JSON)
--  2. guidelines   : 업무 가이드라인 탭
--  3. revisions    : 나무위키식 편집 역사 (author_name 으로 기여자 집계)
--  4. store_settings + verify_store_pin() : 매장 공용 PIN(초기값 7777) 검증 RPC
--  5. storage bucket 'menu-images' + 정책
--  6. contributor_stats 뷰 (기여자 명예의 전당 집계)
--
-- 보안 모델
--  - 읽기: anon key 로 누구나 (RLS SELECT 정책)
--  - 쓰기/업로드: Next.js 서버(/api/wiki, /api/upload)에서 PIN 세션 쿠키를 확인한 뒤
--    SUPABASE_SERVICE_ROLE_KEY 로만 수행 (service_role 은 RLS 우회)
--  - 따라서 anon 용 INSERT/UPDATE/DELETE 정책은 만들지 않습니다.
-- ============================================================================

-- ── 1. menus ────────────────────────────────────────────────────────────────
create table if not exists public.menus (
  id          text primary key,
  product_id  integer,
  name        text not null,
  category    text,
  price       integer,
  status      text not null default 'needs' check (status in ('full','packaged','needs')),
  archived    boolean not null default false,
  thumb       text,
  data        jsonb not null,
  updated_at  timestamptz not null default now()
);

create index if not exists menus_archived_idx on public.menus (archived);
create index if not exists menus_category_idx on public.menus (category);
create index if not exists menus_status_idx on public.menus (status);
create index if not exists menus_name_idx on public.menus (name);

alter table public.menus enable row level security;

drop policy if exists "menus_public_read" on public.menus;
create policy "menus_public_read"
  on public.menus for select
  to anon, authenticated
  using (true);

-- ── 2. guidelines ───────────────────────────────────────────────────────────
create table if not exists public.guidelines (
  id          text primary key,
  title       text not null,
  emoji       text default '📝',
  sort_order  integer not null default 0,
  data        jsonb not null,
  updated_at  timestamptz not null default now()
);

create index if not exists guidelines_sort_order_idx on public.guidelines (sort_order);

alter table public.guidelines enable row level security;

drop policy if exists "guidelines_public_read" on public.guidelines;
create policy "guidelines_public_read"
  on public.guidelines for select
  to anon, authenticated
  using (true);

-- ── 3. revisions (편집 역사 + 기여자) ────────────────────────────────────────
create table if not exists public.revisions (
  id            text primary key default gen_random_uuid()::text,
  entity_type   text not null check (entity_type in ('menu','guideline','storage')),
  entity_id     text not null,
  entity_title  text not null default '',
  action        text not null default '수정',
  author_name   text not null,
  photo_count   integer not null default 0,
  summary       text,
  snapshot      jsonb,
  created_at    timestamptz not null default now()
);

create index if not exists revisions_entity_idx on public.revisions (entity_type, entity_id);
create index if not exists revisions_created_at_idx on public.revisions (created_at desc);
create index if not exists revisions_author_idx on public.revisions (author_name);

alter table public.revisions enable row level security;

drop policy if exists "revisions_public_read" on public.revisions;
create policy "revisions_public_read"
  on public.revisions for select
  to anon, authenticated
  using (true);

-- ── 4. 매장 공용 PIN 검증 (초기 PIN: 7777) ───────────────────────────────────
create table if not exists public.store_settings (
  key    text primary key,
  value  text not null
);

alter table public.store_settings enable row level security;
-- 공개 SELECT 정책 없음 → anon key 로 해시를 읽을 수 없습니다.

insert into public.store_settings (key, value)
values ('edit_pin_sha256', encode(sha256(convert_to('7777', 'UTF8')), 'hex'))
on conflict (key) do nothing;

create or replace function public.verify_store_pin(p_pin text)
returns boolean
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1
    from public.store_settings
    where key = 'edit_pin_sha256'
      and value = encode(sha256(convert_to(coalesce(p_pin, ''), 'UTF8')), 'hex')
  );
$$;

revoke all on function public.verify_store_pin(text) from public;
grant execute on function public.verify_store_pin(text) to anon, authenticated;

-- PIN 변경 예시 (원하는 PIN으로 바꿀 때만 실행):
-- update public.store_settings
--    set value = encode(sha256(convert_to('새PIN', 'UTF8')), 'hex')
--  where key = 'edit_pin_sha256';

-- ── 5. Storage bucket + 정책 ────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'menu-images', 'menu-images', true, 8388608,
  array['image/jpeg','image/png','image/webp','image/gif','image/avif']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 누구나 이미지 읽기
drop policy if exists "menu_images_public_read" on storage.objects;
create policy "menu_images_public_read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'menu-images');

-- 업로드는 /api/upload (service_role) 로만 수행하므로 anon INSERT 정책은 두지 않습니다.
-- (service_role 은 RLS 를 우회하므로 별도 정책이 필요 없습니다.)

-- ── 6. 기여자 집계 뷰 (기여자 명예의 전당) ──────────────────────────────────
create or replace view public.contributor_stats
with (security_invoker = true)
as
select
  author_name,
  count(*)::int                                          as edits,
  coalesce(sum(photo_count), 0)::int                     as photo_count,
  count(*) filter (where entity_type = 'menu')::int      as menu_edits,
  count(*) filter (where entity_type = 'guideline')::int as guideline_edits,
  count(*) filter (where entity_type = 'storage')::int   as storage_edits,
  min(created_at)                                        as first_at,
  max(created_at)                                        as last_at
from public.revisions
where author_name not in ('매장 기본 매뉴얼', '초기 매뉴얼', '시스템')
group by author_name;

grant select on public.contributor_stats to anon, authenticated;

-- ── 참고: Realtime (선택) ───────────────────────────────────────────────────
-- 여러 알바생이 동시에 편집 결과를 새로고침 없이 받고 싶다면 아래를 실행하세요.
-- alter publication supabase_realtime add table public.menus;
-- alter publication supabase_realtime add table public.guidelines;
-- alter publication supabase_realtime add table public.revisions;


-- ── 7. 냉장고 지도 (저장 위치 핀) ────────────────────────────────────────────
-- 기존 프로젝트에 추가할 때는 supabase/storage.sql 을 실행하세요.
create table if not exists public.storage_zones (
  id          text primary key,
  name        text not null,
  description text,
  image_url   text not null,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists storage_zones_sort_order_idx on public.storage_zones (sort_order);

alter table public.storage_zones enable row level security;

drop policy if exists "storage_zones_public_read" on public.storage_zones;
create policy "storage_zones_public_read"
  on public.storage_zones for select
  to anon, authenticated
  using (true);

create table if not exists public.storage_pins (
  id          text primary key default gen_random_uuid()::text,
  zone_id     text not null references public.storage_zones(id) on delete cascade,
  label       text not null,
  memo        text,
  x           double precision not null check (x >= 0 and x <= 100),
  y           double precision not null check (y >= 0 and y <= 100),
  color       text not null default 'orange',
  created_by  text not null default '시스템',
  updated_by  text not null default '시스템',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists storage_pins_zone_idx on public.storage_pins (zone_id);
create index if not exists storage_pins_updated_at_idx on public.storage_pins (updated_at desc);

alter table public.storage_pins enable row level security;

drop policy if exists "storage_pins_public_read" on public.storage_pins;
create policy "storage_pins_public_read"
  on public.storage_pins for select
  to anon, authenticated
  using (true);

-- 초기 구역·핀 시드는 `npm run seed:storage` (scripts/seed-storage.mjs) 로 업로드합니다.
