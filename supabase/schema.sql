-- ============================================================================
-- 영셀 병원 예약 관리 시스템 — 멀티 병원(Multi-Tenant) Supabase Schema & RLS
-- 기존 schema.sql을 이미 실행한 프로젝트에서도 안전하게 업그레이드되도록 작성되었습니다.
-- Supabase Dashboard > SQL Editor 에서 전체 내용을 복사하여 실행하세요.
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;
do $$
begin
  create extension if not exists pg_net with schema extensions;
exception when others then
  raise notice 'pg_net extension skipped: %', sqlerrm;
end $$;

-- 1. 병원 마스터 테이블
create table if not exists public.hospitals (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  logo_url text default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_hospitals_slug on public.hospitals(slug);

-- 2. 직원 및 관리자 프로필 테이블
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  hospital_id uuid references public.hospitals(id) on delete cascade,
  login_id text unique,
  email text not null,
  full_name text not null,
  role text not null default 'staff',
  department text default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists hospital_id uuid references public.hospitals(id) on delete cascade;
alter table public.profiles add column if not exists login_id text;
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_login_id_key'
  ) then
    alter table public.profiles add constraint profiles_login_id_key unique (login_id);
  end if;
exception when others then null;
end $$;

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('super_admin', 'admin', 'desk', 'staff'));

