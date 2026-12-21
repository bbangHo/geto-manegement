-- ============================================================================
-- 게토(GETO) 피시방 매니지먼트 — 🔴 실시간 야생 포켓몬 도감 스키마
-- Supabase 대시보드 → SQL Editor 에 전체 붙여넣고 실행하세요.
--
-- 구성
--  1. pokemon_wallets : 트레이너별 몬스터볼 지갑 (매일 3개 충전, 최대 9개 / 보너스 +1 하루 1회씩)
--  2. pokemon_spawns  : 매장 공용 야생 포켓몬 출몰·포획 기록 (안 잡으면 계속 남음)
--  3. pokemon_state   : 다음 출몰 시각(next_spawn_at) 저장 (cron 없이 지연 스폰)
--  4. 함수
--     - pokemon_wallet_get(p_trainer)          : 지갑 생성 + 일일 3개 충전
--     - pokemon_grant_bonus(p_trainer, kind)   : 'recipe' / 'other' 하루 1회 +1 볼
--     - pokemon_catch(p_spawn_id, p_trainer)   : 볼 차감 → 확률 판정 → 조건부 원자적 포획
--
-- 보안 모델
--  - 모든 읽기/쓰기는 Next.js 서버 API(/api/pokemon/*)가 service_role 로만 수행합니다.
--  - anon/authenticated 용 정책을 만들지 않으므로(RLS) 브라우저에서 직접 조작할 수 없습니다.
-- ============================================================================

-- ── 1. 지갑 ─────────────────────────────────────────────────────────────────
create table if not exists public.pokemon_wallets (
  trainer_name            text primary key,
  balls                   integer not null default 3 check (balls >= 0),
  last_grant_date         date,
  last_recipe_bonus_date  date,
  last_other_bonus_date   date,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

alter table public.pokemon_wallets enable row level security;

-- ── 2. 야생 출몰·포획 기록 ──────────────────────────────────────────────────
create table if not exists public.pokemon_spawns (
  id          bigint generated always as identity primary key,
  pokemon_id  integer not null check (pokemon_id between 1 and 151),
  rarity      text not null check (rarity in ('common','rare','epic','legendary')),
  shiny       boolean not null default false,
  catch_rate  integer not null check (catch_rate between 1 and 100),
  status      text not null default 'wild' check (status in ('wild','caught')),
  spawned_at  timestamptz not null default now(),
  caught_by   text,
  caught_at   timestamptz
);

create index if not exists pokemon_spawns_status_spawned_idx on public.pokemon_spawns (status, spawned_at desc);
create index if not exists pokemon_spawns_status_caught_idx on public.pokemon_spawns (status, caught_at desc);
create index if not exists pokemon_spawns_pokemon_idx on public.pokemon_spawns (pokemon_id);

alter table public.pokemon_spawns enable row level security;

-- ── 3. 다음 출몰 시각 ────────────────────────────────────────────────────────
create table if not exists public.pokemon_state (
  key            text primary key,
  next_spawn_at  timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

alter table public.pokemon_state enable row level security;

insert into public.pokemon_state (key, next_spawn_at)
values ('spawn', now())
on conflict (key) do nothing;

-- ── 4. 함수 ─────────────────────────────────────────────────────────────────

-- 4-1. 지갑 조회/생성 + KST 하루 기준 일일 3개 충전 + 미접속일 하루당 +1개 (최대 30개)
create or replace function public.pokemon_wallet_get(p_trainer text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_w public.pokemon_wallets%rowtype;
begin
  if p_trainer is null or length(trim(p_trainer)) = 0 then
    return jsonb_build_object('error', 'trainer_required');
  end if;

  insert into public.pokemon_wallets (trainer_name, balls, last_grant_date, created_at, updated_at)
  values (trim(p_trainer), 3, v_today, now(), now())
  on conflict (trainer_name) do nothing;

  update public.pokemon_wallets
     set balls = least(30, balls + 3 + greatest((v_today - coalesce(last_grant_date, v_today)) - 1, 0)),
         last_grant_date = v_today,
         updated_at = now()
   where trainer_name = trim(p_trainer)
     and (last_grant_date is null or last_grant_date < v_today);

  select * into v_w from public.pokemon_wallets where trainer_name = trim(p_trainer);

  return jsonb_build_object(
    'trainer_name', v_w.trainer_name,
    'balls', v_w.balls,
    'last_grant_date', v_w.last_grant_date,
    'last_recipe_bonus_date', v_w.last_recipe_bonus_date,
    'last_other_bonus_date', v_w.last_other_bonus_date,
    'daily_grant', 3,
    'max_balls', 30
  );
end;
$$;

-- 4-2. 수정 보너스 볼 지급 (레시피 = 'recipe' / 그 외 수정·재료 지도·가이드 = 'other', KST 하루 각 1회)
create or replace function public.pokemon_grant_bonus(p_trainer text, p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_granted boolean := false;
  v_balls integer;
begin
  if p_trainer is null or length(trim(p_trainer)) = 0 then
    return jsonb_build_object('ok', false, 'error', 'trainer_required');
  end if;
  if p_kind not in ('recipe', 'other') then
    return jsonb_build_object('ok', false, 'error', 'invalid_kind');
  end if;

  -- 먼저 지갑 생성 + 일일 충전을 보장
  perform public.pokemon_wallet_get(trim(p_trainer));

  if p_kind = 'recipe' then
    update public.pokemon_wallets
       set balls = balls + 1,
           last_recipe_bonus_date = v_today,
           updated_at = now()
     where trainer_name = trim(p_trainer)
       and (last_recipe_bonus_date is null or last_recipe_bonus_date < v_today);
    get diagnostics v_balls = row_count;
    v_granted := v_balls > 0;
  else
    update public.pokemon_wallets
       set balls = balls + 1,
           last_other_bonus_date = v_today,
           updated_at = now()
     where trainer_name = trim(p_trainer)
       and (last_other_bonus_date is null or last_other_bonus_date < v_today);
    get diagnostics v_balls = row_count;
    v_granted := v_balls > 0;
  end if;

  select balls into v_balls from public.pokemon_wallets where trainer_name = trim(p_trainer);

  return jsonb_build_object(
    'ok', true,
    'granted', v_granted,
    'balls', coalesce(v_balls, 0),
    'kind', p_kind,
    'last_recipe_bonus_date', (select last_recipe_bonus_date from public.pokemon_wallets where trainer_name = trim(p_trainer)),
    'last_other_bonus_date', (select last_other_bonus_date from public.pokemon_wallets where trainer_name = trim(p_trainer))
  );
end;
$$;

-- 4-3. 몬스터볼 던지기 — 볼 차감 → 확률 판정 → 조건부 원자적 포획 (선착순 단 1명)
create or replace function public.pokemon_catch(p_spawn_id bigint, p_trainer text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_spawn public.pokemon_spawns%rowtype;
  v_balls integer;
  v_roll integer;
  v_rows integer;
  v_winner text;
begin
  if p_trainer is null or length(trim(p_trainer)) = 0 then
    return jsonb_build_object('ok', false, 'result', 'unauthorized');
  end if;

  -- 지갑 보장 + 일일 충전
  perform public.pokemon_wallet_get(trim(p_trainer));

  -- 1) 볼 1개 차감 (볼이 1개 이상일 때만 원자적으로 차감)
  update public.pokemon_wallets
     set balls = balls - 1, updated_at = now()
   where trainer_name = trim(p_trainer) and balls > 0
  returning balls into v_balls;

  if not found then
    select balls into v_balls from public.pokemon_wallets where trainer_name = trim(p_trainer);
    return jsonb_build_object('ok', false, 'result', 'no_balls', 'balls', coalesce(v_balls, 0));
  end if;

  -- 2) 포켓몬 잠금 후 상태 확인 (이미 잡혔으면 볼 반환)
  select * into v_spawn from public.pokemon_spawns where id = p_spawn_id for update;

  if not found then
    update public.pokemon_wallets set balls = balls + 1, updated_at = now() where trainer_name = trim(p_trainer);
    return jsonb_build_object('ok', false, 'result', 'not_found', 'balls', v_balls + 1);
  end if;

  if v_spawn.status <> 'wild' then
    update public.pokemon_wallets set balls = balls + 1, updated_at = now() where trainer_name = trim(p_trainer);
    return jsonb_build_object(
      'ok', false, 'result', 'already_caught', 'caught_by', v_spawn.caught_by,
      'balls', v_balls + 1, 'pokemon_id', v_spawn.pokemon_id, 'shiny', v_spawn.shiny
    );
  end if;

  -- 3) 등급별 포획 확률 판정 (0 ~ 99 < catch_rate 이면 성공)
  v_roll := floor(random() * 100)::integer;

  if v_roll >= v_spawn.catch_rate then
    -- 실패: 야생 포켓몬은 그대로 남고, 볼만 소모됨
    return jsonb_build_object(
      'ok', true, 'result', 'missed', 'balls', v_balls,
      'pokemon_id', v_spawn.pokemon_id, 'shiny', v_spawn.shiny,
      'catch_rate', v_spawn.catch_rate, 'roll', v_roll
    );
  end if;

  -- 4) 조건부 업데이트로 단 한 명만 포획 성공
  update public.pokemon_spawns
     set status = 'caught', caught_by = trim(p_trainer), caught_at = now()
   where id = p_spawn_id and status = 'wild';
  get diagnostics v_rows = row_count;

  if v_rows = 0 then
    -- 찰나의 차이로 다른 알바생이 먼저 잡음 → 볼 반환 + 409 용 결과
    update public.pokemon_wallets set balls = balls + 1, updated_at = now() where trainer_name = trim(p_trainer);
    select caught_by into v_winner from public.pokemon_spawns where id = p_spawn_id;
    return jsonb_build_object(
      'ok', false, 'result', 'already_caught', 'caught_by', v_winner,
      'balls', v_balls + 1, 'pokemon_id', v_spawn.pokemon_id, 'shiny', v_spawn.shiny
    );
  end if;

  return jsonb_build_object(
    'ok', true, 'result', 'caught', 'balls', v_balls,
    'pokemon_id', v_spawn.pokemon_id, 'shiny', v_spawn.shiny,
    'catch_rate', v_spawn.catch_rate, 'roll', v_roll
  );
end;
$$;

-- 함수 실행 권한: 서버(service_role)만 허용
revoke all on function public.pokemon_wallet_get(text) from public, anon, authenticated;
revoke all on function public.pokemon_grant_bonus(text, text) from public, anon, authenticated;
revoke all on function public.pokemon_catch(bigint, text) from public, anon, authenticated;
grant execute on function public.pokemon_wallet_get(text) to service_role;
grant execute on function public.pokemon_grant_bonus(text, text) to service_role;
grant execute on function public.pokemon_catch(bigint, text) to service_role;
