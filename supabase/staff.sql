-- ============================================================================
-- 게토(GETO) 피시방 매니지먼트 — 알바생 계정 (닉네임 + 개인 비밀번호)
-- Supabase 대시보드 → SQL Editor 에 전체 붙여넣고 실행하세요.
--
-- 보안 모델
--  - staff_accounts 는 서버(/api/auth/verify-pin)만 service_role 로 읽고 씁니다.
--  - anon/authenticated 용 SELECT/INSERT/UPDATE/DELETE 정책을 만들지 않습니다(RLS 차단).
--  - 비밀번호는 Node scrypt + 무작위 salt 해시("scrypt$<salt>$<hash>")로만 저장합니다.
-- ============================================================================

create table if not exists public.staff_accounts (
  nickname      text primary key,
  password_hash text not null default '',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

alter table public.staff_accounts enable row level security;
-- 공개 정책 없음 → anon key 로는 접근 불가 (서버 service_role 전용)

-- 기존 편집 이력(revisions)에 남아 있는 닉네임을 빈 해시로 미리 등록해 둡니다.
-- 빈 해시('')는 "아직 개인 비밀번호가 없는 기존 닉네임"으로, 첫 로그인 때 입력한
-- 비밀번호로 자동 등록됩니다. (수정 이력이 없는 새 닉네임도 첫 로그인 때 자동 등록)
insert into public.staff_accounts (nickname, password_hash)
select distinct trim(author_name), ''
from public.revisions
where author_name is not null
  and length(trim(author_name)) between 1 and 20
on conflict (nickname) do nothing;
