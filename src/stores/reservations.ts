import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth'
import { createDemoSeedData } from '@/data/demoSeed'
import {
  DEFAULT_MAX_PER_SLOT,
  DEFAULT_REFERRER_PRESETS,
  DEFAULT_TREATMENT_PRESETS,
} from '@/constants/clinic'
import { formatPhoneNumber } from '@/utils/dates'
import type {
  ClinicSettings,
  ConfirmStatus,
  DailyNotice,
  ParsedImportNotice,
  ParsedImportReservation,
  Patient,
  PatientGrade,
  Reservation,
  ReservationInput,
  TreatmentStatus,
} from '@/types'

const DEMO_STORAGE_KEY = 'bomdream_clinic_demo_v1'

interface DemoStoragePayload {
  patients: Patient[]
  reservations: Reservation[]
  notices: DailyNotice[]
  settings: ClinicSettings
}

function defaultSettings(): ClinicSettings {
  return {
    max_per_slot: DEFAULT_MAX_PER_SLOT,
    treatment_presets: [...DEFAULT_TREATMENT_PRESETS],
    referrer_presets: [...DEFAULT_REFERRER_PRESETS],
  }
}

function inferPatientGrade(notes: string, highlightType: Reservation['highlight_type']): PatientGrade {
  const n = notes.toLowerCase()
  if (n.includes('로얄') || n.includes('royal')) return 'royal'
  if (n.includes('골드') || n.includes('gold')) return 'gold'
  if (highlightType === 'vip' || n.includes('vip') || n.includes('단장') || n.includes('총장')) return 'vip'
  if (highlightType === 'staff' || n.includes('직원') || n.includes('데모')) return 'staff'
  return 'normal'
}

