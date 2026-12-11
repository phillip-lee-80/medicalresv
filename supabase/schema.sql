-- ============================================================================
-- 봄드림 항노화센터 방문예약 관리 시스템 — Supabase PostgreSQL Schema & RLS
-- Supabase Dashboard > SQL Editor 에서 전체 내용을 복사하여 실행하세요.
-- ============================================================================

-- 1. 직원 프로필 및 권한 테이블 (auth.users 연동)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null,
  role text not null default 'staff' check (role in ('admin', 'desk', 'staff')),
  department text default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. 고객 마스터 테이블
create table if not exists public.patients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  gender text default '' check (gender in ('', '여', '남')),
  birth_date text default '',
  phone text default '',
  grade text not null default 'normal' check (grade in ('normal', 'royal', 'gold', 'vip', 'staff')),
  memo text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_patients_name on public.patients(name);
create index if not exists idx_patients_phone on public.patients(phone);

-- 3. 방문예약 테이블 (구글 시트 13개 컬럼 + 확장 상태)
create table if not exists public.reservations (
  id uuid primary key default gen_random_uuid(),
  reservation_date date not null,
  time_slot text not null, -- 예: '09:30', '10:00', ..., '17:00'
  referrer text default '', -- 예약자(소개자)
  patient_id uuid references public.patients(id) on delete set null,
  patient_name text not null,
  gender text default '' check (gender in ('', '여', '남')),
  birth_date text default '',
  phone text default '',
  notes text default '', -- 참고사항
  payment_note text default '', -- 비고(결제)
  is_prepaid boolean not null default false, -- 선결제 여부 (노란색 강조)
  treatment text default '', -- 시술내용
  highlight_type text not null default 'none' check (highlight_type in ('none', 'royal', 'vip', 'staff')),
  confirm_status text not null default 'pending' check (confirm_status in ('pending', 'confirmed', 'cancelled')), -- 예약확정 (원무과)
  treatment_status text not null default 'pending' check (treatment_status in ('pending', 'completed', 'cancelled')), -- 시술여부 (원무과)
  confirmed_by uuid references public.profiles(id) on delete set null,
  confirmed_at timestamptz,
  completed_by uuid references public.profiles(id) on delete set null,
  completed_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_reservations_date_slot on public.reservations(reservation_date, time_slot);
create index if not exists idx_reservations_patient_id on public.reservations(patient_id);
create index if not exists idx_reservations_patient_name on public.reservations(patient_name);

-- 4. 일자별 공지 / 휴무 배너 테이블
create table if not exists public.daily_notices (
  id uuid primary key default gen_random_uuid(),
  notice_date date not null,
  content text not null,
  restriction text not null default 'none' check (restriction in ('none', 'morning_only', 'afternoon_only', 'closed')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_daily_notices_date on public.daily_notices(notice_date);

-- 5. 센터 공통 설정 테이블 (시술 프리셋, 예약자 프리셋, 슬롯 최대 인원 등)
create table if not exists public.clinic_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

insert into public.clinic_settings (key, value)
values
  ('max_per_slot', '2'::jsonb),
  ('treatment_presets', '["유포톤", "PRP IV", "PRP SKIN", "고압산소", "광양자", "알리온", "코어셀", "엑소좀", "아티좀", "추출물", "나드수액", "마운자로 처방", "보톡스", "줄기세포 상담"]'::jsonb),
  ('referrer_presets', '["원장님", "센터장", "실장님", "원무과", "지인소개"]'::jsonb)
on conflict (key) do nothing;

-- ============================================================================
-- 헬퍼 함수 & 트리거
-- ============================================================================

-- 현재 로그인 사용자의 role 조회 (RLS 무한 재귀 방지를 위해 security definer 사용)
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid() and is_active = true;
$$;

-- 신규 가입 시 profiles 자동 생성 (최초 1번째 가입자는 자동으로 admin 부여)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_count integer;
  assigned_role text;
begin
  select count(*) into existing_count from public.profiles;
  if existing_count = 0 then
    assigned_role := 'admin';
  else
    assigned_role := 'staff';
  end if;

  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email, '직원'), '@', 1)),
    assigned_role
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- updated_at 자동 갱신 트리거
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_patients_updated_at on public.patients;
create trigger trg_patients_updated_at before update on public.patients
  for each row execute function public.set_updated_at();

drop trigger if exists trg_reservations_updated_at on public.reservations;
create trigger trg_reservations_updated_at before update on public.reservations
  for each row execute function public.set_updated_at();

drop trigger if exists trg_daily_notices_updated_at on public.daily_notices;
create trigger trg_daily_notices_updated_at before update on public.daily_notices
  for each row execute function public.set_updated_at();

