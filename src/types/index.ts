export type UserRole = 'admin' | 'desk' | 'staff'

export type Gender = '' | '여' | '남'

export type PatientGrade = 'normal' | 'royal' | 'gold' | 'vip' | 'staff'

export type HighlightType = 'none' | 'royal' | 'vip' | 'staff'

export type ConfirmStatus = 'pending' | 'confirmed' | 'cancelled'

export type TreatmentStatus = 'pending' | 'completed' | 'cancelled'

export type NoticeRestriction = 'none' | 'morning_only' | 'afternoon_only' | 'closed'

export interface UserProfile {
  id: string
  email: string
  full_name: string
  role: UserRole
  department?: string
  is_active: boolean
  created_at?: string
}

export interface Patient {
  id: string
  name: string
  gender: Gender
  birth_date: string
  phone: string
  grade: PatientGrade
  memo: string
  created_at?: string
  updated_at?: string
}

export interface Reservation {
  id: string
  reservation_date: string // YYYY-MM-DD
  time_slot: string // HH:mm e.g. '09:30'
  referrer: string
  patient_id: string | null
  patient_name: string
  gender: Gender
  birth_date: string
  phone: string
  notes: string
  payment_note: string
  is_prepaid: boolean
  treatment: string
  highlight_type: HighlightType
  confirm_status: ConfirmStatus
  treatment_status: TreatmentStatus
  confirmed_by?: string | null
  confirmed_at?: string | null
  completed_by?: string | null
  completed_at?: string | null
  created_by?: string | null
  updated_by?: string | null
  created_at?: string
  updated_at?: string
}

export type ReservationInput = Omit<
  Reservation,
  'id' | 'created_at' | 'updated_at' | 'confirmed_by' | 'confirmed_at' | 'completed_by' | 'completed_at'
>

export interface DailyNotice {
  id: string
  notice_date: string // YYYY-MM-DD
  content: string
  restriction: NoticeRestriction
  created_by?: string | null
  created_at?: string
}

export interface ClinicSettings {
  max_per_slot: number
  treatment_presets: string[]
  referrer_presets: string[]
}

export interface ParsedImportReservation {
  sheetName: string
  rowNumber: number
  reservation_date: string
  time_slot: string
  referrer: string
  patient_name: string
  gender: Gender
  birth_date: string
  phone: string
  notes: string
  payment_note: string
  is_prepaid: boolean
  treatment: string
  highlight_type: HighlightType
  confirm_status: ConfirmStatus
  treatment_status: TreatmentStatus
  isDuplicate?: boolean
}

export interface ParsedImportNotice {
  sheetName: string
  rowNumber: number
  notice_date: string
  content: string
  restriction: NoticeRestriction
}

export interface SheetParseSummary {
  sheetName: string
  selected: boolean
  reservationCount: number
  noticeCount: number
  skippedRows: number
  detectedYear: number
  warnings: string[]
}
