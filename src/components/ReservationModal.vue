<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  X,
  AlertTriangle,
  Lock,
  Trash2,
  UserCheck,
  Sparkles,
  Megaphone,
  Coins,
  Plus,
  Minus,
} from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { useReservationStore } from '@/stores/reservations'
import { useToastStore } from '@/stores/toast'
import {
  ALL_TIME_SLOTS,
  HIGHLIGHT_META,
  NOTICE_RESTRICTION_META,
  PATIENT_GRADE_META,
} from '@/constants/clinic'
import { formatPhoneNumber, isMorningSlot, isSunday } from '@/utils/dates'
import type {
  ConfirmStatus,
  Gender,
  HighlightType,
  Patient,
  Reservation,
  ReservationInput,
  ReservationSettlementInput,
  TreatmentStatus,
} from '@/types'

const props = defineProps<{
  open: boolean
  initialDate: string
  initialTime?: string
  editingReservation?: Reservation | null
  prefillPatient?: Patient | null
}>()

const emit = defineEmits<{
  close: []
  saved: []
}>()

const auth = useAuthStore()
const store = useReservationStore()
const toast = useToastStore()

const form = ref<ReservationInput>({
  reservation_date: props.initialDate,
  time_slot: props.initialTime || '09:30',
  referrer: '',
  patient_id: null,
  patient_name: '',
  gender: '',
  birth_date: '',
  phone: '',
  notes: '',
  payment_note: '',
  is_prepaid: false,
  treatment: '',
  highlight_type: 'none',
  confirm_status: 'pending',
  treatment_status: 'pending',
})

const showSuggestions = ref(false)
const allowOverCapacity = ref(false)
const saving = ref(false)
const deleting = ref(false)

const settlementForm = ref<ReservationSettlementInput>({
  counselor: '',
  session_info: '',
  stage_info: '',
  iv_practitioner: '',
  amount: 0,
  consumables: {},
})

function adjustConsumable(key: string, delta: number) {
  const cur = Number(settlementForm.value.consumables[key] || 0)
  const next = Math.max(0, cur + delta)
  if (next === 0) {
    delete settlementForm.value.consumables[key]
  } else {
    settlementForm.value.consumables[key] = next
  }
}

const totalUsedConsumablesCount = computed(() =>
  Object.values(settlementForm.value.consumables).reduce((sum, v) => sum + (Number(v) || 0), 0),
)

function resetForm() {
  allowOverCapacity.value = false
  showSuggestions.value = false
  if (props.editingReservation) {
    const r = props.editingReservation
    form.value = {
      reservation_date: r.reservation_date,
      time_slot: r.time_slot,
      referrer: r.referrer,
      patient_id: r.patient_id,
      patient_name: r.patient_name,
      gender: r.gender,
      birth_date: r.birth_date,
      phone: r.phone,
      notes: r.notes,
      payment_note: r.payment_note,
      is_prepaid: r.is_prepaid,
      treatment: r.treatment,
      highlight_type: r.highlight_type,
      confirm_status: r.confirm_status,
      treatment_status: r.treatment_status,
    }
    const existingSettle = auth.canAccessOperations ? store.getSettlement(r.id) : undefined
    settlementForm.value = {
      counselor: existingSettle?.counselor ?? '',
      session_info: existingSettle?.session_info ?? '',
      stage_info: existingSettle?.stage_info ?? '',
      iv_practitioner: existingSettle?.iv_practitioner ?? '',
      amount: Number(existingSettle?.amount ?? 0),
      consumables: existingSettle?.consumables ? { ...existingSettle.consumables } : {},
    }
  } else {
    settlementForm.value = {
      counselor: '',
      session_info: '',
      stage_info: '',
      iv_practitioner: '',
      amount: 0,
      consumables: {},
    }
    const p = props.prefillPatient
    let highlight: HighlightType = 'none'
    if (p?.grade === 'royal' || p?.grade === 'gold') highlight = 'royal'
    else if (p?.grade === 'vip') highlight = 'vip'
    else if (p?.grade === 'staff') highlight = 'staff'

    form.value = {
      reservation_date: props.initialDate,
      time_slot: props.initialTime || '09:30',
      referrer: '',
      patient_id: p?.id ?? null,
      patient_name: p?.name ?? '',
      gender: p?.gender ?? '',
      birth_date: p?.birth_date ?? '',
      phone: p?.phone ?? '',
      notes: p?.grade === 'royal' ? '로얄' : p?.grade === 'gold' ? '골드' : '',
      payment_note: '',
      is_prepaid: false,
      treatment: '',
      highlight_type: highlight,
      confirm_status: 'pending',
      treatment_status: 'pending',
    }
  }
}