-- 3. 고객 마스터 테이블
create table if not exists public.patients (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid references public.hospitals(id) on delete cascade,
  name text not null,
  gender text default '' check (gender in ('', '여', '남')),
  birth_date text default '',
  phone text default '',
  grade text not null default 'normal' check (grade in ('normal', 'royal', 'gold', 'vip', 'staff')),
  memo text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.patients add column if not exists hospital_id uuid references public.hospitals(id) on delete cascade;
alter table public.patients add column if not exists created_by uuid references public.profiles(id) on delete set null default auth.uid();
create index if not exists idx_patients_hospital on public.patients(hospital_id);
create index if not exists idx_patients_name on public.patients(name);
create index if not exists idx_patients_phone on public.patients(phone);

-- 4. 방문예약 테이블
create table if not exists public.reservations (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid references public.hospitals(id) on delete cascade,
  reservation_date date not null,
  time_slot text not null,
  referrer text default '',
  patient_id uuid references public.patients(id) on delete set null,
  patient_name text not null,
  gender text default '' check (gender in ('', '여', '남')),
  birth_date text default '',
  phone text default '',
  notes text default '',
  payment_note text default '',
  is_prepaid boolean not null default false,
  treatment text default '',
  highlight_type text not null default 'none' check (highlight_type in ('none', 'royal', 'vip', 'staff')),
  confirm_status text not null default 'pending' check (confirm_status in ('pending', 'confirmed', 'cancelled')),
  treatment_status text not null default 'pending' check (treatment_status in ('pending', 'completed', 'cancelled')),
  confirmed_by uuid references public.profiles(id) on delete set null,
  confirmed_at timestamptz,
  completed_by uuid references public.profiles(id) on delete set null,
  completed_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.reservations add column if not exists hospital_id uuid references public.hospitals(id) on delete cascade;
create index if not exists idx_reservations_hospital_date on public.reservations(hospital_id, reservation_date, time_slot);
create index if not exists idx_reservations_patient_id on public.reservations(patient_id);

-- 5. 일자별 공지 / 휴무 배너 테이블
create table if not exists public.daily_notices (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid references public.hospitals(id) on delete cascade,
  notice_date date not null,
  content text not null,
  restriction text not null default 'none' check (restriction in ('none', 'morning_only', 'afternoon_only', 'closed')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.daily_notices add column if not exists hospital_id uuid references public.hospitals(id) on delete cascade;
create index if not exists idx_daily_notices_hospital_date on public.daily_notices(hospital_id, notice_date);

-- 5-1. 예약 변경 히스토리(감사 로그) 테이블
create table if not exists public.reservation_logs (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid references public.hospitals(id) on delete cascade,
  reservation_id uuid,
  action text not null check (action in ('create', 'update', 'status_change', 'delete')),
  actor_id uuid,
  actor_name text not null default '',
  actor_login_id text not null default '',
  actor_role text not null default '',
  reservation_date date,
  time_slot text default '',
  patient_name text default '',
  changes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_reservation_logs_hospital_created
  on public.reservation_logs(hospital_id, created_at desc);
create index if not exists idx_reservation_logs_reservation_id
  on public.reservation_logs(reservation_id);

-- 5-2. 시술 결제 · 운영 · 소모품 사용 테이블 (일반직원 열람/등록 차단, 예약과 1:1 연동)
create table if not exists public.reservation_settlements (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null references public.hospitals(id) on delete cascade,
  reservation_id uuid not null unique references public.reservations(id) on delete cascade,
  counselor text default '', -- 상담자
  session_info text default '', -- 회차
  stage_info text default '', -- 단계
  iv_practitioner text default '', -- IV시술자
  amount bigint not null default 0, -- 시술 금액 (원)
  consumables jsonb not null default '{}'::jsonb, -- 소모품 사용 수량 맵
  memo text default '',
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_settlements_hospital on public.reservation_settlements(hospital_id);
create index if not exists idx_settlements_reservation on public.reservation_settlements(reservation_id);

-- 5-3. 소모품 입고 / 기초재고 / 재고조정 테이블 (일반직원 열람/등록 차단)
create table if not exists public.consumable_restocks (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null references public.hospitals(id) on delete cascade,
  restock_date date not null,
  quantities jsonb not null default '{}'::jsonb, -- 품목별 입고(+) 또는 조정(-) 수량
  note text default '', -- 기타 비고 (예: 이월 기초재고, PRP 50개 입고 등)
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_restocks_hospital_date
  on public.consumable_restocks(hospital_id, restock_date);

-- 6. 병원별 공통 설정 테이블 (구버전 단일 키 테이블이 있으면 안전하게 마이그레이션)
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'clinic_settings'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'clinic_settings' and column_name = 'hospital_id'
  ) then
    drop table public.clinic_settings;
  end if;
end $$;

create table if not exists public.clinic_settings (
  hospital_id uuid not null references public.hospitals(id) on delete cascade,
  key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (hospital_id, key)
);

-- ============================================================================
-- 권한 헬퍼 함수 & 트리거
-- ============================================================================

create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid() and is_active = true;
$$;

create or replace function public.current_user_hospital_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select hospital_id from public.profiles where id = auth.uid() and is_active = true;
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_hospitals_updated_at on public.hospitals;
create trigger trg_hospitals_updated_at before update on public.hospitals
  for each row execute function public.set_updated_at();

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

drop trigger if exists trg_settlements_updated_at on public.reservation_settlements;
create trigger trg_settlements_updated_at before update on public.reservation_settlements
  for each row execute function public.set_updated_at();

drop trigger if exists trg_restocks_updated_at on public.consumable_restocks;
create trigger trg_restocks_updated_at before update on public.consumable_restocks
  for each row execute function public.set_updated_at();

-- 신규 auth.users 생성 시 profiles 자동 생성 (메타데이터 기반)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, hospital_id, login_id, email, full_name, role)
  values (
    new.id,
    nullif(new.raw_user_meta_data->>'hospital_id', '')::uuid,
    nullif(new.raw_user_meta_data->>'login_id', ''),
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email, '직원'), '@', 1)),
    coalesce(nullif(new.raw_user_meta_data->>'role', ''), 'staff')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 예약 권한 제어 트리거:
-- 일반 직원(staff)은 예약확정(confirm_status) 및 시술여부(treatment_status) 변경 불가!
create or replace function public.enforce_reservation_role_permissions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  user_role text;
  user_hospital uuid;
begin
  if auth.uid() is null then
    return new;
  end if;

  user_role := public.current_user_role();
  user_hospital := public.current_user_hospital_id();

  if user_role is null then
    raise exception '활성화된 직원 계정이 아닙니다.';
  end if;

  if user_role <> 'super_admin' then
    new.hospital_id := coalesce(new.hospital_id, user_hospital);
    if new.hospital_id is distinct from user_hospital then
      raise exception '소속 병원의 예약만 등록/수정할 수 있습니다.';
    end if;
  end if;

  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, auth.uid());
    new.updated_by := auth.uid();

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

-- 예약 등록/수정/상태변경/삭제 자동 감사 로그 트리거
create or replace function public.log_reservation_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_actor_name text := '시스템';
  v_actor_login text := '';
  v_actor_role text := '';
  v_changes jsonb := '{}'::jsonb;
  v_action text;
  v_rec public.reservations%rowtype;
begin
  if v_uid is not null then
    select full_name, coalesce(login_id, email), role
      into v_actor_name, v_actor_login, v_actor_role
    from public.profiles
    where id = v_uid;

    v_actor_name := coalesce(v_actor_name, '알 수 없음');
    v_actor_login := coalesce(v_actor_login, '');
    v_actor_role := coalesce(v_actor_role, '');
  end if;

  if tg_op = 'INSERT' then
    v_rec := new;
    v_action := 'create';
    v_changes := jsonb_build_object(
      'time_slot', jsonb_build_object('new', new.time_slot),
      'patient_name', jsonb_build_object('new', new.patient_name),
      'referrer', jsonb_build_object('new', new.referrer),
      'treatment', jsonb_build_object('new', new.treatment),
      'payment_note', jsonb_build_object('new', new.payment_note),
      'notes', jsonb_build_object('new', new.notes)
    );
  elsif tg_op = 'DELETE' then
    v_rec := old;
    v_action := 'delete';
    v_changes := jsonb_build_object(
      'time_slot', jsonb_build_object('old', old.time_slot),
      'patient_name', jsonb_build_object('old', old.patient_name),
      'treatment', jsonb_build_object('old', old.treatment),
      'confirm_status', jsonb_build_object('old', old.confirm_status)
    );
  elsif tg_op = 'UPDATE' then
    v_rec := new;
    if new.reservation_date is distinct from old.reservation_date then
      v_changes := v_changes || jsonb_build_object('reservation_date', jsonb_build_object('old', old.reservation_date, 'new', new.reservation_date));
    end if;
    if new.time_slot is distinct from old.time_slot then
      v_changes := v_changes || jsonb_build_object('time_slot', jsonb_build_object('old', old.time_slot, 'new', new.time_slot));
    end if;
    if new.referrer is distinct from old.referrer then
      v_changes := v_changes || jsonb_build_object('referrer', jsonb_build_object('old', old.referrer, 'new', new.referrer));
    end if;
    if new.patient_name is distinct from old.patient_name then
      v_changes := v_changes || jsonb_build_object('patient_name', jsonb_build_object('old', old.patient_name, 'new', new.patient_name));
    end if;
    if new.gender is distinct from old.gender then
      v_changes := v_changes || jsonb_build_object('gender', jsonb_build_object('old', old.gender, 'new', new.gender));
    end if;
    if new.phone is distinct from old.phone then
      v_changes := v_changes || jsonb_build_object('phone', jsonb_build_object('old', old.phone, 'new', new.phone));
    end if;
    if new.notes is distinct from old.notes then
      v_changes := v_changes || jsonb_build_object('notes', jsonb_build_object('old', old.notes, 'new', new.notes));
    end if;
    if new.payment_note is distinct from old.payment_note then
      v_changes := v_changes || jsonb_build_object('payment_note', jsonb_build_object('old', old.payment_note, 'new', new.payment_note));
    end if;
    if new.is_prepaid is distinct from old.is_prepaid then
      v_changes := v_changes || jsonb_build_object('is_prepaid', jsonb_build_object('old', old.is_prepaid, 'new', new.is_prepaid));
    end if;
    if new.treatment is distinct from old.treatment then
      v_changes := v_changes || jsonb_build_object('treatment', jsonb_build_object('old', old.treatment, 'new', new.treatment));
    end if;
    if new.highlight_type is distinct from old.highlight_type then
      v_changes := v_changes || jsonb_build_object('highlight_type', jsonb_build_object('old', old.highlight_type, 'new', new.highlight_type));
    end if;
    if new.confirm_status is distinct from old.confirm_status then
      v_changes := v_changes || jsonb_build_object('confirm_status', jsonb_build_object('old', old.confirm_status, 'new', new.confirm_status));
    end if;
    if new.treatment_status is distinct from old.treatment_status then
      v_changes := v_changes || jsonb_build_object('treatment_status', jsonb_build_object('old', old.treatment_status, 'new', new.treatment_status));
    end if;

    if v_changes = '{}'::jsonb then
      return null;
    end if;

    if (new.confirm_status is distinct from old.confirm_status or new.treatment_status is distinct from old.treatment_status)
       and (v_changes - 'confirm_status' - 'treatment_status') = '{}'::jsonb then
      v_action := 'status_change';
    else
      v_action := 'update';
    end if;
  end if;

  insert into public.reservation_logs (
    hospital_id,
    reservation_id,
    action,
    actor_id,
    actor_name,
    actor_login_id,
    actor_role,
    reservation_date,
    time_slot,
    patient_name,
    changes
  ) values (
    v_rec.hospital_id,
    v_rec.id,
    v_action,
    v_uid,
    v_actor_name,
    v_actor_login,
    v_actor_role,
    v_rec.reservation_date,
    v_rec.time_slot,
    v_rec.patient_name,
    v_changes
  );

  return null;
end;
$$;

drop trigger if exists trg_reservations_audit_log on public.reservations;
create trigger trg_reservations_audit_log
  after insert or update or delete on public.reservations
  for each row execute function public.log_reservation_changes();

-- 결제금액 / 소모품 변경 시에도 관리자 감사 로그에 자동 기록
create or replace function public.log_settlement_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_actor_name text := '시스템';
  v_actor_login text := '';
  v_actor_role text := '';
  v_res record;
  v_changes jsonb := '{}'::jsonb;
begin
  if v_uid is not null then
    select full_name, coalesce(login_id, email), role
      into v_actor_name, v_actor_login, v_actor_role
    from public.profiles
    where id = v_uid;
  end if;

  select reservation_date, time_slot, patient_name
    into v_res
  from public.reservations
  where id = coalesce(new.reservation_id, old.reservation_id);

  if tg_op = 'INSERT' then
    if new.amount = 0 and new.consumables = '{}'::jsonb and coalesce(new.counselor, '') = '' then
      return null;
    end if;
    v_changes := jsonb_build_object(
      'settlement_amount', jsonb_build_object('old', 0, 'new', new.amount),
      'consumables', jsonb_build_object('old', '{}', 'new', new.consumables::text)
    );
  elsif tg_op = 'UPDATE' then
    if new.amount is distinct from old.amount then
      v_changes := v_changes || jsonb_build_object('settlement_amount', jsonb_build_object('old', old.amount, 'new', new.amount));
    end if;
    if new.consumables is distinct from old.consumables then
      v_changes := v_changes || jsonb_build_object('consumables', jsonb_build_object('old', old.consumables::text, 'new', new.consumables::text));
    end if;
    if new.counselor is distinct from old.counselor then
      v_changes := v_changes || jsonb_build_object('counselor', jsonb_build_object('old', old.counselor, 'new', new.counselor));
    end if;
    if v_changes = '{}'::jsonb then
      return null;
    end if;
  else
    return null;
  end if;

  insert into public.reservation_logs (
    hospital_id,
    reservation_id,
    action,
    actor_id,
    actor_name,
    actor_login_id,
    actor_role,
    reservation_date,
    time_slot,
    patient_name,
    changes
  ) values (
    coalesce(new.hospital_id, old.hospital_id),
    coalesce(new.reservation_id, old.reservation_id),
    'update',
    v_uid,
    coalesce(v_actor_name, '알 수 없음'),
    coalesce(v_actor_login, ''),
    coalesce(v_actor_role, ''),
    v_res.reservation_date,
    coalesce(v_res.time_slot, ''),
    coalesce(v_res.patient_name, ''),
    v_changes
  );

  return null;
end;
$$;

drop trigger if exists trg_settlements_audit_log on public.reservation_settlements;
create trigger trg_settlements_audit_log
  after insert or update on public.reservation_settlements
  for each row execute function public.log_settlement_changes();

-- ============================================================================
-- 내부 사용자 생성 / 로그인 ID 조회 / 비밀번호 변경 RPC 함수
-- ============================================================================

-- 1) 아이디(login_id) 또는 이메일로 로그인용 이메일 조회 (로그인 화면에서 사용)
create or replace function public.resolve_login_email(p_login_id text)
returns text
language sql
stable
security definer
set search_path = public, auth
as $$
  select u.email
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.is_active = true
    and (
      lower(coalesce(p.login_id, '')) = lower(trim(p_login_id))
      or lower(p.email) = lower(trim(p_login_id))
    )
  limit 1;
$$;

grant execute on function public.resolve_login_email(text) to anon, authenticated;

-- 2) 내부 헬퍼: auth.users 에 직접 사용자 생성 (이메일 인증 즉시 완료 처리)
create or replace function public._internal_create_auth_user(
  p_login_id text,
  p_email text,
  p_password text,
  p_full_name text,
  p_role text,
  p_hospital_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  v_user_id uuid := gen_random_uuid();
  v_email text;
  v_login_id text;
begin
  v_login_id := lower(trim(p_login_id));
  v_email := lower(trim(coalesce(nullif(p_email, ''), v_login_id || '@youngcell.local')));

  if exists (select 1 from public.profiles where lower(login_id) = v_login_id) then
    raise exception '이미 사용 중인 아이디입니다: %', v_login_id;
  end if;

  if exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception '이미 사용 중인 이메일입니다: %', v_email;
  end if;

  insert into auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    confirmation_token,
    recovery_token,
    email_change_token_new,
    email_change
  ) values (
    '00000000-0000-0000-0000-000000000000',
    v_user_id,
    'authenticated',
    'authenticated',
    v_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'full_name', p_full_name,
      'role', p_role,
      'login_id', v_login_id,
      'hospital_id', coalesce(p_hospital_id::text, '')
    ),
    now(),
    now(),
    '',
    '',
    '',
    ''
  );

  insert into auth.identities (
    id,
    user_id,
    provider_id,
    identity_data,
    provider,
    last_sign_in_at,
    created_at,
    updated_at
  ) values (
    gen_random_uuid(),
    v_user_id,
    v_user_id::text,
    jsonb_build_object('sub', v_user_id::text, 'email', v_email),
    'email',
    now(),
    now(),
    now()
  );

  insert into public.profiles (id, hospital_id, login_id, email, full_name, role, is_active)
  values (v_user_id, p_hospital_id, v_login_id, v_email, p_full_name, p_role, true)
  on conflict (id) do update set
    hospital_id = excluded.hospital_id,
    login_id = excluded.login_id,
    email = excluded.email,
    full_name = excluded.full_name,
    role = excluded.role,
    is_active = true;

  return v_user_id;
