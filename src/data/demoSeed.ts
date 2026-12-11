import type { DailyNotice, Patient, Reservation, UserProfile } from '@/types'
import { addDaysISO, getTodayISO, isSunday } from '@/utils/dates'

function nextClinicDay(base: string, offset: number): string {
  let cursor = base
  let remaining = Math.abs(offset)
  const step = offset >= 0 ? 1 : -1
  if (offset === 0) {
    return isSunday(cursor) ? addDaysISO(cursor, 1) : cursor
  }
  while (remaining > 0) {
    cursor = addDaysISO(cursor, step)
    if (!isSunday(cursor)) remaining--
  }
  return cursor
}

export const DEMO_PROFILES: UserProfile[] = [
  {
    id: 'demo-admin',
    email: 'admin@bomdream.kr',
    full_name: '김센터 (센터장)',
    role: 'admin',
    department: '센터관리',
    is_active: true,
  },
  {
    id: 'demo-desk',
    email: 'desk@bomdream.kr',
    full_name: '박원무 (원무과)',
    role: 'desk',
    department: '원무과',
    is_active: true,
  },
  {
    id: 'demo-staff',
    email: 'staff@bomdream.kr',
    full_name: '이상담 (상담실)',
    role: 'staff',
    department: '상담팀',
    is_active: true,
  },
]