watch(
  () => [props.open, props.editingReservation, props.initialDate, props.initialTime, props.prefillPatient],
  () => {
    if (props.open) resetForm()
  },
  { immediate: true },
)

const timeSlotOptions = computed(() => {
  const base: string[] = [...ALL_TIME_SLOTS]
  if (form.value.time_slot && !base.includes(form.value.time_slot)) {
    base.push(form.value.time_slot)
    base.sort()
  }
  return base
})

const sameSlotActiveCount = computed(() => {
  const total = store.getSlotActiveCount(form.value.reservation_date, form.value.time_slot)
  const editingSameActive =
    props.editingReservation &&
    props.editingReservation.reservation_date === form.value.reservation_date &&
    props.editingReservation.time_slot === form.value.time_slot &&
    props.editingReservation.confirm_status !== 'cancelled'
  return Math.max(0, total - (editingSameActive ? 1 : 0))
})

const isOverCapacity = computed(
  () =>
    form.value.confirm_status !== 'cancelled' &&
    sameSlotActiveCount.value >= store.settings.max_per_slot,
)

const dateNotices = computed(() =>
  store.notices.filter((n) => n.notice_date === form.value.reservation_date),
)

const restrictionWarning = computed(() => {
  if (isSunday(form.value.reservation_date)) {
    return '선택한 날짜는 일요일(정기 휴진)입니다.'
  }
  const morning = isMorningSlot(form.value.time_slot)
  for (const n of dateNotices.value) {
    if (n.restriction === 'closed') return `해당 날짜는 종일 휴진 공지가 있습니다: ${n.content}`
    if (n.restriction === 'morning_only' && !morning) {
      return `해당 날짜는 오전 진료만 운영합니다: ${n.content}`
    }
    if (n.restriction === 'afternoon_only' && morning) {
      return `해당 날짜는 오후 진료만 운영합니다: ${n.content}`
    }
  }
  return ''
})

const patientSuggestions = computed(() => {
  const q = form.value.patient_name.trim().toLowerCase()
  if (!q) return []
  return store.patients
    .filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.phone.replace(/\D/g, '').includes(q.replace(/\D/g, '')),
    )
    .slice(0, 6)
})

function getPatientVisitCount(patientId: string): number {
  return store.reservations.filter(
    (r) => r.patient_id === patientId && r.confirm_status !== 'cancelled',
  ).length
}

function selectPatient(patient: Patient) {
  form.value.patient_id = patient.id
  form.value.patient_name = patient.name
  form.value.gender = patient.gender
  form.value.birth_date = patient.birth_date
  form.value.phone = patient.phone
  if (patient.grade === 'royal' || patient.grade === 'gold') {
    form.value.highlight_type = 'royal'
    if (!form.value.notes) form.value.notes = patient.grade === 'royal' ? '로얄' : '골드'
  } else if (patient.grade === 'vip') {
    form.value.highlight_type = 'vip'
  } else if (patient.grade === 'staff') {
    form.value.highlight_type = 'staff'
  }
  showSuggestions.value = false
}

function appendTreatment(preset: string) {
  const cur = form.value.treatment.trim()
  if (!cur) {
    form.value.treatment = preset
  } else if (!cur.includes(preset)) {
    form.value.treatment = `${cur}+${preset}`
  }
}

function handlePhoneBlur() {
  form.value.phone = formatPhoneNumber(form.value.phone)
}

