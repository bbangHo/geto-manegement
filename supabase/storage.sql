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

-- ── 5. 초기 구역 시드 ────────────────────────────────────────────────────────
insert into public.storage_zones (id, name, description, image_url, sort_order)
values
  ('water-purifier-fridge', '정수기 옆 냉장고', '1~3단 바구니에 자주 쓰는 냉동 재료를 정리해 둔 냉장고예요. 핀을 눌러 저장 위치를 확인하고, 편집 모드에서 이름·위치를 옮길 수 있어요.', '/images/storage/water-purifier-fridge.jpg', 1),
  ('kitchen-fridge', '주방 냉장고', '위에서부터 4층 → 3층 → 2층 → 1층 구조예요. 소스류·조미료·핫도그빵이 층별로 정리돼 있어요.', '/images/storage/kitchen-fridge.jpg', 2),
  ('drink-fridge', '음료 냉장고', 'Aqua FINE 음료 냉장고예요. 우유·탄산음료와 제육 재료·아이스티 파우치가 정리돼 있어요.', '/images/storage/drink-fridge.jpg', 3)
on conflict (id) do nothing;

-- ── 6. 초기 핀 시드 ──────────────────────────────────────────────────────────
insert into public.storage_pins
  (id, zone_id, label, memo, x, y, color, created_by, updated_by, created_at, updated_at)