export function createDemoSeedData(): {
  patients: Patient[]
  reservations: Reservation[]
  notices: DailyNotice[]
} {
  const today = nextClinicDay(getTodayISO(), 0)
  const yesterday = nextClinicDay(today, -1)
  const tomorrow = nextClinicDay(today, 1)
  const dayAfter = nextClinicDay(today, 2)

  const patients: Patient[] = [
    {
      id: 'pat-1',
      name: '김서연',
      gender: '여',
      birth_date: '1978-04-12',
      phone: '010-1234-5678',
      grade: 'royal',
      memo: '로얄 패키지 진행 중 / 고압산소 선호',
    },
    {
      id: 'pat-2',
      name: '박민준',
      gender: '남',
      birth_date: '1972-11-03',
      phone: '010-2345-6789',
      grade: 'gold',
      memo: '골드(4/6회) 진행 중',
    },
    {
      id: 'pat-3',
      name: '이은지',
      gender: '여',
      birth_date: '1986-08-21',
      phone: '010-3456-7890',
      grade: 'normal',
      memo: '알리온 리프팅 3회 선결제',
    },
    {
      id: 'pat-4',
      name: '정하늘',
      gender: '여',
      birth_date: '1981-02-15',
      phone: '010-4567-8901',
      grade: 'vip',
      memo: '원장님 소개 VIP / 줄기세포 상담 예정',
    },
    {
      id: 'pat-5',
      name: '최도윤',
      gender: '남',
      birth_date: '1969-09-30',
      phone: '010-5678-9012',
      grade: 'normal',
      memo: '마운자로 정기 처방',
    },
    {
      id: 'pat-6',
      name: '한지우',
      gender: '여',
      birth_date: '1990-06-05',
      phone: '010-6789-0123',
      grade: 'staff',
      memo: '협력사 직원 데모 방문',
    },
  ]

  const reservations: Reservation[] = [
    {
      id: 'res-1',
      reservation_date: yesterday,
      time_slot: '10:00',
      referrer: '원장님',
      patient_id: 'pat-3',
      patient_name: '이은지',
      gender: '여',
      birth_date: '1986-08-21',
      phone: '010-3456-7890',
      notes: '',
      payment_note: '선결제 (알리온 3회)',
      is_prepaid: true,
      treatment: '알리온 1/3회차 + 이마보톡스',
      highlight_type: 'none',
      confirm_status: 'confirmed',
      treatment_status: 'completed',
    },
    {
      id: 'res-2',
      reservation_date: today,
      time_slot: '09:30',
      referrer: '센터장',
      patient_id: 'pat-1',
      patient_name: '김서연',
      gender: '여',
      birth_date: '1978-04-12',
      phone: '010-1234-5678',
      notes: '로얄',
      payment_note: '선결제',
      is_prepaid: true,
      treatment: '유포톤+PRP IV+추출물+코어셀+고압산소',
      highlight_type: 'royal',
      confirm_status: 'confirmed',
      treatment_status: 'completed',
    },
    {
      id: 'res-3',
      reservation_date: today,
      time_slot: '09:30',
      referrer: '실장님',
      patient_id: 'pat-3',
      patient_name: '이은지',
      gender: '여',
      birth_date: '1986-08-21',
      phone: '010-3456-7890',
      notes: '10분 늦음 연락옴',
      payment_note: '선결제 (알리온 3회)',
      is_prepaid: true,
      treatment: '알리온 2/3회차 + PRP SKIN',
      highlight_type: 'none',
      confirm_status: 'confirmed',
      treatment_status: 'pending',
    },
    {
      id: 'res-4',
      reservation_date: today,
      time_slot: '10:30',
      referrer: '원장님',
      patient_id: 'pat-4',
      patient_name: '정하늘',
      gender: '여',
      birth_date: '1981-02-15',
      phone: '010-4567-8901',
      notes: 'VIP 상담 후 원장님 면담',
      payment_note: '혈액검사 오더 확인',
      is_prepaid: false,
      treatment: '줄기세포 상담 + 혈액검사(NK cell)',
      highlight_type: 'vip',
      confirm_status: 'pending',
      treatment_status: 'pending',
    },
    {
      id: 'res-5',
      reservation_date: today,
      time_slot: '14:00',
      referrer: '원장님',
      patient_id: 'pat-2',
      patient_name: '박민준',
      gender: '남',
      birth_date: '1972-11-03',
      phone: '010-2345-6789',
      notes: '골드(4/6회)',
      payment_note: '패키지 차감',
      is_prepaid: true,
      treatment: '광양자+PRP IV+아티좀+고압산소',
      highlight_type: 'royal',
      confirm_status: 'confirmed',
      treatment_status: 'pending',
    },
    {
      id: 'res-6',
      reservation_date: today,
      time_slot: '15:00',
      referrer: '지인소개',
      patient_id: 'pat-5',
      patient_name: '최도윤',
      gender: '남',
      birth_date: '1969-09-30',
      phone: '010-5678-9012',
      notes: '마운자로',
      payment_note: '당일결제 예정',
      is_prepaid: false,
      treatment: '마운자로 처방 + 나드수액',
      highlight_type: 'none',
      confirm_status: 'pending',
      treatment_status: 'pending',
    },
    {
      id: 'res-7',
      reservation_date: today,
      time_slot: '16:00',
      referrer: '센터장',
      patient_id: 'pat-6',
      patient_name: '한지우',
      gender: '여',
      birth_date: '1990-06-05',
      phone: '010-6789-0123',
      notes: '협력사 직원 데모',
      payment_note: '',
      is_prepaid: false,
      treatment: '코어셀 데모',
      highlight_type: 'staff',
      confirm_status: 'cancelled',
      treatment_status: 'cancelled',
    },
    {
      id: 'res-8',
      reservation_date: tomorrow,
      time_slot: '10:00',
      referrer: '센터장',
      patient_id: 'pat-1',
      patient_name: '김서연',
      gender: '여',
      birth_date: '1978-04-12',
      phone: '010-1234-5678',
      notes: '로얄 (경과체크)',
      payment_note: '선결제',
      is_prepaid: true,
      treatment: '광양자 3/10회차 + 나드수액',
      highlight_type: 'royal',
      confirm_status: 'pending',
      treatment_status: 'pending',
    },
    {
      id: 'res-9',
      reservation_date: dayAfter,
      time_slot: '11:00',
      referrer: '실장님',
      patient_id: 'pat-2',
      patient_name: '박민준',
      gender: '남',
      birth_date: '1972-11-03',
      phone: '010-2345-6789',
      notes: '골드(5/6회)',
      payment_note: '선결제',
      is_prepaid: true,
      treatment: 'PRP SKIN 2/3회차 + 고압산소',
      highlight_type: 'royal',
      confirm_status: 'pending',
      treatment_status: 'pending',
    },
  ]

  const notices: DailyNotice[] = [
    {
      id: 'notice-1',
      notice_date: tomorrow,
      content: '오후 원내 세미나로 인해 오전 진료 위주로 예약 배정 부탁드립니다.',
      restriction: 'none',
    },
  ]

  return { patients, reservations, notices }
}