end;
$$;

-- 3) 최고 관리자 전용: 병원 + 병원 관리자 동시 생성
create or replace function public.admin_create_hospital_with_admin(
  p_name text,
  p_slug text,
  p_logo_url text,
  p_admin_login_id text,
  p_admin_email text,
  p_admin_password text,
  p_admin_name text
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  v_hospital_id uuid;
  v_clean_slug text := lower(trim(p_slug));
begin
  if public.current_user_role() <> 'super_admin' then
    raise exception '시스템 최고 관리자만 병원을 생성할 수 있습니다.';
  end if;

  if v_clean_slug = '' or v_clean_slug in ('login', 'super', 'admin') then
    raise exception '사용할 수 없는 병원 아이디(URL)입니다: %', v_clean_slug;
  end if;

  insert into public.hospitals (name, slug, logo_url)
  values (trim(p_name), v_clean_slug, coalesce(trim(p_logo_url), ''))
  returning id into v_hospital_id;

  insert into public.clinic_settings (hospital_id, key, value)
  values
    (v_hospital_id, 'max_per_slot', '2'::jsonb),
    (v_hospital_id, 'treatment_presets', '["유포톤", "PRP IV", "PRP SKIN", "고압산소", "광양자", "알리온", "시크리톰", "코어셀", "엑소좀", "아티좀", "나드수액", "마운자로 처방", "보톡스", "줄기세포 상담"]'::jsonb),
    (v_hospital_id, 'referrer_presets', '["원장님", "센터장", "실장님", "원무과", "지인소개"]'::jsonb)
  on conflict (hospital_id, key) do nothing;

  perform public._internal_create_auth_user(
    coalesce(nullif(trim(p_admin_login_id), ''), v_clean_slug),
    p_admin_email,
    p_admin_password,
    coalesce(nullif(trim(p_admin_name), ''), trim(p_name) || ' 관리자'),
    'admin',
    v_hospital_id
  );

  return v_hospital_id;
end;
$$;

grant execute on function public.admin_create_hospital_with_admin(text, text, text, text, text, text, text) to authenticated;

-- 4) 최고 관리자 전용: 병원 정보 및 해당 병원 관리자 수정
drop function if exists public.admin_update_hospital(uuid, text, text, text, boolean, uuid, text, text, text);
create or replace function public.admin_update_hospital(
  p_hospital_id uuid,
  p_name text,
  p_slug text,
  p_logo_url text,
  p_is_active boolean,
  p_admin_id uuid default null,
  p_admin_name text default null,
  p_admin_login_id text default null,
  p_admin_password text default null
)
returns void
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  v_clean_login text;
  v_internal_email text;
