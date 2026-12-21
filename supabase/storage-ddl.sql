-- ============================================================================
-- 게토(GETO) 피시방 매니지먼트 — 🧊 냉장고 지도(저장 위치 핀) 마이그레이션
-- 기존 스키마(supabase/schema.sql)가 적용된 Supabase 프로젝트의 SQL Editor 에서 실행하세요.
-- idempotent: 여러 번 실행해도 기존 핀 편집 내용은 덮어쓰지 않습니다.
-- 구성
--  1. storage_zones  : 구역(냉장고/선반) + 사진 URL
--  2. storage_pins   : 저장 위치 핀 (x·y 0~100%, label, memo, color, updated_at, updated_by)
--  3. RLS            : 읽기 공개(SELECT), 쓰기는 Next.js 서버(service_role)만
--  4. revisions      : entity_type 에 'storage' 허용 → 기여자 명예의 전당 연동
--  5. contributor_stats 뷰 : storage_edits 컬럼 추가
--  6. 초기 시드      : 정수기 옆 냉장고(8핀) + 주방 냉장고(22핀)
-- ============================================================================

-- ── 1. storage_zones ─────────────────────────────────────────────────────────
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

-- ── 2. storage_pins ──────────────────────────────────────────────────────────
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

-- ── 3. revisions.entity_type 에 'storage' 추가 ───────────────────────────────
do $$
declare
  c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'revisions'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%entity_type%'
  loop
    execute format('alter table public.revisions drop constraint %I', c.conname);
  end loop;
  alter table public.revisions
    add constraint revisions_entity_type_check
    check (entity_type in ('menu','guideline','storage'));
end $$;

-- ── 4. 기여자 집계 뷰 (storage_edits 추가) ───────────────────────────────────
drop view if exists public.contributor_stats;
create view public.contributor_stats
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


select (select count(*) from storage_zones) as zones, (select count(*) from storage_pins) as pins;
