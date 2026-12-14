import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth'
import {
  DEFAULT_CONSUMABLE_ITEMS,
  DEFAULT_MAX_PER_SLOT,
  DEFAULT_REFERRER_PRESETS,
  DEFAULT_TREATMENT_PRESETS,
} from '@/constants/clinic'
import { formatPhoneNumber } from '@/utils/dates'
import type {
  BoardSummaryItem,
  ClinicSettings,
  ConfirmStatus,
  ConsumableItemDef,
  ConsumableRestock,
  DailyNotice,
  ParsedImportNotice,
  ParsedImportReservation,
  Patient,
  PatientGrade,
  Reservation,
  ReservationInput,
  ReservationSettlement,
  ReservationSettlementInput,
  TreatmentStatus,
} from '@/types'

function defaultSettings(): ClinicSettings {
  return {
    max_per_slot: DEFAULT_MAX_PER_SLOT,
    treatment_presets: [...DEFAULT_TREATMENT_PRESETS],
    referrer_presets: [...DEFAULT_REFERRER_PRESETS],
    consumable_items: DEFAULT_CONSUMABLE_ITEMS.map((item) => ({ ...item })),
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
  const settlements = ref<ReservationSettlement[]>([])
  const restocks = ref<ConsumableRestock[]>([])
  const slotOccupancy = ref<Record<string, number>>({})
  const boardSummaries = ref<BoardSummaryItem[]>([])
  const settings = ref<ClinicSettings>(defaultSettings())
  const loading = ref(false)
  const loadedHospitalId = ref<string | null>(null)
  const realtimeConnected = ref(false)

  const settlementMap = computed(() => {
    const map = new Map<string, ReservationSettlement>()
    for (const s of settlements.value) {
      map.set(s.reservation_id, s)
    }
    return map
  })

  function getSettlement(reservationId: string): ReservationSettlement | undefined {
    return settlementMap.value.get(reservationId)
  }

  function getSlotActiveCount(date: string, timeSlot: string): number {
    const key = `${date}|${timeSlot}`
    if (key in slotOccupancy.value) {
      return slotOccupancy.value[key]
    }
    return reservations.value.filter(
      (r) =>
        r.reservation_date === date &&
        r.time_slot === timeSlot &&
        r.confirm_status !== 'cancelled',
    ).length
  }

  async function fetchSlotOccupancy(hospitalId: string) {
    if (!supabase) return
    const auth = useAuthStore()
    const { data, error } = await supabase.rpc('get_hospital_slot_occupancy', {
      p_hospital_id: hospitalId,
    })
    if (!error && Array.isArray(data)) {
      const next: Record<string, number> = {}
      for (const row of data as { reservation_date: string; time_slot: string; active_count: number }[]) {
        next[`${row.reservation_date}|${row.time_slot}`] = Number(row.active_count) || 0
      }
      slotOccupancy.value = next
    }

    if (auth.isStaff) {
      const { data: sumData, error: sumErr } = await supabase.rpc('get_hospital_board_summaries', {
        p_hospital_id: hospitalId,
      })
      if (!sumErr && Array.isArray(sumData)) {
        boardSummaries.value = sumData as BoardSummaryItem[]
      }
    } else {
      boardSummaries.value = []
    }
  }

  let realtimeChannel: RealtimeChannel | null = null

  function cleanupRealtime() {
    if (realtimeChannel && supabase) {
      supabase.removeChannel(realtimeChannel)
      realtimeChannel = null
      realtimeConnected.value = false
    }
  }

  function resetState() {
    cleanupRealtime()
    reservations.value = []
    patients.value = []
    notices.value = []
    settlements.value = []
    restocks.value = []
    slotOccupancy.value = {}
    boardSummaries.value = []
    settings.value = defaultSettings()
    loadedHospitalId.value = null
  }

  function setupRealtime(hospitalId: string) {
    if (!supabase) return
    const auth = useAuthStore()
    cleanupRealtime()

    let ch = supabase
      .channel(`clinic-live-${hospitalId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'reservations', filter: `hospital_id=eq.${hospitalId}` },
        (payload) => {
          fetchSlotOccupancy(hospitalId)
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
            settlements.value = settlements.value.filter((s) => s.reservation_id !== removed.id)
          }
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'daily_notices', filter: `hospital_id=eq.${hospitalId}` },
        (payload) => {
          fetchSlotOccupancy(hospitalId)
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
        { event: '*', schema: 'public', table: 'patients', filter: `hospital_id=eq.${hospitalId}` },
        (payload) => {
          fetchSlotOccupancy(hospitalId)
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

    if (auth.canAccessOperations) {
      ch = ch
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'reservation_settlements', filter: `hospital_id=eq.${hospitalId}` },
          (payload) => {
            if (payload.eventType === 'INSERT') {
              const incoming = payload.new as ReservationSettlement
              const idx = settlements.value.findIndex((s) => s.id === incoming.id)
              if (idx >= 0) settlements.value[idx] = incoming
              else settlements.value.push(incoming)
            } else if (payload.eventType === 'UPDATE') {
              const updated = payload.new as ReservationSettlement
              const idx = settlements.value.findIndex((s) => s.id === updated.id)
              if (idx >= 0) settlements.value[idx] = updated
              else settlements.value.push(updated)
            } else if (payload.eventType === 'DELETE') {
              const removed = payload.old as { id: string }
              settlements.value = settlements.value.filter((s) => s.id !== removed.id)
            }
          },
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'consumable_restocks', filter: `hospital_id=eq.${hospitalId}` },
          (payload) => {
            if (payload.eventType === 'INSERT') {
              const incoming = payload.new as ConsumableRestock
              if (!restocks.value.some((r) => r.id === incoming.id)) {
                restocks.value.push(incoming)
              }
            } else if (payload.eventType === 'UPDATE') {
              const updated = payload.new as ConsumableRestock
              const idx = restocks.value.findIndex((r) => r.id === updated.id)
              if (idx >= 0) restocks.value[idx] = updated
            } else if (payload.eventType === 'DELETE') {
              const removed = payload.old as { id: string }
              restocks.value = restocks.value.filter((r) => r.id !== removed.id)
            }
          },
        )
    }

    realtimeChannel = ch.subscribe((status) => {
      realtimeConnected.value = status === 'SUBSCRIBED'
    })
  }

  async function fetchAll(force = false) {
    const auth = useAuthStore()
    const hospitalId = auth.activeHospitalId
    if (!supabase || !hospitalId) return
    if (!force && loadedHospitalId.value === hospitalId) return

    loading.value = true
    try {
      const [resResult, patResult, noticeResult, setResult] = await Promise.all([
        supabase
          .from('reservations')
          .select('*')
          .eq('hospital_id', hospitalId)
          .order('reservation_date', { ascending: true })
          .order('time_slot', { ascending: true })
          .order('created_at', { ascending: true }),
        supabase
          .from('patients')
          .select('*')
          .eq('hospital_id', hospitalId)
          .order('name', { ascending: true }),
        supabase
          .from('daily_notices')
          .select('*')
          .eq('hospital_id', hospitalId)
          .order('notice_date', { ascending: true }),
        supabase.from('clinic_settings').select('*').eq('hospital_id', hospitalId),
      ])

      if (resResult.error) throw resResult.error
      if (patResult.error) throw patResult.error
      if (noticeResult.error) throw noticeResult.error

      reservations.value = (resResult.data || []) as Reservation[]
      patients.value = (patResult.data || []) as Patient[]
      notices.value = (noticeResult.data || []) as DailyNotice[]

      const next = defaultSettings()
      if (setResult.data && setResult.data.length > 0) {
        for (const row of setResult.data as { key: string; value: unknown }[]) {
          if (row.key === 'max_per_slot' && typeof row.value === 'number') {
            next.max_per_slot = row.value
          } else if (row.key === 'treatment_presets' && Array.isArray(row.value)) {
            next.treatment_presets = row.value as string[]
          } else if (row.key === 'referrer_presets' && Array.isArray(row.value)) {
            next.referrer_presets = row.value as string[]
          } else if (row.key === 'consumable_items' && Array.isArray(row.value) && row.value.length > 0) {
            next.consumable_items = row.value as ConsumableItemDef[]
          }
        }
      }
      settings.value = next

      // 일반직원(staff)은 결제금액·소모품 테이블 조회 자체를 하지 않음
      if (auth.canAccessOperations) {
        const [settleRes, restockRes] = await Promise.all([
          supabase.from('reservation_settlements').select('*').eq('hospital_id', hospitalId),
          supabase
            .from('consumable_restocks')
            .select('*')
            .eq('hospital_id', hospitalId)
            .order('restock_date', { ascending: true })
            .order('created_at', { ascending: true }),
        ])
        settlements.value = (settleRes.data || []) as ReservationSettlement[]
        restocks.value = (restockRes.data || []) as ConsumableRestock[]
      } else {
        settlements.value = []
        restocks.value = []
      }

      await fetchSlotOccupancy(hospitalId)
      loadedHospitalId.value = hospitalId
      setupRealtime(hospitalId)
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
    const hospitalId = auth.activeHospitalId
    if (!supabase || !hospitalId) return null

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
        await supabase.from('patients').update(updatedFields).eq('id', existing.id)
        Object.assign(existing, updatedFields)
      }
      return existing.id
    }

    const newPatientPayload: Omit<Patient, 'id' | 'created_at' | 'updated_at'> & { created_by?: string | null } = {
      hospital_id: hospitalId,
      name: cleanName,
      gender: input.gender || '',
      birth_date: input.birth_date || '',
      phone: cleanPhone,
      grade: inferredGrade,
      memo: input.notes || '',
      created_by: auth.user?.id ?? null,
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
    const hospitalId = auth.activeHospitalId
    if (!supabase || !hospitalId) throw new Error('병원 연결 정보를 찾을 수 없습니다.')

    const cleanInput: ReservationInput = {
      ...input,
      hospital_id: hospitalId,
      patient_name: input.patient_name.trim(),
      phone: formatPhoneNumber(input.phone || ''),
      referrer: (input.referrer || '').trim(),
      notes: (input.notes || '').trim(),
      payment_note: (input.payment_note || '').trim(),
      treatment: (input.treatment || '').trim(),
    }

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
      await fetchSlotOccupancy(hospitalId)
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
      await fetchSlotOccupancy(hospitalId)
      return created
    }
  }

  async function deleteReservation(id: string) {
    const auth = useAuthStore()
    if (!supabase) return
    const { error } = await supabase.from('reservations').delete().eq('id', id)
    if (error) throw error
    reservations.value = reservations.value.filter((r) => r.id !== id)
    if (auth.activeHospitalId) await fetchSlotOccupancy(auth.activeHospitalId)
  }

  async function updateConfirmStatus(id: string, status: ConfirmStatus) {
    const auth = useAuthStore()
    if (!auth.canCheckStatus) {
      throw new Error('예약확정 체크는 원무과 또는 관리자만 가능합니다.')
    }
    if (!supabase) return
    const target = reservations.value.find((r) => r.id === id)
    if (!target) return

    const patch: Partial<Reservation> = {
      confirm_status: status,
      ...(status === 'cancelled' ? { treatment_status: 'cancelled' as TreatmentStatus } : {}),
      ...(status !== 'cancelled' && target.treatment_status === 'cancelled'
        ? { treatment_status: 'pending' as TreatmentStatus }
        : {}),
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
    if (!supabase) return
    const target = reservations.value.find((r) => r.id === id)
    if (!target) return

    const patch: Partial<Reservation> = {
      treatment_status: status,
      ...(status === 'completed' && target.confirm_status === 'pending'
        ? { confirm_status: 'confirmed' as ConfirmStatus }
        : {}),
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
    const hospitalId = auth.activeHospitalId
    if (!auth.canManageNotices) {
      throw new Error('일자별 공지는 원무과 또는 관리자만 관리할 수 있습니다.')
    }
    if (!supabase || !hospitalId) return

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
        .insert({ ...payload, hospital_id: hospitalId, created_by: auth.user?.id ?? null })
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
    if (!supabase) return
    const { error } = await supabase.from('daily_notices').delete().eq('id', id)
    if (error) throw error
    notices.value = notices.value.filter((n) => n.id !== id)
  }

  async function savePatient(
    payload: Omit<Patient, 'id' | 'created_at' | 'updated_at'>,
    editingId?: string,
  ) {
    const auth = useAuthStore()
    const hospitalId = auth.activeHospitalId
    if (!supabase || !hospitalId) return

    const clean = {
      ...payload,
      hospital_id: hospitalId,
      name: payload.name.trim(),
      phone: formatPhoneNumber(payload.phone || ''),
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

  async function deletePatient(id: string) {
    const auth = useAuthStore()
    if (!auth.isAdmin) {
      throw new Error('고객 삭제는 관리자만 가능합니다.')
    }
    if (!supabase) return
    const { error } = await supabase.from('patients').delete().eq('id', id)
    if (error) throw error
    patients.value = patients.value.filter((p) => p.id !== id)
  }

  async function updateSettings(next: ClinicSettings) {
    const auth = useAuthStore()
    const hospitalId = auth.activeHospitalId
    if (!auth.isAdmin) throw new Error('관리자만 설정을 변경할 수 있습니다.')
    if (!supabase || !hospitalId) return

    settings.value = { ...next }
    const rows = [
      { hospital_id: hospitalId, key: 'max_per_slot', value: next.max_per_slot },
      { hospital_id: hospitalId, key: 'treatment_presets', value: next.treatment_presets },
      { hospital_id: hospitalId, key: 'referrer_presets', value: next.referrer_presets },
      { hospital_id: hospitalId, key: 'consumable_items', value: next.consumable_items },
    ]
    const { error } = await supabase
      .from('clinic_settings')
      .upsert(rows, { onConflict: 'hospital_id,key' })
    if (error) throw error
  }

  async function saveSettlement(
    reservationId: string,
    input: ReservationSettlementInput,
  ): Promise<ReservationSettlement> {
    const auth = useAuthStore()
    const hospitalId = auth.activeHospitalId
    if (!auth.canAccessOperations) {
      throw new Error('결제 및 소모품 등록은 원무과 또는 관리자만 가능합니다.')
    }
    if (!supabase || !hospitalId) throw new Error('병원 연결 정보를 찾을 수 없습니다.')

    const cleanedConsumables: Record<string, number> = {}
    for (const [k, v] of Object.entries(input.consumables || {})) {
      const qty = Math.max(0, Math.round(Number(v) || 0))
      if (qty > 0) cleanedConsumables[k] = qty
    }

    const payload = {
      hospital_id: hospitalId,
      reservation_id: reservationId,
      counselor: (input.counselor || '').trim(),
      session_info: (input.session_info || '').trim(),
      stage_info: (input.stage_info || '').trim(),
      iv_practitioner: (input.iv_practitioner || '').trim(),
      amount: Math.max(0, Math.round(Number(input.amount) || 0)),
      consumables: cleanedConsumables,
      memo: (input.memo || '').trim(),
      updated_by: auth.user?.id ?? null,
    }

    const { data, error } = await supabase
      .from('reservation_settlements')
      .upsert(payload, { onConflict: 'reservation_id' })
      .select()
      .single()

    if (error) throw error
    const saved = data as ReservationSettlement
    const idx = settlements.value.findIndex((s) => s.reservation_id === reservationId)
    if (idx >= 0) settlements.value[idx] = saved
    else settlements.value.push(saved)
    return saved
  }

  async function saveRestock(
    payload: { restock_date: string; quantities: Record<string, number>; note: string },
    editingId?: string,
  ): Promise<ConsumableRestock> {
    const auth = useAuthStore()
    const hospitalId = auth.activeHospitalId
    if (!auth.canAccessOperations) {
      throw new Error('소모품 재고 관리는 원무과 또는 관리자만 가능합니다.')
    }
    if (!supabase || !hospitalId) throw new Error('병원 연결 정보를 찾을 수 없습니다.')

    const cleanedQty: Record<string, number> = {}
    for (const [k, v] of Object.entries(payload.quantities || {})) {
      const qty = Math.round(Number(v) || 0)
      if (qty !== 0) cleanedQty[k] = qty
    }

    if (editingId) {
      const { data, error } = await supabase
        .from('consumable_restocks')
        .update({
          restock_date: payload.restock_date,
          quantities: cleanedQty,
          note: payload.note.trim(),
        })
        .eq('id', editingId)
        .select()
        .single()
      if (error) throw error
      const updated = data as ConsumableRestock
      const idx = restocks.value.findIndex((r) => r.id === editingId)
      if (idx >= 0) restocks.value[idx] = updated
      return updated
    } else {
      const { data, error } = await supabase
        .from('consumable_restocks')
        .insert({
          hospital_id: hospitalId,
          restock_date: payload.restock_date,
          quantities: cleanedQty,
          note: payload.note.trim(),
          created_by: auth.user?.id ?? null,
        })
        .select()
        .single()
      if (error) throw error
      const created = data as ConsumableRestock
      if (!restocks.value.some((r) => r.id === created.id)) {
        restocks.value.push(created)
      }
      return created
    }
  }

  async function deleteRestock(id: string) {
    const auth = useAuthStore()
    if (!auth.canAccessOperations) {
      throw new Error('소모품 재고 관리는 원무과 또는 관리자만 가능합니다.')
    }
    if (!supabase) return
    const { error } = await supabase.from('consumable_restocks').delete().eq('id', id)
    if (error) throw error
    restocks.value = restocks.value.filter((r) => r.id !== id)
  }

  async function importBatch(
    rows: ParsedImportReservation[],
    importNotices: ParsedImportNotice[],
    skipDuplicates = true,
  ): Promise<{ insertedReservations: number; skippedDuplicates: number; insertedNotices: number; newPatients: number }> {
    const auth = useAuthStore()
    const hospitalId = auth.activeHospitalId
    if (!auth.canImportData) {
      throw new Error('데이터 가져오기는 관리자 또는 원무과 권한이 필요합니다.')
    }
    if (!supabase || !hospitalId) throw new Error('병원 연결 정보를 찾을 수 없습니다.')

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
        hospital_id: hospitalId,
        name: cleanName,
        gender: row.gender,
        birth_date: row.birth_date,
        phone: formatPhoneNumber(row.phone),
        grade: inferPatientGrade(row.notes, row.highlight_type),
        memo: row.notes,
      })
    }

    let newPatientsCount = 0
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

    const reservationPayloads: ReservationInput[] = toInsert.map((row) => ({
      hospital_id: hospitalId,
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
      const { data, error } = await supabase
        .from('daily_notices')
        .insert(
          noticesToInsert.map((n) => ({
            hospital_id: hospitalId,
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
    settlements,
    restocks,
    boardSummaries,
    settlementMap,
    getSettlement,
    getSlotActiveCount,
    settings,
    loading,
    realtimeConnected,
    fetchAll,
    resetState,
    cleanupRealtime,
    saveReservation,
    deleteReservation,
    updateConfirmStatus,
    updateTreatmentStatus,
    saveNotice,
    deleteNotice,
    savePatient,
    deletePatient,
    updateSettings,
    saveSettlement,
    saveRestock,
    deleteRestock,
    importBatch,
  }
})