begin
  if public.current_user_role() <> 'super_admin' then
    raise exception '시스템 최고 관리자만 병원 정보를 수정할 수 있습니다.';
  end if;

  update public.hospitals
  set
    name = trim(p_name),
    slug = lower(trim(p_slug)),
    logo_url = coalesce(trim(p_logo_url), ''),
    is_active = p_is_active
  where id = p_hospital_id;

  if p_admin_id is not null then
    v_clean_login := nullif(lower(trim(coalesce(p_admin_login_id, ''))), '');

    if v_clean_login is not null then
      if exists (
        select 1 from public.profiles
        where lower(login_id) = v_clean_login and id <> p_admin_id
      ) then
        raise exception '이미 사용 중인 아이디입니다: %', v_clean_login;
      end if;
      v_internal_email := case when v_clean_login like '%@%' then v_clean_login else v_clean_login || '@youngcell.local' end;
    end if;

    update public.profiles
    set
      full_name = coalesce(nullif(trim(p_admin_name), ''), full_name),
      login_id = coalesce(v_clean_login, login_id),
      email = coalesce(v_internal_email, email)
    where id = p_admin_id and hospital_id = p_hospital_id;

    if v_internal_email is not null then
      update auth.users
      set email = v_internal_email, updated_at = now()
      where id = p_admin_id;
    end if;

    if nullif(p_admin_password, '') is not null then
      update auth.users
      set encrypted_password = extensions.crypt(p_admin_password, extensions.gen_salt('bf')),
          updated_at = now()
      where id = p_admin_id;
    end if;
  end if;
end;
$$;

grant execute on function public.admin_update_hospital(uuid, text, text, text, boolean, uuid, text, text, text) to authenticated;

-- 5) 병원 관리자 전용: 소속 병원 멤버(원무과 / 일반직원) 생성 (ID 기반)
drop function if exists public.admin_create_member(uuid, text, text, text, text);
create or replace function public.admin_create_member(
  p_hospital_id uuid,
  p_full_name text,
  p_login_id text,
  p_password text,
  p_role text
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  v_caller_role text := public.current_user_role();
  v_caller_hospital uuid := public.current_user_hospital_id();
  v_login_id text;
  v_internal_email text;
begin
  if v_caller_role not in ('super_admin', 'admin') then
    raise exception '관리자 권한이 필요합니다.';
  end if;

  if v_caller_role = 'admin' and p_hospital_id is distinct from v_caller_hospital then
    raise exception '소속 병원의 멤버만 추가할 수 있습니다.';
  end if;

  if p_role not in ('desk', 'staff') then
    raise exception '멤버 등급은 원무과(desk) 또는 일반직원(staff)만 지정할 수 있습니다.';
  end if;

  v_login_id := lower(trim(p_login_id));
  v_internal_email := case when v_login_id like '%@%' then v_login_id else v_login_id || '@youngcell.local' end;

  return public._internal_create_auth_user(
    v_login_id,
    v_internal_email,
    p_password,
    trim(p_full_name),
    p_role,
    p_hospital_id
  );
end;
$$;

grant execute on function public.admin_create_member(uuid, text, text, text, text) to authenticated;

-- 6) 병원 관리자 전용: 소속 병원 멤버 정보/등급/비밀번호 수정 (ID 기반)
drop function if exists public.admin_update_member(uuid, text, text, text, boolean, text);
create or replace function public.admin_update_member(
  p_member_id uuid,
  p_full_name text,
  p_login_id text,
  p_role text,
  p_is_active boolean,
  p_new_password text default null
)
returns void
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  v_caller_role text := public.current_user_role();
  v_caller_hospital uuid := public.current_user_hospital_id();
  v_target_hospital uuid;
  v_clean_login text := lower(trim(p_login_id));
  v_internal_email text;
