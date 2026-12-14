export type UserRole = 'super_admin' | 'admin' | 'desk' | 'staff'

export type Gender = '' | '여' | '남'

export type PatientGrade = 'normal' | 'royal' | 'gold' | 'vip' | 'staff'

export type HighlightType = 'none' | 'royal' | 'vip' | 'staff'

export type ConfirmStatus = 'pending' | 'confirmed' | 'cancelled'

export type TreatmentStatus = 'pending' | 'completed' | 'cancelled'

export type NoticeRestriction = 'none' | 'morning_only' | 'afternoon_only' | 'closed'

export interface Hospital {
  id: string
  slug: string
  name: string
  logo_url: string
  is_active: boolean
  created_at?: string
  updated_at?: string
}

export interface HospitalMonthlyStat {
  hospital_id: string
  hospital_name: string
  slug: string
  is_active: boolean
  total_count: number
  confirmed_count: number
  completed_count: number
  cancelled_count: number
}

export interface SuperDbOverview {
  db_size_bytes: number
  db_size_pretty: string
  limit_bytes: number
  usage_percent: number
  total_hospitals: number
  total_patients: number
  total_reservations: number
  total_logs: number
}

export interface UserProfile {
  id: string
  hospital_id: string | null
  login_id: string | null
  email: string
  full_name: string
  role: UserRole
  department?: string
  is_active: boolean
  created_at?: string
}

export interface Patient {
  id: string
  hospital_id?: string | null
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
  hospital_id?: string | null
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

export interface BoardSummaryItem {
  id: string
  reservation_date: string
  time_slot: string
  referrer: string
  patient_name: string
  treatment: string
  highlight_type: HighlightType
  confirm_status: ConfirmStatus
  treatment_status: TreatmentStatus
  is_own: boolean
}

export interface DailyNotice {
  id: string
  hospital_id?: string | null
  notice_date: string // YYYY-MM-DD
  content: string
  restriction: NoticeRestriction
  created_by?: string | null
  created_at?: string
}

export type ReservationLogAction = 'create' | 'update' | 'status_change' | 'delete'

export interface ReservationLogChange {
  old?: string | boolean | null
  new?: string | boolean | null
}

export interface ReservationLog {
  id: string
  hospital_id: string | null
  reservation_id: string | null
  action: ReservationLogAction
  actor_id: string | null
  actor_name: string
  actor_login_id: string
  actor_role: UserRole | string
  reservation_date: string | null
  time_slot: string
  patient_name: string
  changes: Record<string, ReservationLogChange>
  created_at: string
}

export interface ClinicSettings {
  max_per_slot: number
  treatment_presets: string[]
  referrer_presets: string[]
  consumable_items: ConsumableItemDef[]
}

export interface ConsumableItemDef {
  key: string
  label: string
  stockLabel?: string
  group: string
}

export interface ReservationSettlement {
  id: string
  hospital_id: string
  reservation_id: string
  counselor: string
  session_info: string
  stage_info: string
  iv_practitioner: string
  amount: number
  consumables: Record<string, number>
  memo: string
  updated_by?: string | null
  created_at?: string
  updated_at?: string
}

export interface ReservationSettlementInput {
  counselor: string
  session_info: string
  stage_info: string
  iv_practitioner: string
  amount: number
  consumables: Record<string, number>
  memo?: string
}

export interface ConsumableRestock {
  id: string
  hospital_id: string
  restock_date: string // YYYY-MM-DD
  quantities: Record<string, number>
  note: string
  created_by?: string | null
  created_at?: string
  updated_at?: string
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
