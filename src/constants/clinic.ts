import type { ConsumableItemDef, HighlightType, PatientGrade, UserRole } from '@/types'

export const MORNING_SLOTS = ['09:30', '10:00', '10:30', '11:00', '11:30'] as const
export const AFTERNOON_SLOTS = [
  '14:00',
  '14:30',
  '15:00',
  '15:30',
  '16:00',
  '16:30',
  '17:00',
] as const

export const ALL_TIME_SLOTS = [...MORNING_SLOTS, ...AFTERNOON_SLOTS] as const

export const DEFAULT_MAX_PER_SLOT = 2

export const DEFAULT_TREATMENT_PRESETS = [
  '유포톤',
  'PRP IV',
  'PRP SKIN',
  '고압산소',
  '광양자',
  '알리온',
  '코어셀',
  '엑소좀',
  '아티좀',
  '추출물',
  '나드수액',
  '마운자로 처방',
  '보톡스',
  '줄기세포 상담',
]

export const DEFAULT_REFERRER_PRESETS = [
  '원장님',
  '센터장',
  '실장님',
  '원무과',
  '지인소개',
]

export const DEFAULT_CONSUMABLE_ITEMS: ConsumableItemDef[] = [
  { key: 'euphoton_kit', label: '유포톤KIT', stockLabel: '유포톤 KIT', group: '소모품 사용' },
  { key: 'prp_kit', label: 'PRP KIT', stockLabel: 'PRP KIT', group: '소모품 사용' },
  { key: 'skin_2cc', label: 'Skin 2cc', stockLabel: 'Skin 부스터(2cc)', group: '소모품 사용' },
  { key: 'artisome', label: '아티좀', stockLabel: 'ArtiSome(2cc)', group: '소모품 사용' },
  { key: 'secretome', label: '추출물', stockLabel: '시크리톰(12cc)', group: '소모품 사용' },
  { key: 'corecell', label: '코어셀', stockLabel: 'CoreCell', group: '소모품 사용' },
  { key: 'iv_fluid', label: '수액', stockLabel: '수액', group: '소모품 사용' },
  { key: 'articell_ampoule', label: '앰플', stockLabel: '앰플(아티셀)', group: '아티셀' },
  { key: 'articell_cream', label: '크림', stockLabel: '크림(아티셀)', group: '아티셀' },
]

export const ROLE_META: Record<
  UserRole,
  { label: string; shortLabel: string; description: string; badgeClass: string }
> = {
  super_admin: {
    label: '최고 관리자',
    shortLabel: '최고관리자',
    description: '전체 병원 생성·관리, 월별 병원 통계 대시보드, 시스템 설정',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
  },
  admin: {
    label: '병원 관리자',
    shortLabel: '관리자',
    description: '병원 멤버 관리(원무과/일반직원), 관리자 설정, 전체 예약·프리셋 관리',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  desk: {
    label: '원무과',
    shortLabel: '원무과',
    description: '예약확정(V) 및 시술여부(V) 체크, 일자별 공지 관리, 예약 등록/수정',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
  },
  staff: {
    label: '일반직원',
    shortLabel: '일반직원',
    description: '예약 등록/수정 및 고객 이력 조회 (예약확정·시술여부는 원무과 전용)',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
}

export const HIGHLIGHT_META: Record<
  HighlightType,
  { label: string; rowClass: string; dotClass: string }
> = {
  none: {
    label: '기본',
    rowClass: 'bg-white hover:bg-slate-50/90',
    dotClass: 'bg-white border border-slate-300',
  },
  royal: {
    label: '로얄 / 골드 (VIP 패키지)',
    rowClass: 'bg-orange-50/85 hover:bg-orange-100/75',
    dotClass: 'bg-orange-200 border border-orange-300',
  },
  vip: {
    label: '특별 / 외부 VIP',
    rowClass: 'bg-sky-50/85 hover:bg-sky-100/75',
    dotClass: 'bg-sky-200 border border-sky-300',
  },
  staff: {
    label: '직원 / 지인 / 데모',
    rowClass: 'bg-slate-100/85 hover:bg-slate-200/70',
    dotClass: 'bg-slate-300 border border-slate-400',
  },
}

export const PATIENT_GRADE_META: Record<
  PatientGrade,
  { label: string; badgeClass: string }
> = {
  normal: { label: '일반', badgeClass: 'bg-slate-100 text-slate-600' },
  royal: { label: '로얄', badgeClass: 'bg-rose-100 text-rose-700 font-semibold' },
  gold: { label: '골드', badgeClass: 'bg-amber-100 text-amber-800 font-semibold' },
  vip: { label: 'VIP', badgeClass: 'bg-sky-100 text-sky-700 font-semibold' },
  staff: { label: '직원/지인', badgeClass: 'bg-slate-200 text-slate-700' },
}

export const NOTICE_RESTRICTION_META = {
  none: { label: '일반 공지', badgeClass: 'bg-rose-100 text-rose-700' },
  morning_only: { label: '오전 진료만 운영', badgeClass: 'bg-amber-100 text-amber-800' },
  afternoon_only: { label: '오후 진료만 운영', badgeClass: 'bg-indigo-100 text-indigo-800' },
  closed: { label: '종일 휴진', badgeClass: 'bg-red-100 text-red-800' },
} as const