begin
  if v_caller_role not in ('super_admin', 'admin') then
    raise exception '관리자 권한이 필요합니다.';
  end if;

  select hospital_id into v_target_hospital from public.profiles where id = p_member_id;
  if v_caller_role = 'admin' and v_target_hospital is distinct from v_caller_hospital then
    raise exception '소속 병원의 멤버만 수정할 수 있습니다.';
  end if;

  if exists (
    select 1 from public.profiles
    where lower(login_id) = v_clean_login and id <> p_member_id
  ) then
    raise exception '이미 사용 중인 아이디입니다: %', v_clean_login;
  end if;

  v_internal_email := case when v_clean_login like '%@%' then v_clean_login else v_clean_login || '@youngcell.local' end;

  update public.profiles
  set
    full_name = trim(p_full_name),
    login_id = v_clean_login,
    email = v_internal_email,
    role = p_role,
    is_active = p_is_active
  where id = p_member_id;

  update auth.users
  set
    email = v_internal_email,
    updated_at = now()
  where id = p_member_id;

  if nullif(p_new_password, '') is not null then
    update auth.users
    set encrypted_password = extensions.crypt(p_new_password, extensions.gen_salt('bf')),
        updated_at = now()
    where id = p_member_id;
  end if;
end;
$$;

grant execute on function public.admin_update_member(uuid, text, text, text, boolean, text) to authenticated;

-- 7) 관리자 본인 ID / PW / 이름 변경
create or replace function public.update_my_credentials(
  p_login_id text,
  p_full_name text,
  p_new_password text default null
)
returns void
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_clean_login text := lower(trim(p_login_id));
  v_internal_email text;
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다.';
  end if;

  if exists (
    select 1 from public.profiles
    where lower(login_id) = v_clean_login and id <> v_uid
  ) then
    raise exception '이미 사용 중인 아이디입니다.';
  end if;

  v_internal_email := case when v_clean_login like '%@%' then v_clean_login else v_clean_login || '@youngcell.local' end;

  update public.profiles
  set
    login_id = v_clean_login,
    email = v_internal_email,
    full_name = coalesce(nullif(trim(p_full_name), ''), full_name)
  where id = v_uid;

  update auth.users set email = v_internal_email, updated_at = now() where id = v_uid;

  if nullif(p_new_password, '') is not null then
    update auth.users
    set encrypted_password = extensions.crypt(p_new_password, extensions.gen_salt('bf')),
        updated_at = now()
    where id = v_uid;
  end if;
end;
$$;

grant execute on function public.update_my_credentials(text, text, text) to authenticated;

-- 8) 최고 관리자 대시보드: 월 기준 병원별 예약 건수 집계
create or replace function public.super_admin_monthly_stats(p_month text)
returns table (
  hospital_id uuid,
  hospital_name text,
  slug text,
  is_active boolean,
  total_count bigint,
  confirmed_count bigint,
  completed_count bigint,
  cancelled_count bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    h.id as hospital_id,
    h.name as hospital_name,
    h.slug,
    h.is_active,
    count(r.id) filter (where r.confirm_status <> 'cancelled') as total_count,
    count(r.id) filter (where r.confirm_status = 'confirmed') as confirmed_count,
    count(r.id) filter (where r.treatment_status = 'completed') as completed_count,
    count(r.id) filter (where r.confirm_status = 'cancelled') as cancelled_count
  from public.hospitals h
  left join public.reservations r
    on r.hospital_id = h.id
    and to_char(r.reservation_date, 'YYYY-MM') = p_month
  where public.current_user_role() = 'super_admin'
  group by h.id, h.name, h.slug, h.is_active
  order by h.created_at asc;
$$;

grant execute on function public.super_admin_monthly_stats(text) to authenticated;

-- 9) 병원별 데이터 건수 및 용량 현황 조회 (무료 500MB 모니터링용)
create or replace function public.get_hospital_data_stats(p_hospital_id uuid)
returns table (
  patient_count bigint,
  reservation_count bigint,
  log_count bigint,
  old_log_count bigint,
  db_size_pretty text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    (select count(*) from public.patients where hospital_id = p_hospital_id) as patient_count,
    (select count(*) from public.reservations where hospital_id = p_hospital_id) as reservation_count,
    (select count(*) from public.reservation_logs where hospital_id = p_hospital_id) as log_count,
    (select count(*) from public.reservation_logs where hospital_id = p_hospital_id and created_at < now() - interval '6 months') as old_log_count,
    pg_size_pretty(pg_database_size(current_database())) as db_size_pretty
  where public.current_user_role() = 'super_admin'
     or (public.current_user_role() = 'admin' and p_hospital_id = public.current_user_hospital_id());
$$;

grant execute on function public.get_hospital_data_stats(uuid) to authenticated;

-- 10) N개월(기본 6개월) 이상 지난 감사 로그만 안전 정리 (예약/고객 이력은 보존)
create or replace function public.prune_old_reservation_logs(
  p_hospital_id uuid,
  p_months integer default 6
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer;
begin
  if public.current_user_role() <> 'super_admin'
     and not (public.current_user_role() = 'admin' and p_hospital_id = public.current_user_hospital_id()) then
    raise exception '관리자 권한이 필요합니다.';
  end if;

  delete from public.reservation_logs
  where hospital_id = p_hospital_id
    and created_at < now() - make_interval(months => greatest(1, p_months));

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

grant execute on function public.prune_old_reservation_logs(uuid, integer) to authenticated;

-- 11) Supabase Storage 백업 버킷 생성 (권한 허용 시 자동 생성)
do $$
begin
  insert into storage.buckets (id, name, public)
  values ('clinic-backups', 'clinic-backups', false)
  on conflict (id) do nothing;