const canDelete = computed(() => {
  if (!props.editingReservation) return false
  if (auth.canCheckStatus) return true
  return props.editingReservation.confirm_status === 'pending'
})

async function handleSubmit() {
  if (!form.value.patient_name.trim()) {
    toast.warning('고객명을 입력해주세요.')
    return
  }
  if (isOverCapacity.value && !allowOverCapacity.value) {
    toast.warning(
      `해당 시간대에 이미 ${sameSlotActiveCount.value}명이 예약되어 있습니다. 예외 추가 확인을 체크해주세요.`,
    )
    return
  }

  saving.value = true
  try {
    const savedRes = await store.saveReservation(form.value, props.editingReservation?.id)

    if (auth.canAccessOperations) {
      const hasExistingSettle = Boolean(store.getSettlement(savedRes.id))
      const hasInput =
        Number(settlementForm.value.amount) > 0 ||
        Object.keys(settlementForm.value.consumables).length > 0 ||
        Boolean(
          settlementForm.value.counselor.trim() ||
            settlementForm.value.session_info.trim() ||
            settlementForm.value.stage_info.trim() ||
            settlementForm.value.iv_practitioner.trim(),
        )
      if (hasExistingSettle || hasInput) {
        await store.saveSettlement(savedRes.id, settlementForm.value)
      }
    }

    toast.success(props.editingReservation ? '예약이 수정되었습니다.' : '새 예약이 등록되었습니다.')
    emit('saved')
    emit('close')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '예약 저장에 실패했습니다.')
  } finally {
    saving.value = false
  }
}

async function handleDelete() {
  if (!props.editingReservation) return
  if (!window.confirm(`"${props.editingReservation.patient_name}" 고객의 예약을 삭제하시겠습니까?`)) {
    return
  }
  deleting.value = true
  try {
    await store.deleteReservation(props.editingReservation.id)
    toast.success('예약이 삭제되었습니다.')
    emit('saved')
    emit('close')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '예약 삭제에 실패했습니다.')
  } finally {
    deleting.value = false
  }
}

const confirmOptions: { value: ConfirmStatus; label: string; activeClass: string }[] = [
  { value: 'pending', label: '대기', activeClass: 'bg-slate-700 text-white' },
  { value: 'confirmed', label: '확정 (V)', activeClass: 'bg-emerald-600 text-white' },
  { value: 'cancelled', label: '취소', activeClass: 'bg-rose-600 text-white' },
]

const treatmentStatusOptions: { value: TreatmentStatus; label: string; activeClass: string }[] = [
  { value: 'pending', label: '미시술', activeClass: 'bg-slate-700 text-white' },
  { value: 'completed', label: '시술완료 (V)', activeClass: 'bg-sky-600 text-white' },
  { value: 'cancelled', label: '취소', activeClass: 'bg-rose-600 text-white' },
]

const genderOptions: { value: Gender; label: string }[] = [
  { value: '여', label: '여' },
  { value: '남', label: '남' },
  { value: '', label: '미지정' },
]