-- 핵심 권한 제어 트리거:
-- 일반 직원(staff)은 예약확정(confirm_status) 및 시술여부(treatment_status) 변경 불가!
-- 원무과(desk) 및 관리자(admin)만 변경 가능.
create or replace function public.enforce_reservation_role_permissions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  user_role text;
begin
  -- service_role 또는 SQL Editor 직접 실행 시 auth.uid()가 null일 수 있음
  if auth.uid() is null then
    return new;
  end if;

  user_role := public.current_user_role();

  if user_role is null then
    raise exception '활성화된 직원 계정이 아닙니다.';
  end if;

  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, auth.uid());
    new.updated_by := auth.uid();

    -- 일반 직원(staff)이 신규 등록 시 확정/완료 상태로 직접 입력하는 것 방지
    if user_role = 'staff' then
      if new.confirm_status <> 'pending' or new.treatment_status <> 'pending' then
        raise exception '예약확정 및 시술여부는 원무과(desk) 또는 관리자만 변경할 수 있습니다.';
      end if;
    end if;
  elsif tg_op = 'UPDATE' then
    new.updated_by := auth.uid();

    if user_role = 'staff' then
      if new.confirm_status is distinct from old.confirm_status
         or new.treatment_status is distinct from old.treatment_status then
        raise exception '예약확정 및 시술여부는 원무과(desk) 또는 관리자만 변경할 수 있습니다.';
      end if;
    end if;

    -- 원무과/관리자가 상태 변경 시 처리자/시간 자동 기록
    if new.confirm_status is distinct from old.confirm_status then
      new.confirmed_by := auth.uid();
      new.confirmed_at := now();
    end if;
    if new.treatment_status is distinct from old.treatment_status then
      new.completed_by := auth.uid();
      new.completed_at := now();
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_reservations_role_check on public.reservations;
create trigger trg_reservations_role_check
  before insert or update on public.reservations
  for each row execute function public.enforce_reservation_role_permissions();

-- ============================================================================
-- Row Level Security (RLS) 정책
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.patients enable row level security;
alter table public.reservations enable row level security;
alter table public.daily_notices enable row level security;
alter table public.clinic_settings enable row level security;

-- profiles: 로그인한 활성 직원은 전체 직원 목록 열람 가능, 수정은 관리자(또는 본인 이름)만
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles
  for select using (public.current_user_role() is not null);

drop policy if exists "profiles_update_admin" on public.profiles;
create policy "profiles_update_admin" on public.profiles
  for update using (public.current_user_role() = 'admin');

-- patients: 로그인한 활성 직원 조회/등록/수정 가능, 삭제는 관리자만
drop policy if exists "patients_select" on public.patients;
create policy "patients_select" on public.patients
  for select using (public.current_user_role() is not null);

drop policy if exists "patients_insert" on public.patients;
create policy "patients_insert" on public.patients
  for insert with check (public.current_user_role() in ('admin', 'desk', 'staff'));

drop policy if exists "patients_update" on public.patients;
create policy "patients_update" on public.patients
  for update using (public.current_user_role() in ('admin', 'desk', 'staff'));

drop policy if exists "patients_delete" on public.patients;
create policy "patients_delete" on public.patients
  for delete using (public.current_user_role() = 'admin');

-- reservations: 로그인한 활성 직원 조회/등록/수정 가능 (상태 컬럼은 트리거로 보호), 삭제는 원무과/관리자 또는 본인 미확정건
drop policy if exists "reservations_select" on public.reservations;
create policy "reservations_select" on public.reservations
  for select using (public.current_user_role() is not null);

drop policy if exists "reservations_insert" on public.reservations;
create policy "reservations_insert" on public.reservations
  for insert with check (public.current_user_role() in ('admin', 'desk', 'staff'));

drop policy if exists "reservations_update" on public.reservations;
create policy "reservations_update" on public.reservations
  for update using (public.current_user_role() in ('admin', 'desk', 'staff'));

drop policy if exists "reservations_delete" on public.reservations;
create policy "reservations_delete" on public.reservations
  for delete using (
    public.current_user_role() in ('admin', 'desk')
    or (created_by = auth.uid() and confirm_status = 'pending')
  );

-- daily_notices: 조회는 전체 직원, 등록/수정/삭제는 원무과 및 관리자
drop policy if exists "notices_select" on public.daily_notices;
create policy "notices_select" on public.daily_notices
  for select using (public.current_user_role() is not null);

drop policy if exists "notices_manage" on public.daily_notices;
create policy "notices_manage" on public.daily_notices
  for all using (public.current_user_role() in ('admin', 'desk'))
  with check (public.current_user_role() in ('admin', 'desk'));

-- clinic_settings: 조회는 전체 직원, 수정은 관리자
drop policy if exists "settings_select" on public.clinic_settings;
create policy "settings_select" on public.clinic_settings
  for select using (public.current_user_role() is not null);

drop policy if exists "settings_manage" on public.clinic_settings;
create policy "settings_manage" on public.clinic_settings
  for all using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

-- ============================================================================
-- Realtime 활성화 (예약/공지 변경 시 모든 PC 화면에 실시간 반영)
-- ============================================================================
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'reservations'
  ) then
    alter publication supabase_realtime add table public.reservations;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'daily_notices'
  ) then
    alter publication supabase_realtime add table public.daily_notices;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'patients'
  ) then
    alter publication supabase_realtime add table public.patients;
  end if;
end $$;