exception when others then
  raise notice 'Storage bucket setup skipped: %', sqlerrm;
end $$;

-- 12) 최고 관리자 대시보드: 전체 DB 사용 용량 및 테이블별 건수 조회 (무료 500MB 기준)
create or replace function public.super_admin_db_overview()
returns table (
  db_size_bytes bigint,
  db_size_pretty text,
  limit_bytes bigint,
  usage_percent numeric,
  total_hospitals bigint,
  total_patients bigint,
  total_reservations bigint,
  total_logs bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    pg_database_size(current_database()) as db_size_bytes,
    pg_size_pretty(pg_database_size(current_database())) as db_size_pretty,
    524288000::bigint as limit_bytes,
    round((pg_database_size(current_database())::numeric / 524288000::numeric) * 100, 2) as usage_percent,
    (select count(*) from public.hospitals) as total_hospitals,
    (select count(*) from public.patients) as total_patients,
    (select count(*) from public.reservations) as total_reservations,
    (select count(*) from public.reservation_logs) as total_logs
  where public.current_user_role() = 'super_admin';
$$;

grant execute on function public.super_admin_db_overview() to authenticated;

-- 13) 병원 추가/이름변경 시 GitHub Pages 자동 재배포 (최고 관리자 설정용 비공개 토큰 저장소)
create table if not exists public.system_integrations (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.system_integrations enable row level security;

create or replace function public.save_github_deploy_token(p_token text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_user_role() <> 'super_admin' then
    raise exception '시스템 최고 관리자만 설정할 수 있습니다.';
  end if;

  if coalesce(trim(p_token), '') = '' then
    delete from public.system_integrations where key = 'github_deploy_token';
  else
    insert into public.system_integrations (key, value, updated_at)
    values ('github_deploy_token', trim(p_token), now())
    on conflict (key) do update set value = excluded.value, updated_at = now();
  end if;
end;
$$;

grant execute on function public.save_github_deploy_token(text) to authenticated;

create or replace function public.has_github_deploy_token()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(
    select 1 from public.system_integrations
    where key = 'github_deploy_token' and value <> ''
  ) and public.current_user_role() = 'super_admin';
$$;

grant execute on function public.has_github_deploy_token() to authenticated;

create or replace function public.trigger_github_pages_deploy()
returns boolean
language plpgsql
security definer
set search_path = public, net
as $$
declare
  v_token text;
begin
  select value into v_token
  from public.system_integrations
  where key = 'github_deploy_token'
  limit 1;

  if coalesce(v_token, '') = '' then
    return false;
  end if;

  if not exists (select 1 from pg_namespace where nspname = 'net') then
    return false;
  end if;

  perform net.http_post(
    url := 'https://api.github.com/repos/phillip-lee-80/medicalresv/actions/workflows/deploy.yml/dispatches',
    headers := jsonb_build_object(
      'Accept', 'application/vnd.github+json',
      'Authorization', 'Bearer ' || v_token,
      'X-GitHub-Api-Version', '2022-11-28',
      'Content-Type', 'application/json'
    ),
    body := '{"ref":"main"}'::jsonb
  );

  return true;
exception when others then
  return false;
end;
$$;

grant execute on function public.trigger_github_pages_deploy() to authenticated;

create or replace function public.on_hospital_change_redeploy()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform public.trigger_github_pages_deploy();
  elsif tg_op = 'UPDATE' then
    if new.name is distinct from old.name
       or new.slug is distinct from old.slug
       or new.is_active is distinct from old.is_active then
      perform public.trigger_github_pages_deploy();
    end if;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_hospitals_auto_redeploy on public.hospitals;
create trigger trg_hospitals_auto_redeploy
  after insert or update on public.hospitals
  for each row execute function public.on_hospital_change_redeploy();

-- 14) 일반직원(staff)도 시간대별 예약 가능 인원(정원)은 확인할 수 있도록 고객정보 없이 슬롯 건수만 반환
create or replace function public.get_hospital_slot_occupancy(p_hospital_id uuid)
returns table (
  reservation_date date,
  time_slot text,
  active_count bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    r.reservation_date,
    r.time_slot,
    count(*)::bigint as active_count
  from public.reservations r
  where r.hospital_id = p_hospital_id
    and r.confirm_status <> 'cancelled'
    and (
      public.current_user_role() = 'super_admin'
      or (public.current_user_role() is not null and p_hospital_id = public.current_user_hospital_id())
    )
  group by r.reservation_date, r.time_slot;
$$;

grant execute on function public.get_hospital_slot_occupancy(uuid) to authenticated;

-- 15) 일반직원(staff)용 방문예약 보드 요약 조회 (고객명·시술내용·진행상태만 반환, 연락처·생년월일·결제비고 등 민감정보 제외)
create or replace function public.get_hospital_board_summaries(p_hospital_id uuid)
returns table (
  id uuid,
  reservation_date date,
  time_slot text,
  referrer text,
  patient_name text,
  treatment text,
  highlight_type text,
  confirm_status text,
  treatment_status text,
  is_own boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select
    r.id,
    r.reservation_date,
    r.time_slot,
    r.referrer,
    r.patient_name,
    r.treatment,
    r.highlight_type,
    r.confirm_status,
    r.treatment_status,
    (r.created_by = auth.uid()) as is_own
  from public.reservations r
  where r.hospital_id = p_hospital_id
    and (
      public.current_user_role() = 'super_admin'
      or (public.current_user_role() is not null and p_hospital_id = public.current_user_hospital_id())
    )
  order by r.reservation_date asc, r.time_slot asc, r.created_at asc;
$$;

grant execute on function public.get_hospital_board_summaries(uuid) to authenticated;

-- ============================================================================
-- Row Level Security (RLS) 정책 (병원별 데이터 엄격 격리)
-- ============================================================================

grant usage on schema public to anon, authenticated;
grant select on public.hospitals to anon, authenticated;
grant select, insert, update, delete on public.hospitals to authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.patients to authenticated;
grant select, insert, update, delete on public.reservations to authenticated;
grant select, insert, update, delete on public.daily_notices to authenticated;
grant select, insert, update, delete on public.clinic_settings to authenticated;
grant select, delete on public.reservation_logs to authenticated;
grant select, insert, update, delete on public.reservation_settlements to authenticated;
grant select, insert, update, delete on public.consumable_restocks to authenticated;
grant usage, select on all sequences in schema public to authenticated;

alter table public.hospitals enable row level security;
alter table public.profiles enable row level security;
alter table public.patients enable row level security;
alter table public.reservations enable row level security;
alter table public.daily_notices enable row level security;
alter table public.clinic_settings enable row level security;
alter table public.reservation_logs enable row level security;
alter table public.reservation_settlements enable row level security;
alter table public.consumable_restocks enable row level security;

-- hospitals: 공개적으로 병원명/로고/슬러그 조회 가능 (URL 접속 시 병원 확인용), 관리는 super_admin만
drop policy if exists "hospitals_select" on public.hospitals;
create policy "hospitals_select" on public.hospitals
  for select using (true);

drop policy if exists "hospitals_manage" on public.hospitals;
create policy "hospitals_manage" on public.hospitals
  for all using (public.current_user_role() = 'super_admin')
  with check (public.current_user_role() = 'super_admin');

-- profiles: 본인은 항상 조회 가능, 병원 관리자는 소속 병원 프로필 조회, 최고 관리자는 전체 조회
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles
  for select using (
    id = auth.uid()
    or public.current_user_role() = 'super_admin'
    or (hospital_id is not null and hospital_id = public.current_user_hospital_id())
  );

drop policy if exists "profiles_update_admin" on public.profiles;
create policy "profiles_update_admin" on public.profiles
  for update using (
    public.current_user_role() = 'super_admin'
    or (public.current_user_role() = 'admin' and hospital_id = public.current_user_hospital_id())
  );

-- patients: 관리자/원무과는 소속 병원 전체, 일반직원(staff)은 본인이 등록했거나 본인 예약과 연결된 고객만 열람/수정
drop policy if exists "patients_select" on public.patients;
create policy "patients_select" on public.patients
  for select using (
    public.current_user_role() = 'super_admin'
    or (
      public.current_user_role() in ('admin', 'desk')
      and hospital_id = public.current_user_hospital_id()
    )
    or (
      public.current_user_role() = 'staff'
      and hospital_id = public.current_user_hospital_id()
      and (
        created_by = auth.uid()
        or exists (
          select 1 from public.reservations r
          where r.patient_id = patients.id
            and r.created_by = auth.uid()
        )
      )
    )
  );

drop policy if exists "patients_insert" on public.patients;
create policy "patients_insert" on public.patients
  for insert with check (
    public.current_user_role() in ('super_admin', 'admin', 'desk', 'staff')
    and (public.current_user_role() = 'super_admin' or hospital_id = public.current_user_hospital_id())
  );

drop policy if exists "patients_update" on public.patients;
create policy "patients_update" on public.patients
  for update using (
    public.current_user_role() = 'super_admin'
    or (
      public.current_user_role() in ('admin', 'desk')
      and hospital_id = public.current_user_hospital_id()
    )
    or (
      public.current_user_role() = 'staff'
      and hospital_id = public.current_user_hospital_id()
      and (
        created_by = auth.uid()
        or exists (
          select 1 from public.reservations r
          where r.patient_id = patients.id
            and r.created_by = auth.uid()
        )
      )
    )
  );

drop policy if exists "patients_delete" on public.patients;
create policy "patients_delete" on public.patients
  for delete using (
    public.current_user_role() = 'super_admin'
    or (public.current_user_role() = 'admin' and hospital_id = public.current_user_hospital_id())
  );

-- reservations: 관리자/원무과는 소속 병원 전체, 일반직원(staff)은 본인이 등록한 예약만 열람/수정
drop policy if exists "reservations_select" on public.reservations;
create policy "reservations_select" on public.reservations
  for select using (
    public.current_user_role() = 'super_admin'
    or (
      public.current_user_role() in ('admin', 'desk')
      and hospital_id = public.current_user_hospital_id()
    )
    or (
      public.current_user_role() = 'staff'
      and hospital_id = public.current_user_hospital_id()
      and created_by = auth.uid()
    )
  );

drop policy if exists "reservations_insert" on public.reservations;
create policy "reservations_insert" on public.reservations
  for insert with check (
    public.current_user_role() in ('super_admin', 'admin', 'desk', 'staff')
    and (public.current_user_role() = 'super_admin' or hospital_id = public.current_user_hospital_id())
  );

drop policy if exists "reservations_update" on public.reservations;
create policy "reservations_update" on public.reservations
  for update using (
    public.current_user_role() = 'super_admin'
    or (
      public.current_user_role() in ('admin', 'desk')
      and hospital_id = public.current_user_hospital_id()
    )
    or (
      public.current_user_role() = 'staff'
      and hospital_id = public.current_user_hospital_id()
      and created_by = auth.uid()
    )
  );

drop policy if exists "reservations_delete" on public.reservations;
create policy "reservations_delete" on public.reservations
  for delete using (
    public.current_user_role() = 'super_admin'
    or (
      hospital_id = public.current_user_hospital_id()
      and (
        public.current_user_role() in ('admin', 'desk')
        or (created_by = auth.uid() and confirm_status = 'pending')
      )
    )
  );

-- daily_notices: 소속 병원만
drop policy if exists "notices_select" on public.daily_notices;
create policy "notices_select" on public.daily_notices
  for select using (
    public.current_user_role() = 'super_admin'
    or (public.current_user_role() is not null and hospital_id = public.current_user_hospital_id())
  );

drop policy if exists "notices_manage" on public.daily_notices;
create policy "notices_manage" on public.daily_notices
  for all using (
    public.current_user_role() = 'super_admin'
    or (public.current_user_role() in ('admin', 'desk') and hospital_id = public.current_user_hospital_id())
  )
  with check (
    public.current_user_role() = 'super_admin'
    or (public.current_user_role() in ('admin', 'desk') and hospital_id = public.current_user_hospital_id())
  );

-- clinic_settings: 소속 병원만
drop policy if exists "settings_select" on public.clinic_settings;
create policy "settings_select" on public.clinic_settings
  for select using (
    public.current_user_role() = 'super_admin'
    or (public.current_user_role() is not null and hospital_id = public.current_user_hospital_id())
  );

drop policy if exists "settings_manage" on public.clinic_settings;
create policy "settings_manage" on public.clinic_settings
  for all using (
    public.current_user_role() = 'super_admin'
    or (public.current_user_role() = 'admin' and hospital_id = public.current_user_hospital_id())
  )
  with check (
    public.current_user_role() = 'super_admin'
    or (public.current_user_role() = 'admin' and hospital_id = public.current_user_hospital_id())
  );

-- reservation_logs: 병원 관리자(소속 병원) 및 최고 관리자(전체)만 열람 및 개별 삭제 가능
drop policy if exists "reservation_logs_select" on public.reservation_logs;
create policy "reservation_logs_select" on public.reservation_logs
  for select using (
    public.current_user_role() = 'super_admin'
    or (public.current_user_role() = 'admin' and hospital_id = public.current_user_hospital_id())
  );

drop policy if exists "reservation_logs_delete" on public.reservation_logs;
create policy "reservation_logs_delete" on public.reservation_logs
  for delete using (
    public.current_user_role() = 'super_admin'
    or (public.current_user_role() = 'admin' and hospital_id = public.current_user_hospital_id())
  );

-- reservation_settlements: 일반직원(staff)은 열람 및 등록/수정 완전 차단! 원무과(desk), 병원관리자(admin), 최고관리자만 접근 가능
drop policy if exists "settlements_access" on public.reservation_settlements;
create policy "settlements_access" on public.reservation_settlements
  for all using (
    public.current_user_role() = 'super_admin'
    or (public.current_user_role() in ('admin', 'desk') and hospital_id = public.current_user_hospital_id())
  )
  with check (
    public.current_user_role() = 'super_admin'
    or (public.current_user_role() in ('admin', 'desk') and hospital_id = public.current_user_hospital_id())
  );

-- consumable_restocks: 일반직원(staff)은 열람 및 등록/수정 완전 차단! 원무과(desk), 병원관리자(admin), 최고관리자만 접근 가능
drop policy if exists "restocks_access" on public.consumable_restocks;
create policy "restocks_access" on public.consumable_restocks
  for all using (
    public.current_user_role() = 'super_admin'
    or (public.current_user_role() in ('admin', 'desk') and hospital_id = public.current_user_hospital_id())
  )
  with check (
    public.current_user_role() = 'super_admin'
    or (public.current_user_role() in ('admin', 'desk') and hospital_id = public.current_user_hospital_id())
  );

-- ============================================================================
-- 초기 데이터 시드: 최고 관리자(locolona) + 1호 병원(봄드림 항노화센터 / bomdream)
-- ============================================================================
do $$
declare
  v_bomdream_id uuid;
begin
  -- 1. 봄드림 항노화센터 등록
  insert into public.hospitals (name, slug, logo_url, is_active)
  values ('봄드림 항노화센터', 'bomdream', '', true)
  on conflict (slug) do update set name = excluded.name
  returning id into v_bomdream_id;

  -- 기존에 hospital_id 없이 등록된 데이터가 있다면 봄드림 병원으로 귀속
  update public.patients set hospital_id = v_bomdream_id where hospital_id is null;
  update public.reservations set hospital_id = v_bomdream_id where hospital_id is null;
  update public.daily_notices set hospital_id = v_bomdream_id where hospital_id is null;

  insert into public.clinic_settings (hospital_id, key, value)
  values
    (v_bomdream_id, 'max_per_slot', '2'::jsonb),
    (v_bomdream_id, 'treatment_presets', '["유포톤", "PRP IV", "PRP SKIN", "고압산소", "광양자", "알리온", "시크리톰", "코어셀", "엑소좀", "아티좀", "나드수액", "마운자로 처방", "보톡스", "줄기세포 상담"]'::jsonb),
    (v_bomdream_id, 'referrer_presets', '["원장님", "센터장", "실장님", "원무과", "지인소개"]'::jsonb)
  on conflict (hospital_id, key) do nothing;

  -- 기존 병원 프리셋에서도 '추출물' 제거 및 '시크리톰'을 '코어셀' 앞에 반영
  update public.clinic_settings
  set value = '["유포톤", "PRP IV", "PRP SKIN", "고압산소", "광양자", "알리온", "시크리톰", "코어셀", "엑소좀", "아티좀", "나드수액", "마운자로 처방", "보톡스", "줄기세포 상담"]'::jsonb
  where key = 'treatment_presets'
    and value::text like '%추출물%';

  -- 2. 시스템 최고 관리자 (id: locolona / pw: $1q2w3e4r$)
  if not exists (select 1 from public.profiles where lower(login_id) = 'locolona') then
    perform public._internal_create_auth_user(
      'locolona',
      'locolona@youngcell.local',
      '$1q2w3e4r$',
      '영셀 최고관리자',
      'super_admin',
      null
    );
  end if;

  -- 3. 봄드림 병원 관리자 (id: bomdream / pw: bombom1029)
  if not exists (select 1 from public.profiles where lower(login_id) = 'bomdream') then
    perform public._internal_create_auth_user(
      'bomdream',
      'bomdream@youngcell.local',
      'bombom1029',
      '봄드림 관리자',
      'admin',
      v_bomdream_id
    );
  end if;
end $$;

-- ============================================================================
-- Realtime 활성화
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

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'reservation_settlements'
  ) then
    alter publication supabase_realtime add table public.reservation_settlements;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'consumable_restocks'
  ) then
    alter publication supabase_realtime add table public.consumable_restocks;
  end if;
end $$;

-- PostgREST 스키마 캐시 즉시 갱신
notify pgrst, 'reload schema';
