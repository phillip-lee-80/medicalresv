# 봄드림 항노화센터 방문예약 관리 시스템

Vue 3 + TypeScript + Tailwind CSS + Pinia + **Supabase (PostgreSQL / Auth / RLS / Realtime)** 기반으로 구축된 병원 방문예약 관리 웹 애플리케이션입니다.

## 주요 기능

1. **시트형 방문예약 보드 (`일간` / `주간(월~토)` / `월간 시트` / `월간 캘린더`)**
   - 오전(`09:30~11:30`, 크림색 구분) / 오후(`14:00~17:00`) 30분 슬롯 자동 구성
   - 동일 시간대 정원(`2명`) 표시 및 초과 시 예외 확인 경고
   - 오늘 날짜(`:진행 당일`) 자동 강조, 선결제 노란색 강조, 로얄/골드/VIP 행 색상 강조
   - 일자별 공지/휴무 배너 등록 및 진료 제한(오전만/오후만/휴진) 자동 경고
   - Supabase Realtime으로 원무과·상담실 여러 PC 화면에 실시간 동기화
2. **엄격한 역할 기반 권한 분리 (UI + Supabase RLS/Trigger 이중 보호)**
   - **일반 직원 (`staff`)**: 예약 조회·등록·수정, 고객 이력 조회 (`예약확정`·`시술여부`는 읽기 전용)
   - **원무과 (`desk`)**: `예약확정(V)` · `시술여부(V)` · `취소` 원클릭 체크 + 일자별 공지 관리 + 엑셀 가져오기
   - **관리자 (`admin`)**: 전체 권한 + 직원 역할 변경 + 시술/예약자 프리셋 설정
3. **기존 구글 시트 일괄 가져오기 (Import) & 엑셀 내보내기 (Export)**
   - 구글 시트에서 `파일 → 다운로드 → Microsoft Excel (.xlsx)`로 저장한 파일을 그대로 업로드
   - 월별 탭(`26.2월`~`26.12월`), 세로 병합 날짜, 숨긴 열/추가 열 변동, 공지 배너, `V`/`취소` 상태 자동 인식 및 중복 방지
4. **고객 마스터 & 방문 이력 조회**
   - 예약 등록 시 기존 고객 자동완성 및 고객별 과거~예정 시술 이력 타임라인 조회

---

## 빠른 시작 (로컬 실행)

```bash
npm install
npm run dev
```

> `.env` 파일이 없어도 **로컬 데모 모드**로 즉시 실행되며, 상단 바에서 **관리자 / 원무과 / 일반 직원** 권한을 전환하며 모든 기능을 테스트할 수 있습니다.

---

## Supabase 실서버 연동 방법 (5분 설정)

1. **[Supabase](https://supabase.com)에서 새 프로젝트 생성**
   - Region(리전): **Northeast Asia (Seoul) — `ap-northeast-2`** 선택
2. **DB 테이블 및 권한 정책(RLS) 생성**
   - Supabase 대시보드 좌측 **SQL Editor** → `supabase/schema.sql` 전체 내용을 복사해 실행 (`Run`)
3. **환경변수 설정**
   - `.env.example`을 복사하여 `.env` 파일 생성
   - Supabase 대시보드 **Project Settings → API**에서 `Project URL`과 `anon public` 키 입력:
     ```env
     VITE_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
     VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
     ```
4. **최초 관리자 계정 생성**
   - 앱 실행 후 로그인 화면의 **신규 직원 등록**에서 첫 계정을 만들면 자동으로 `admin`(관리자) 권한이 부여됩니다.
   - 이후 가입하는 직원은 `staff`(일반 직원)로 생성되며, 관리자가 **권한 · 설정** 탭에서 `원무과(desk)`로 지정할 수 있습니다.

---

## 무료 배포 및 7일 일시정지 방지

- **무료 웹 배포**: GitHub에 푸시 후 **Vercel** 또는 **Cloudflare Pages**에 연결하고 환경변수(`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`)만 입력하면 무료 HTTPS 도메인으로 바로 배포됩니다.
- **Supabase 무료 플랜 7일 미사용 정지 방지**: `.github/workflows/supabase-keepalive.yml`이 포함되어 있습니다. GitHub 저장소 `Settings → Secrets and variables → Actions`에 `SUPABASE_URL`과 `SUPABASE_ANON_KEY`를 등록하면 5일마다 자동으로 핑을 보내 연휴 중에도 DB가 멈추지 않습니다.