values
  ('zf-pin-01', 'water-purifier-fridge', '냉동 쫄면 등', '1단 왼쪽 바구니 · 냉동 쫄면과 면류', 30, 16.5, 'orange', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('zf-pin-02', 'water-purifier-fridge', '대패', '2단 왼쪽 바구니 · 대패삼겹살', 27.5, 43.5, 'rose', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('zf-pin-03', 'water-purifier-fridge', '마약 핫도그', '2단 왼쪽에서 두 번째 바구니', 39.8, 43.8, 'amber', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('zf-pin-04', 'water-purifier-fridge', '치즈스틱/소떡 등', '2단 가운데 바구니 · 치즈스틱·소떡', 52, 44.8, 'emerald', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('zf-pin-05', 'water-purifier-fridge', '소떡소떡', '3단 왼쪽 바구니', 33.5, 59.5, 'sky', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('zf-pin-06', 'water-purifier-fridge', '치킨류', '3단 왼쪽에서 두 번째 바구니 · 치킨(순한맛·매콤)', 44.5, 59.3, 'violet', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('zf-pin-07', 'water-purifier-fridge', '왕돈까스', '3단 가운데 바구니', 56, 59.3, 'orange', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('zf-pin-08', 'water-purifier-fridge', '수제비/떡국 등', '3단 오른쪽 바구니 · 수제비·떡국', 66, 60.3, 'rose', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-01', 'kitchen-fridge', '볶음김치', '4층 왼쪽 안쪽 · 볶음김치 — 통삼겹김치덮밥·통삼겹 불닭 김치덮밥·대패삼겹 비빔밥(2T)', 21.5, 9, 'rose', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-02', 'kitchen-fridge', '쌈장', '4층 안쪽(계란 뒤) · 쌈장 — 대패삼겹 비빔''밥''에 1T', 44, 8.5, 'violet', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-03', 'kitchen-fridge', '계란', '4층 왼쪽 계란판 · 계란후라이·스크램블·계란치즈토스트·덮밥용', 30, 15, 'amber', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-04', 'kitchen-fridge', '송송 썬 대파 (파썬거)', '4층 가운데 투명 통(흰 뚜껑) · 송송 썬 대파 — 덮밥·라면·국물 토핑', 57, 14, 'emerald', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-05', 'kitchen-fridge', '식빵', '4층 오른쪽 · 식빵 — 계란치즈토스트·토스트 메뉴용', 71, 14.5, 'orange', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-06', 'kitchen-fridge', '치즈 (슬라이스 치즈)', '4층 오른쪽 노란 포장 · 슬라이스 치즈 — 계란치즈토스트·짜계치·치즈불닭덮밥', 77, 21.5, 'amber', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-07', 'kitchen-fridge', '양배추 채썬 거', '3층 왼쪽 투명 통 · 양배추채 — 쫄면·쫄돈까스·통삼겹쫄면·비비고왕교자군만두+쫄면', 25, 42.5, 'emerald', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-08', 'kitchen-fridge', '어묵', '3층 왼쪽에서 두 번째 스테인리스 통 · 어묵 — 어묵우동', 34.5, 42, 'amber', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-09', 'kitchen-fridge', '숯불양념 소스', '3층 갈색 소스통 · 숯불양념 — 석쇠불고기덮밥(석쇠바베큐·석쇠매콤바베큐) 등', 47.5, 36.5, 'rose', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-10', 'kitchen-fridge', '마요 종류 소스 (갈릭·명란·스리라차)', '3층 주황 소스통 · 갈릭마요·명란마요·스리라차마요 — 명란마요 치킨 덮밥(명란마요 소스)·스리라차 치킨 마요덮밥', 55.8, 36.2, 'orange', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-11', 'kitchen-fridge', '머스타드', '3층 노란 짜는 통 · (소스)머스타드 — 감자핫도그·모짜렐라찰도그·핫도그 (냉장고 앞에서 담기)', 62.5, 39, 'amber', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-12', 'kitchen-fridge', '케찹', '3층 빨간 짜는 통 · (소스)케찹 — 핫도그·감자튀김·쫄돈까스 (냉장고 앞에서 담기)', 72.5, 39, 'rose', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-13', 'kitchen-fridge', '간장', '2층 왼쪽 초록 라벨 통 · 간장 — 데리야끼·제육·양념장 기본', 22.8, 54.5, 'violet', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-14', 'kitchen-fridge', '양념 소스통', '2층 왼쪽 갈색 소스통 · 제육덮밥·볶음밥·양념장용 양념 소스', 32, 55.5, 'rose', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-15', 'kitchen-fridge', '데리야끼 소스', '2층 갈색 소스통 · 마블데리야끼·마늘데리야끼 — 간장닭갈비덮밥·석쇠불고기덮밥·통삼겹김치덮밥·통삼겹 불닭 김치덮밥', 40, 55.5, 'orange', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-16', 'kitchen-fridge', '마요 소스', '2층 흰색 짜는 통 · 기본 마요 소스 — 치킨·스팸·참치·등심돈까스·치킨까스 마요덮밥', 43.5, 60.5, 'amber', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-17', 'kitchen-fridge', '김치볶음밥 소스', '2층 큰 투명 통(빨간 소스) · 스팸 김치볶음밥·대패삼겹 김치볶음밥·김치짜글이덮밥', 53, 56.5, 'rose', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-18', 'kitchen-fridge', '양파 다진 것', '2층 오른쪽 투명 통(숟가락 포함) · 다진 양파 — 마요덮밥·제육덮밥·김치볶음밥용', 62, 59.5, 'emerald', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-19', 'kitchen-fridge', '상추채', '2층 아래칸 왼쪽 바구니 · 상추채 — 주먹밥+대패삼겹비빔면·대패삼겹 비빔''밥''·쫄면', 30, 78, 'emerald', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-20', 'kitchen-fridge', '핫도그빵', '2층 아래칸 · 핫도그빵(번) — 베이직·마약·모짜렐라 핫도그용', 44, 77, 'amber', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-21', 'kitchen-fridge', '김치', '1층 왼쪽 스테인리스 통 · 김치 — 반찬용 (집게·가위 함께)', 35, 86, 'rose', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('kf-pin-22', 'kitchen-fridge', '단무지', '1층 오른쪽 스테인리스 통 · 단무지', 54.5, 85, 'amber', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('df-pin-01', 'drink-fridge', '우유 1L', '라떼·미숫가루·아이스초코용 우유', 25, 30, 'sky', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('df-pin-02', 'drink-fridge', '칠성사이다 · 몬스터', '불빅몬·얼뽕사·에이드 제조용', 36, 40, 'emerald', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('df-pin-03', 'drink-fridge', '아이스티·파우치 재료', '아샷추·음료 베이스 파우치', 62, 62, 'amber', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz),
  ('df-pin-04', 'drink-fridge', '제육 재료', '음료 냉장고 오른쪽 아래 박스 위 반찬통에 보관', 75, 61, 'rose', '매장 기본 매뉴얼', '매장 기본 매뉴얼', '2026-12-21T07:16:00.000Z'::timestamptz, '2026-12-21T07:16:00.000Z'::timestamptz)
on conflict (id) do nothing;

-- ── 확인용 ───────────────────────────────────────────────────────────────────
-- select (select count(*) from storage_zones) as zones, (select count(*) from storage_pins) as pins;