export const useReservationStore = defineStore('reservations', () => {
  const reservations = ref<Reservation[]>([])
  const patients = ref<Patient[]>([])
  const notices = ref<DailyNotice[]>([])
  const settings = ref<ClinicSettings>(defaultSettings())
  const loading = ref(false)
  const loaded = ref(false)
  const realtimeConnected = ref(false)

  let realtimeChannel: RealtimeChannel | null = null

  function persistDemoData() {
    const payload: DemoStoragePayload = {
      patients: patients.value,
      reservations: reservations.value,
      notices: notices.value,
      settings: settings.value,
    }
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(payload))
  }

  function loadDemoData() {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY)
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as DemoStoragePayload
        patients.value = parsed.patients || []
        reservations.value = parsed.reservations || []
        notices.value = parsed.notices || []
        settings.value = { ...defaultSettings(), ...(parsed.settings || {}) }
        return
      } catch {
        // Fallback to fresh seed
      }
    }
    const seed = createDemoSeedData()
    patients.value = seed.patients
    reservations.value = seed.reservations
    notices.value = seed.notices
    settings.value = defaultSettings()
    persistDemoData()
  }

  function resetDemoData() {
    localStorage.removeItem(DEMO_STORAGE_KEY)
    loadDemoData()
  }

  function cleanupRealtime() {
    if (realtimeChannel && supabase) {
      supabase.removeChannel(realtimeChannel)
      realtimeChannel = null
      realtimeConnected.value = false
    }
  }

  function setupRealtime() {
    const auth = useAuthStore()
    if (auth.demoMode || !supabase) return
    cleanupRealtime()

    realtimeChannel = supabase
      .channel('clinic-live-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'reservations' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const incoming = payload.new as Reservation
            if (!reservations.value.some((r) => r.id === incoming.id)) {
              reservations.value.push(incoming)
            }
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as Reservation
            const idx = reservations.value.findIndex((r) => r.id === updated.id)
            if (idx >= 0) reservations.value[idx] = updated
            else reservations.value.push(updated)
          } else if (payload.eventType === 'DELETE') {
            const removed = payload.old as { id: string }
            reservations.value = reservations.value.filter((r) => r.id !== removed.id)
          }
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'daily_notices' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const incoming = payload.new as DailyNotice
            if (!notices.value.some((n) => n.id === incoming.id)) {
              notices.value.push(incoming)
            }
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as DailyNotice
            const idx = notices.value.findIndex((n) => n.id === updated.id)
            if (idx >= 0) notices.value[idx] = updated
          } else if (payload.eventType === 'DELETE') {
            const removed = payload.old as { id: string }
            notices.value = notices.value.filter((n) => n.id !== removed.id)
          }
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'patients' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const incoming = payload.new as Patient
            if (!patients.value.some((p) => p.id === incoming.id)) {
              patients.value.push(incoming)
            }
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as Patient
            const idx = patients.value.findIndex((p) => p.id === updated.id)
            if (idx >= 0) patients.value[idx] = updated
          } else if (payload.eventType === 'DELETE') {
            const removed = payload.old as { id: string }
            patients.value = patients.value.filter((p) => p.id !== removed.id)
          }
        },
      )
      .subscribe((status) => {
        realtimeConnected.value = status === 'SUBSCRIBED'
      })
  }

  async function fetchAll() {
    const auth = useAuthStore()
    loading.value = true
    try {
      if (auth.demoMode || !supabase) {
        loadDemoData()
        loaded.value = true
        return
      }

      const [resResult, patResult, noticeResult, setResult] = await Promise.all([
        supabase
          .from('reservations')
          .select('*')
          .order('reservation_date', { ascending: true })
          .order('time_slot', { ascending: true })
          .order('created_at', { ascending: true }),
        supabase.from('patients').select('*').order('name', { ascending: true }),
        supabase.from('daily_notices').select('*').order('notice_date', { ascending: true }),
        supabase.from('clinic_settings').select('*'),
      ])

      if (resResult.error) throw resResult.error
      if (patResult.error) throw patResult.error
      if (noticeResult.error) throw noticeResult.error

      reservations.value = (resResult.data || []) as Reservation[]
      patients.value = (patResult.data || []) as Patient[]
      notices.value = (noticeResult.data || []) as DailyNotice[]

      if (setResult.data && setResult.data.length > 0) {
        const next = defaultSettings()
        for (const row of setResult.data as { key: string; value: unknown }[]) {
          if (row.key === 'max_per_slot' && typeof row.value === 'number') {
            next.max_per_slot = row.value
          } else if (row.key === 'treatment_presets' && Array.isArray(row.value)) {
            next.treatment_presets = row.value as string[]
          } else if (row.key === 'referrer_presets' && Array.isArray(row.value)) {
            next.referrer_presets = row.value as string[]
          }
        }
        settings.value = next
      }

      loaded.value = true
      setupRealtime()
    } finally {
      loading.value = false
    }
  }

  function findMatchingPatient(name: string, phone: string): Patient | undefined {
    const cleanName = name.trim()
    const cleanPhone = formatPhoneNumber(phone)
    if (cleanPhone) {
      const byBoth = patients.value.find(
        (p) => p.name.trim() === cleanName && formatPhoneNumber(p.phone) === cleanPhone,
      )
      if (byBoth) return byBoth
    }
    return patients.value.find((p) => p.name.trim() === cleanName)
  }

  async function upsertPatientFromReservation(input: ReservationInput): Promise<string | null> {
    const auth = useAuthStore()
    const cleanName = input.patient_name.trim()
    if (!cleanName) return null

    const cleanPhone = formatPhoneNumber(input.phone || '')
    const existing =
      (input.patient_id ? patients.value.find((p) => p.id === input.patient_id) : undefined) ||
      findMatchingPatient(cleanName, cleanPhone)

    const inferredGrade = inferPatientGrade(input.notes || '', input.highlight_type)

    if (existing) {
      const updatedFields: Partial<Patient> = {}
      if (input.gender && !existing.gender) updatedFields.gender = input.gender
      if (input.birth_date && !existing.birth_date) updatedFields.birth_date = input.birth_date
      if (cleanPhone && !existing.phone) updatedFields.phone = cleanPhone
      if (inferredGrade !== 'normal' && existing.grade === 'normal') {
        updatedFields.grade = inferredGrade
      }

      if (Object.keys(updatedFields).length > 0) {
        if (auth.demoMode || !supabase) {
          Object.assign(existing, updatedFields)
          persistDemoData()
        } else {
          await supabase.from('patients').update(updatedFields).eq('id', existing.id)
          Object.assign(existing, updatedFields)
        }
      }
      return existing.id
    }

    const newPatientPayload: Omit<Patient, 'id' | 'created_at' | 'updated_at'> = {
      name: cleanName,
      gender: input.gender || '',
      birth_date: input.birth_date || '',
      phone: cleanPhone,
      grade: inferredGrade,
      memo: input.notes || '',
    }

    if (auth.demoMode || !supabase) {
      const created: Patient = {
        id: `pat-${crypto.randomUUID()}`,
        ...newPatientPayload,
        created_at: new Date().toISOString(),
      }
      patients.value.push(created)
      persistDemoData()
      return created.id
    }

    const { data, error } = await supabase
      .from('patients')
      .insert(newPatientPayload)
      .select()
      .single()

    if (error) {
      console.error('Patient upsert failed:', error)
      return null
    }
    const created = data as Patient
    if (!patients.value.some((p) => p.id === created.id)) {
      patients.value.push(created)
    }
    return created.id
  }

  async function saveReservation(input: ReservationInput, editingId?: string): Promise<Reservation> {
    const auth = useAuthStore()
    const cleanInput: ReservationInput = {
      ...input,
      patient_name: input.patient_name.trim(),
      phone: formatPhoneNumber(input.phone || ''),
      referrer: (input.referrer || '').trim(),
      notes: (input.notes || '').trim(),
      payment_note: (input.payment_note || '').trim(),
      treatment: (input.treatment || '').trim(),
    }

    // 일반 직원(staff)은 상태 변경 불가 보장
    if (!auth.canCheckStatus) {
      if (editingId) {
        const existing = reservations.value.find((r) => r.id === editingId)
        cleanInput.confirm_status = existing?.confirm_status ?? 'pending'
        cleanInput.treatment_status = existing?.treatment_status ?? 'pending'
      } else {
        cleanInput.confirm_status = 'pending'
        cleanInput.treatment_status = 'pending'
      }
    }

    const patientId = await upsertPatientFromReservation(cleanInput)
    cleanInput.patient_id = patientId

    if (auth.demoMode || !supabase) {
      const now = new Date().toISOString()
      if (editingId) {
        const idx = reservations.value.findIndex((r) => r.id === editingId)
        if (idx === -1) throw new Error('예약을 찾을 수 없습니다.')
        const updated: Reservation = {
          ...reservations.value[idx],
          ...cleanInput,
          updated_by: auth.user?.id ?? null,
          updated_at: now,
        }
        reservations.value[idx] = updated
        persistDemoData()
        return updated
      } else {
        const created: Reservation = {
          id: `res-${crypto.randomUUID()}`,
          ...cleanInput,
          created_by: auth.user?.id ?? null,
          updated_by: auth.user?.id ?? null,
          created_at: now,
          updated_at: now,
        }
        reservations.value.push(created)
        persistDemoData()
        return created
      }
    }

    if (editingId) {
      const { data, error } = await supabase
        .from('reservations')
        .update(cleanInput)
        .eq('id', editingId)
        .select()
        .single()
      if (error) throw error
      const updated = data as Reservation
      const idx = reservations.value.findIndex((r) => r.id === updated.id)
      if (idx >= 0) reservations.value[idx] = updated
      return updated
    } else {
      const { data, error } = await supabase
        .from('reservations')
        .insert(cleanInput)
        .select()
        .single()
      if (error) throw error
      const created = data as Reservation
      if (!reservations.value.some((r) => r.id === created.id)) {
        reservations.value.push(created)
      }
      return created
    }
  }

  async function deleteReservation(id: string) {
    const auth = useAuthStore()
    if (auth.demoMode || !supabase) {
      reservations.value = reservations.value.filter((r) => r.id !== id)
      persistDemoData()
      return
    }
    const { error } = await supabase.from('reservations').delete().eq('id', id)
    if (error) throw error
    reservations.value = reservations.value.filter((r) => r.id !== id)
  }

  async function updateConfirmStatus(id: string, status: ConfirmStatus) {
    const auth = useAuthStore()
    if (!auth.canCheckStatus) {
      throw new Error('예약확정 체크는 원무과 또는 관리자만 가능합니다.')
    }
    const target = reservations.value.find((r) => r.id === id)
    if (!target) return

    const patch: Partial<Reservation> = {
      confirm_status: status,
      ...(status === 'cancelled' ? { treatment_status: 'cancelled' as TreatmentStatus } : {}),
      ...(status !== 'cancelled' && target.treatment_status === 'cancelled'
        ? { treatment_status: 'pending' as TreatmentStatus }
        : {}),
    }

    if (auth.demoMode || !supabase) {
      Object.assign(target, patch, {
        confirmed_by: auth.user?.id ?? null,
        confirmed_at: new Date().toISOString(),
      })
      persistDemoData()
      return
    }

    const { data, error } = await supabase
      .from('reservations')
      .update(patch)
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    const idx = reservations.value.findIndex((r) => r.id === id)
    if (idx >= 0) reservations.value[idx] = data as Reservation
  }

  async function updateTreatmentStatus(id: string, status: TreatmentStatus) {
    const auth = useAuthStore()
    if (!auth.canCheckStatus) {
      throw new Error('시술여부 체크는 원무과 또는 관리자만 가능합니다.')
    }
    const target = reservations.value.find((r) => r.id === id)
    if (!target) return

    const patch: Partial<Reservation> = {
      treatment_status: status,
      ...(status === 'completed' && target.confirm_status === 'pending'
        ? { confirm_status: 'confirmed' as ConfirmStatus }
        : {}),
    }

    if (auth.demoMode || !supabase) {
      Object.assign(target, patch, {
        completed_by: auth.user?.id ?? null,
        completed_at: new Date().toISOString(),
      })
      persistDemoData()
      return
    }

    const { data, error } = await supabase
      .from('reservations')
      .update(patch)
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    const idx = reservations.value.findIndex((r) => r.id === id)
    if (idx >= 0) reservations.value[idx] = data as Reservation
  }

  async function saveNotice(
    payload: Omit<DailyNotice, 'id' | 'created_at' | 'created_by'>,
    editingId?: string,
  ) {
    const auth = useAuthStore()
    if (!auth.canManageNotices) {
      throw new Error('일자별 공지는 원무과 또는 관리자만 관리할 수 있습니다.')
    }

    if (auth.demoMode || !supabase) {
      if (editingId) {
        const idx = notices.value.findIndex((n) => n.id === editingId)
        if (idx >= 0) {
          notices.value[idx] = { ...notices.value[idx], ...payload }
        }
      } else {
        notices.value.push({
          id: `notice-${crypto.randomUUID()}`,
          ...payload,
          created_by: auth.user?.id ?? null,
          created_at: new Date().toISOString(),
        })
      }
      persistDemoData()
      return
    }

    if (editingId) {
      const { data, error } = await supabase
        .from('daily_notices')
        .update(payload)
        .eq('id', editingId)
        .select()
        .single()
      if (error) throw error
      const idx = notices.value.findIndex((n) => n.id === editingId)
      if (idx >= 0) notices.value[idx] = data as DailyNotice
    } else {
      const { data, error } = await supabase
        .from('daily_notices')
        .insert({ ...payload, created_by: auth.user?.id ?? null })
        .select()
        .single()
      if (error) throw error
      const created = data as DailyNotice
      if (!notices.value.some((n) => n.id === created.id)) {
        notices.value.push(created)
      }
    }
  }

  async function deleteNotice(id: string) {
    const auth = useAuthStore()
    if (!auth.canManageNotices) {
      throw new Error('일자별 공지는 원무과 또는 관리자만 삭제할 수 있습니다.')
    }
    if (auth.demoMode || !supabase) {
      notices.value = notices.value.filter((n) => n.id !== id)
      persistDemoData()
      return
    }
    const { error } = await supabase.from('daily_notices').delete().eq('id', id)
    if (error) throw error
    notices.value = notices.value.filter((n) => n.id !== id)
  }

  async function savePatient(
    payload: Omit<Patient, 'id' | 'created_at' | 'updated_at'>,
    editingId?: string,
  ) {
    const auth = useAuthStore()
    const clean = {
      ...payload,
      name: payload.name.trim(),
      phone: formatPhoneNumber(payload.phone || ''),
    }

    if (auth.demoMode || !supabase) {
      if (editingId) {
        const idx = patients.value.findIndex((p) => p.id === editingId)
        if (idx >= 0) patients.value[idx] = { ...patients.value[idx], ...clean }
      } else {
        patients.value.push({
          id: `pat-${crypto.randomUUID()}`,
          ...clean,
          created_at: new Date().toISOString(),
        })
      }
      persistDemoData()
      return
    }

    if (editingId) {
      const { data, error } = await supabase
        .from('patients')
        .update(clean)
        .eq('id', editingId)
        .select()
        .single()
      if (error) throw error
      const idx = patients.value.findIndex((p) => p.id === editingId)
      if (idx >= 0) patients.value[idx] = data as Patient
    } else {
      const { data, error } = await supabase
        .from('patients')
        .insert(clean)
        .select()
        .single()
      if (error) throw error
      const created = data as Patient
      if (!patients.value.some((p) => p.id === created.id)) {
        patients.value.push(created)
      }
    }
  }

  async function updateSettings(next: ClinicSettings) {
    const auth = useAuthStore()
    if (!auth.isAdmin) throw new Error('관리자만 설정을 변경할 수 있습니다.')
    settings.value = { ...next }
    if (auth.demoMode || !supabase) {
      persistDemoData()
      return
    }
    const rows = [
      { key: 'max_per_slot', value: next.max_per_slot },
      { key: 'treatment_presets', value: next.treatment_presets },
      { key: 'referrer_presets', value: next.referrer_presets },
    ]
    const { error } = await supabase.from('clinic_settings').upsert(rows, { onConflict: 'key' })
    if (error) throw error
  }

  async function importBatch(
    rows: ParsedImportReservation[],
    importNotices: ParsedImportNotice[],
    skipDuplicates = true,
  ): Promise<{ insertedReservations: number; skippedDuplicates: number; insertedNotices: number; newPatients: number }> {
    const auth = useAuthStore()
    if (!auth.canImportData) {
      throw new Error('데이터 가져오기는 관리자 또는 원무과 권한이 필요합니다.')
    }

    const existingKeys = new Set(
      reservations.value.map(
        (r) => `${r.reservation_date}|${r.time_slot}|${r.patient_name.trim()}`,
      ),
    )

    let skippedDuplicates = 0
    const toInsert: ParsedImportReservation[] = []
    for (const row of rows) {
      const key = `${row.reservation_date}|${row.time_slot}|${row.patient_name.trim()}`
      if (skipDuplicates && existingKeys.has(key)) {
        skippedDuplicates++
        continue
      }
      existingKeys.add(key)
      toInsert.push(row)
    }

    // 1. 신규 고객 자동 추출 및 생성
    const patientMap = new Map<string, Patient>()
    for (const p of patients.value) {
      patientMap.set(p.name.trim(), p)
    }

    const newPatientsPayloads: Omit<Patient, 'id' | 'created_at' | 'updated_at'>[] = []
    const queuedNames = new Set<string>()

    for (const row of toInsert) {
      const cleanName = row.patient_name.trim()
      if (!cleanName || patientMap.has(cleanName) || queuedNames.has(cleanName)) continue
      queuedNames.add(cleanName)
      newPatientsPayloads.push({
        name: cleanName,
        gender: row.gender,
        birth_date: row.birth_date,
        phone: formatPhoneNumber(row.phone),
        grade: inferPatientGrade(row.notes, row.highlight_type),
        memo: row.notes,
      })
    }

    let newPatientsCount = 0
    if (newPatientsPayloads.length > 0) {
      if (auth.demoMode || !supabase) {
        for (const payload of newPatientsPayloads) {
          const created: Patient = {
            id: `pat-${crypto.randomUUID()}`,
            ...payload,
            created_at: new Date().toISOString(),
          }
          patients.value.push(created)
          patientMap.set(created.name.trim(), created)
          newPatientsCount++
        }
      } else {
        for (let i = 0; i < newPatientsPayloads.length; i += 100) {
          const chunk = newPatientsPayloads.slice(i, i + 100)
          const { data, error } = await supabase.from('patients').insert(chunk).select()
          if (error) throw error
          for (const created of (data || []) as Patient[]) {
            if (!patients.value.some((p) => p.id === created.id)) {
              patients.value.push(created)
            }
            patientMap.set(created.name.trim(), created)
            newPatientsCount++
          }
        }
      }
    }

    // 2. 예약 일괄 삽입
    const reservationPayloads: ReservationInput[] = toInsert.map((row) => ({
      reservation_date: row.reservation_date,
      time_slot: row.time_slot,
      referrer: row.referrer,
      patient_id: patientMap.get(row.patient_name.trim())?.id ?? null,
      patient_name: row.patient_name.trim(),
      gender: row.gender,
      birth_date: row.birth_date,
      phone: formatPhoneNumber(row.phone),
      notes: row.notes,
      payment_note: row.payment_note,
      is_prepaid: row.is_prepaid,
      treatment: row.treatment,
      highlight_type: row.highlight_type,
      confirm_status: row.confirm_status,
      treatment_status: row.treatment_status,
    }))

    let insertedReservations = 0
    if (reservationPayloads.length > 0) {
      if (auth.demoMode || !supabase) {
        const now = new Date().toISOString()
        for (const payload of reservationPayloads) {
          reservations.value.push({
            id: `res-${crypto.randomUUID()}`,
            ...payload,
            created_by: auth.user?.id ?? null,
            created_at: now,
            updated_at: now,
          })
          insertedReservations++
        }
      } else {
        for (let i = 0; i < reservationPayloads.length; i += 100) {
          const chunk = reservationPayloads.slice(i, i + 100)
          const { data, error } = await supabase.from('reservations').insert(chunk).select()
          if (error) throw error
          for (const created of (data || []) as Reservation[]) {
            if (!reservations.value.some((r) => r.id === created.id)) {
              reservations.value.push(created)
            }
            insertedReservations++
          }
        }
      }
    }

    // 3. 공지 배너 삽입 (중복 제외)
    const existingNoticeKeys = new Set(
      notices.value.map((n) => `${n.notice_date}|${n.content.trim()}`),
    )
    const noticesToInsert = importNotices.filter((n) => {
      const key = `${n.notice_date}|${n.content.trim()}`
      if (existingNoticeKeys.has(key)) return false
      existingNoticeKeys.add(key)
      return true
    })

    let insertedNotices = 0
    if (noticesToInsert.length > 0) {
      if (auth.demoMode || !supabase) {
        for (const n of noticesToInsert) {
          notices.value.push({
            id: `notice-${crypto.randomUUID()}`,
            notice_date: n.notice_date,
            content: n.content,
            restriction: n.restriction,
            created_by: auth.user?.id ?? null,
            created_at: new Date().toISOString(),
          })
          insertedNotices++
        }
      } else {
        const { data, error } = await supabase
          .from('daily_notices')
          .insert(
            noticesToInsert.map((n) => ({
              notice_date: n.notice_date,
              content: n.content,
              restriction: n.restriction,
              created_by: auth.user?.id ?? null,
            })),
          )
          .select()
        if (error) throw error
        for (const created of (data || []) as DailyNotice[]) {
          if (!notices.value.some((x) => x.id === created.id)) {
            notices.value.push(created)
          }
          insertedNotices++
        }
      }
    }

    if (auth.demoMode || !supabase) {
      persistDemoData()
    }

    return {
      insertedReservations,
      skippedDuplicates,
      insertedNotices,
      newPatients: newPatientsCount,
    }
  }

  return {
    reservations,
    patients,
    notices,
    settings,
    loading,
    loaded,
    realtimeConnected,
    fetchAll,
    cleanupRealtime,
    resetDemoData,
    saveReservation,
    deleteReservation,
    updateConfirmStatus,
    updateTreatmentStatus,
    saveNotice,
    deleteNotice,
    savePatient,
    updateSettings,
    importBatch,
  }
})