const highlightKeys: HighlightType[] = ['none', 'royal', 'vip', 'staff']
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs sm:p-4"
      @mousedown.self="emit('close')"
    >
      <div
        class="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <!-- 헤더 -->
        <div class="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4">
          <div>
            <h2 class="text-base font-bold text-slate-900">
              {{ editingReservation ? '방문예약 수정' : '새 방문예약 등록' }}
            </h2>
            <p class="mt-0.5 text-xs text-slate-500">
              월~토 오전 09:30~11:30 / 오후 14:00~17:00 · 동일 시간대 최대 {{ store.settings.max_per_slot }}명 권장
            </p>
          </div>
          <button
            type="button"
            class="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
            @click="emit('close')"
          >
            <X class="h-5 w-5" />
          </button>
        </div>

        <!-- 폼 본문 -->
        <form class="flex-1 space-y-5 overflow-y-auto px-5 py-5" @submit.prevent="handleSubmit">
          <!-- 일자별 공지 및 정원 경고 -->
          <div
            v-if="dateNotices.length > 0"
            class="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
          >
            <div class="flex items-center gap-1.5 font-semibold">
              <Megaphone class="h-3.5 w-3.5 text-rose-600" />
              <span>선택한 날짜 공지사항</span>
            </div>
            <ul class="mt-1 space-y-0.5 pl-5">
              <li v-for="n in dateNotices" :key="n.id" class="list-disc">
                <span
                  class="mr-1.5 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                  :class="NOTICE_RESTRICTION_META[n.restriction].badgeClass"
                >
                  {{ NOTICE_RESTRICTION_META[n.restriction].label }}
                </span>
                {{ n.content }}
              </li>
            </ul>
          </div>

          <div
            v-if="restrictionWarning"
            class="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900"
          >
            <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>{{ restrictionWarning }}</span>
          </div>

          <div
            v-if="isOverCapacity"
            class="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-xs text-amber-900"
          >
            <div class="flex items-center gap-1.5 font-bold">
              <AlertTriangle class="h-4 w-4 text-amber-600" />
              <span>
                해당 시간대({{ form.time_slot }})에 이미 {{ sameSlotActiveCount }}명이 예약되어 있습니다 (정원 {{ store.settings.max_per_slot }}명).
              </span>
            </div>
            <label class="mt-2 flex cursor-pointer items-center gap-2 font-medium text-amber-800">
              <input
                v-model="allowOverCapacity"
                type="checkbox"
                class="h-4 w-4 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
              />
              <span>예외적으로 정원을 초과하여 예약을 추가합니다.</span>
            </label>
          </div>

          <!-- 1. 일정 및 예약자 -->
          <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <div>
              <label class="mb-1 block text-xs font-semibold text-slate-700">예약 날짜 *</label>
              <input
                v-model="form.reservation_date"
                type="date"
                required
                class="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              />
            </div>
            <div>
              <label class="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>예약 시간 *</span>
                <span
                  class="rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                  :class="
                    sameSlotActiveCount >= store.settings.max_per_slot
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-700'
                  "
                >
                  현재 {{ sameSlotActiveCount }}/{{ store.settings.max_per_slot }}명
                </span>
              </label>
              <select
                v-model="form.time_slot"
                class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              >
                <optgroup label="오전 (09:30 ~ 11:30)">
                  <option
                    v-for="slot in timeSlotOptions.filter((s) => isMorningSlot(s))"
                    :key="slot"
                    :value="slot"
                  >
                    {{ slot }}
                  </option>
                </optgroup>
                <optgroup label="오후 (14:00 ~ 17:00)">
                  <option
                    v-for="slot in timeSlotOptions.filter((s) => !isMorningSlot(s))"
                    :key="slot"
                    :value="slot"
                  >
                    {{ slot }}
                  </option>
                </optgroup>
              </select>
            </div>
            <div>
              <label class="mb-1 block text-xs font-semibold text-slate-700">예약자 (소개자)</label>
              <input
                v-model="form.referrer"
                type="text"
                placeholder="예: 원장님, 센터장"
                class="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              />
              <div class="mt-1.5 flex flex-wrap gap-1">
                <button
                  v-for="refName in store.settings.referrer_presets"
                  :key="refName"
                  type="button"
                  class="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-emerald-100 hover:text-emerald-800"
                  @click="form.referrer = refName"
                >
                  {{ refName }}
                </button>
              </div>
            </div>
          </div>

          <!-- 2. 고객 정보 (기존 고객 자동완성) -->
          <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div class="mb-3 flex items-center justify-between">
              <h3 class="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <UserCheck class="h-4 w-4 text-emerald-600" />
                <span>고객 정보</span>
              </h3>
              <span class="text-[11px] text-slate-500">
                기존 고객명을 입력하면 연락처·등급이 자동완성됩니다.
              </span>
            </div>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div class="relative sm:col-span-4">
                <label class="mb-1 block text-xs font-semibold text-slate-700">고객명 *</label>
                <input
                  v-model="form.patient_name"
                  type="text"
                  required
                  autocomplete="off"
                  placeholder="고객 성함"
                  class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  @focus="showSuggestions = true"
                  @input="
                    form.patient_id = null;
                    showSuggestions = true
                  "
                />
                <!-- 자동완성 목록 -->
                <div
                  v-if="showSuggestions && patientSuggestions.length > 0"
                  class="absolute left-0 right-0 z-20 mt-1 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
                >
                  <button
                    v-for="p in patientSuggestions"
                    :key="p.id"
                    type="button"
                    class="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-emerald-50"
                    @click="selectPatient(p)"
                  >
                    <div>
                      <span class="font-bold text-slate-900">{{ p.name }}</span>
                      <span v-if="p.gender" class="ml-1 text-slate-500">({{ p.gender }})</span>
                      <span
                        v-if="p.grade !== 'normal'"
                        class="ml-1.5 rounded px-1.5 py-0.5 text-[10px]"
                        :class="PATIENT_GRADE_META[p.grade].badgeClass"
                      >
                        {{ PATIENT_GRADE_META[p.grade].label }}
                      </span>
                      <div class="text-[11px] text-slate-500">{{ p.phone || '연락처 없음' }}</div>
                    </div>
                    <span class="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                      방문 {{ getPatientVisitCount(p.id) }}회
                    </span>
                  </button>
                </div>
              </div>

              <div class="sm:col-span-3">
                <label class="mb-1 block text-xs font-semibold text-slate-700">성별</label>
                <div class="grid grid-cols-3 gap-1 rounded-xl border border-slate-300 bg-white p-1">
                  <button
                    v-for="g in genderOptions"
                    :key="g.label"
                    type="button"
                    class="rounded-lg py-1.5 text-xs font-semibold transition"
                    :class="
                      form.gender === g.value
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    "
                    @click="form.gender = g.value"
                  >
                    {{ g.label }}
                  </button>
                </div>
              </div>

              <div class="sm:col-span-5">
                <label class="mb-1 block text-xs font-semibold text-slate-700">연락처</label>
                <input
                  v-model="form.phone"
                  type="text"
                  placeholder="010-0000-0000"
                  class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  @blur="handlePhoneBlur"
                />
              </div>

              <div class="sm:col-span-4">
                <label class="mb-1 block text-xs font-semibold text-slate-700">생년월일 (선택)</label>
                <input
                  v-model="form.birth_date"
                  type="text"
                  placeholder="예: 1980-05-12"
                  class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </div>

              <div class="sm:col-span-8">
                <label class="mb-1 block text-xs font-semibold text-slate-700">참고사항</label>
                <input
                  v-model="form.notes"
                  type="text"
                  placeholder="예: 로얄, 골드(4/6회), 30분 늦음, 지인 소개 등"
                  class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </div>
            </div>
          </div>

          <!-- 3. 시술내용 및 결제/강조 -->
          <div class="space-y-3.5">
            <div>
              <label class="mb-1 block text-xs font-semibold text-slate-700">시술내용</label>
              <textarea
                v-model="form.treatment"
                rows="2"
                placeholder="예: 유포톤+PRP IV+추출물+코어셀+고압산소 / 알리온 2/3회차"
                class="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              />
              <div class="mt-1.5 flex flex-wrap items-center gap-1">
                <span class="mr-1 text-[11px] font-medium text-slate-400">빠른 추가:</span>
                <button
                  v-for="preset in store.settings.treatment_presets"
                  :key="preset"
                  type="button"
                  class="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                  @click="appendTreatment(preset)"
                >
                  + {{ preset }}
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
              <div class="sm:col-span-7">
                <label class="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>비고 (결제)</span>
                  <label class="flex cursor-pointer items-center gap-1.5 text-amber-700">
                    <input
                      v-model="form.is_prepaid"
                      type="checkbox"
                      class="h-3.5 w-3.5 rounded border-amber-400 text-amber-500 focus:ring-amber-400"
                    />
                    <span class="text-[11px] font-bold">선결제 노란색 강조</span>
                  </label>
                </label>
                <input
                  v-model="form.payment_note"
                  type="text"
                  placeholder="예: 선결제, 3/9 선결제(알리온 3회), 혈액검사 오더확인"
                  class="w-full rounded-xl border px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  :class="form.is_prepaid ? 'border-amber-300 bg-yellow-50' : 'border-slate-300 bg-white'"
                />
              </div>

              <div class="sm:col-span-5">
                <label class="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-700">
                  <Sparkles class="h-3.5 w-3.5 text-orange-500" />
                  <span>행 색상 강조 (구분)</span>
                </label>
                <div class="grid grid-cols-2 gap-1.5">
                  <button
                    v-for="key in highlightKeys"
                    :key="key"
                    type="button"
                    class="flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-[11px] font-medium transition"
                    :class="
                      form.highlight_type === key
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-500'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    "
                    @click="form.highlight_type = key"
                  >
                    <span class="h-3 w-3 shrink-0 rounded-full" :class="HIGHLIGHT_META[key].dotClass" />
                    <span class="truncate">{{ HIGHLIGHT_META[key].label.split(' ')[0] }}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- 4. 원무과 전용 상태 체크 영역 -->
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div class="mb-3 flex items-center justify-between">
              <div class="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Lock v-if="!auth.canCheckStatus" class="h-3.5 w-3.5 text-slate-400" />
                <span>예약확정 및 시술여부 (원무과 체크)</span>
              </div>
              <span
                v-if="!auth.canCheckStatus"
                class="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600"
              >
                원무과 전용 (읽기 전용)
              </span>
            </div>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div class="mb-1.5 text-[11px] font-semibold text-slate-600">예약확정</div>
                <div class="grid grid-cols-3 gap-1.5">
                  <button
                    v-for="opt in confirmOptions"
                    :key="opt.value"
                    type="button"
                    :disabled="!auth.canCheckStatus"
                    class="rounded-lg border py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60"
                    :class="
                      form.confirm_status === opt.value
                        ? `${opt.activeClass} border-transparent shadow-xs`
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                    "
                    @click="form.confirm_status = opt.value"
                  >
                    {{ opt.label }}
                  </button>
                </div>
              </div>

              <div>
                <div class="mb-1.5 text-[11px] font-semibold text-slate-600">시술여부</div>
                <div class="grid grid-cols-3 gap-1.5">
                  <button
                    v-for="opt in treatmentStatusOptions"
                    :key="opt.value"
                    type="button"
                    :disabled="!auth.canCheckStatus"
                    class="rounded-lg border py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60"
                    :class="
                      form.treatment_status === opt.value
                        ? `${opt.activeClass} border-transparent shadow-xs`
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                    "
                    @click="form.treatment_status = opt.value"
                  >
                    {{ opt.label }}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- 5. 결제금액 · 운영 · 소모품 사용 (원무과/관리자 전용 — 일반직원에게 완전 비노출) -->
          <div
            v-if="auth.canAccessOperations"
            class="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-4"
          >
            <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-1.5 text-xs font-bold text-indigo-950">
                <Coins class="h-4 w-4 text-indigo-600" />
                <span>시술 금액 · 소모품 사용 (운영 대장 자동 연동)</span>
              </div>
              <span class="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-800">
                일반직원 비공개
              </span>
            </div>

            <div class="grid grid-cols-2 gap-3 sm:grid-cols-12">
              <div class="col-span-2 sm:col-span-5">
                <label class="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>시술 금액 (원)</span>
                  <span class="font-mono text-[11px] font-bold text-indigo-700">
                    ₩{{ (Number(settlementForm.amount) || 0).toLocaleString() }}
                  </span>
                </label>
                <input
                  v-model.number="settlementForm.amount"
                  type="number"
                  min="0"
                  step="1000"
                  placeholder="선결제 차감 시 0"
                  class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                />
                <div class="mt-1 flex flex-wrap gap-1">
                  <button
                    v-for="add in [
                      { label: '+100만', val: 1000000 },
                      { label: '+10만', val: 100000 },
                      { label: '+5만', val: 50000 },
                      { label: '+1만', val: 10000 },
                    ]"
                    :key="add.label"
                    type="button"
                    class="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
                    @click="settlementForm.amount = (Number(settlementForm.amount) || 0) + add.val"
                  >
                    {{ add.label }}
                  </button>
                  <button
                    type="button"
                    class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-200"
                    @click="settlementForm.amount = 0"
                  >
                    0원(선결제)
                  </button>
                </div>
              </div>

              <div class="sm:col-span-3">
                <label class="mb-1 block text-xs font-semibold text-slate-700">상담자</label>
                <input
                  v-model="settlementForm.counselor"
                  type="text"
                  placeholder="예: 원장님, 센터장"
                  class="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-indigo-500"
                />
              </div>

              <div class="sm:col-span-2">
                <label class="mb-1 block text-xs font-semibold text-slate-700">회차 / 단계</label>
                <div class="flex gap-1">
                  <input
                    v-model="settlementForm.session_info"
                    type="text"
                    placeholder="회차"
                    class="w-1/2 rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs outline-none focus:border-indigo-500"
                  />
                  <input
                    v-model="settlementForm.stage_info"
                    type="text"
                    placeholder="단계"
                    class="w-1/2 rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div class="col-span-2 sm:col-span-2">
                <label class="mb-1 block text-xs font-semibold text-slate-700">IV시술자</label>
                <input
                  v-model="settlementForm.iv_practitioner"
                  type="text"
                  placeholder="담당자"
                  class="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div class="mt-3.5">
              <div class="mb-1.5 flex items-center justify-between">
                <span class="text-xs font-semibold text-slate-700">사용 소모품 (재고 자동 차감)</span>
                <span v-if="totalUsedConsumablesCount > 0" class="text-[11px] font-bold text-indigo-700">
                  총 {{ totalUsedConsumablesCount }}개 선택됨
                </span>
              </div>

              <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                <div
                  v-for="item in store.settings.consumable_items"
                  :key="item.key"
                  class="flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs transition"
                  :class="
                    (settlementForm.consumables[item.key] || 0) > 0
                      ? 'border-indigo-400 bg-white font-bold text-indigo-950 shadow-2xs'
                      : 'border-slate-200 bg-white/70 text-slate-600'
                  "
                >
                  <button
                    type="button"
                    class="flex-1 truncate text-left"
                    @click="adjustConsumable(item.key, 1)"
                  >
                    <span v-if="item.group === '아티셀'" class="mr-1 text-[10px] text-rose-500">[아티셀]</span>
                    {{ item.label }}
                  </button>
                  <div class="ml-1.5 flex items-center gap-1">
                    <button
                      type="button"
                      class="rounded bg-slate-100 p-0.5 text-slate-600 hover:bg-slate-200 disabled:opacity-30"
                      :disabled="!(settlementForm.consumables[item.key] > 0)"
                      @click="adjustConsumable(item.key, -1)"
                    >
                      <Minus class="h-3 w-3" />
                    </button>
                    <span class="w-4 text-center font-mono text-xs">
                      {{ settlementForm.consumables[item.key] || 0 }}
                    </span>
                    <button
                      type="button"
                      class="rounded bg-indigo-100 p-0.5 text-indigo-700 hover:bg-indigo-200"
                      @click="adjustConsumable(item.key, 1)"
                    >
                      <Plus class="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </form>

        <!-- 하단 버튼 -->
        <div class="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <div>
            <button
              v-if="canDelete"
              type="button"
              :disabled="deleting"
              class="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
              @click="handleDelete"
            >
              <Trash2 class="h-3.5 w-3.5" />
              예약 삭제
            </button>
          </div>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              @click="emit('close')"
            >
              취소
            </button>
            <button
              type="button"
              :disabled="saving"
              class="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
              @click="handleSubmit"
            >
              {{ saving ? '저장 중...' : editingReservation ? '수정 저장' : '예약 등록' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
