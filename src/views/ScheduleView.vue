<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import {
  Plus,
  ChevronLeft,
  ChevronRight,
  Search,
  Download,
  Megaphone,
  Lock,
  Check,
  X as XIcon,
  Clock,
  Calendar as CalendarIcon,
  Table2,
  Info,
  Pencil,
} from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { useReservationStore } from '@/stores/reservations'
import { useToastStore } from '@/stores/toast'
import {
  ALL_TIME_SLOTS,
  HIGHLIGHT_META,
  NOTICE_RESTRICTION_META,
} from '@/constants/clinic'
import {
  addDaysISO,
  formatMonthLabel,
  formatShortDate,
  getCalendarGridDates,
  getKoreanWeekday,
  getMonthDates,
  getTodayISO,
  getWeekDatesMonToSat,
  isMorningSlot,
  isSaturday,
  isSunday,
  parseISODate,
} from '@/utils/dates'
import { exportReservationsToExcel } from '@/utils/sheetExporter'
import ReservationModal from '@/components/ReservationModal.vue'
import NoticeModal from '@/components/NoticeModal.vue'
import type { ConfirmStatus, DailyNotice, Reservation, TreatmentStatus } from '@/types'

type ViewMode = 'day' | 'week' | 'month' | 'calendar'
type StatusFilter = 'all' | 'pending_confirm' | 'confirmed' | 'completed' | 'cancelled' | 'prepaid'

const auth = useAuthStore()
const store = useReservationStore()
const toast = useToastStore()

const todayISO = getTodayISO()
const anchorDate = ref(isSunday(todayISO) ? addDaysISO(todayISO, 1) : todayISO)
const viewMode = ref<ViewMode>('week')
const searchQuery = ref('')
const statusFilter = ref<StatusFilter>('all')
const hideEmptySlots = ref(false)
const showClinicRules = ref(true)

// 예약 모달 상태
const bookingModalOpen = ref(false)
const modalDate = ref(todayISO)
const modalTime = ref('09:30')
const editingReservation = ref<Reservation | null>(null)

// 공지 모달 상태
const noticeModalOpen = ref(false)
const noticeModalDate = ref(todayISO)
const editingNotice = ref<DailyNotice | null>(null)

const anchorYear = computed(() => parseISODate(anchorDate.value).getFullYear())
const anchorMonth = computed(() => parseISODate(anchorDate.value).getMonth() + 1)

const visibleDates = computed<string[]>(() => {
  if (viewMode.value === 'day') return [anchorDate.value]
  if (viewMode.value === 'week') return getWeekDatesMonToSat(anchorDate.value)
  return getMonthDates(anchorYear.value, anchorMonth.value, false)
})

const periodLabel = computed(() => {
  if (viewMode.value === 'day') {
    return `${anchorDate.value} (${getKoreanWeekday(anchorDate.value)})`
  }
  if (viewMode.value === 'week') {
    const dates = visibleDates.value
    return `${formatShortDate(dates[0])}(월) ~ ${formatShortDate(dates[dates.length - 1])}(토)`
  }
  return formatMonthLabel(anchorYear.value, anchorMonth.value)
})

function movePeriod(delta: number) {
  if (viewMode.value === 'day') {
    let next = addDaysISO(anchorDate.value, delta)
    if (isSunday(next)) next = addDaysISO(next, delta > 0 ? 1 : -1)
    anchorDate.value = next
  } else if (viewMode.value === 'week') {
    anchorDate.value = addDaysISO(anchorDate.value, delta * 7)
  } else {
    const dt = new Date(anchorYear.value, anchorMonth.value - 1 + delta, 1)
    anchorDate.value = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-01`
  }
}

function scrollToTodayRow() {
  nextTick(() => {
    const el = document.getElementById(`day-block-${todayISO}`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  })
}

function goToday() {
  anchorDate.value = isSunday(todayISO) ? addDaysISO(todayISO, 1) : todayISO
  scrollToTodayRow()
}

onMounted(() => {
  scrollToTodayRow()
})

// 검색 + 상태 필터링
interface DisplayReservation extends Reservation {
  isMasked?: boolean
}

const allBoardItems = computed<DisplayReservation[]>(() => {
  if (!auth.isStaff) {
    return store.reservations
  }
  const ownList: DisplayReservation[] = store.reservations.map((r) => ({
    ...r,
    isMasked: false,
  }))
  const ownIds = new Set(ownList.map((r) => r.id))
  const otherList: DisplayReservation[] = store.boardSummaries
    .filter((s) => !s.is_own && !ownIds.has(s.id))
    .map((s) => ({
      id: s.id,
      reservation_date: s.reservation_date,
      time_slot: s.time_slot,
      referrer: s.referrer,
      patient_id: null,
      patient_name: s.patient_name,
      gender: '',
      birth_date: '',
      phone: '',
      notes: '',
      payment_note: '',
      is_prepaid: false,
      treatment: s.treatment,
      highlight_type: s.highlight_type,
      confirm_status: s.confirm_status,
      treatment_status: s.treatment_status,
      isMasked: true,
    }))
  return [...ownList, ...otherList].sort((a, b) => {
    if (a.reservation_date !== b.reservation_date) {
      return a.reservation_date.localeCompare(b.reservation_date)
    }
    return a.time_slot.localeCompare(b.time_slot)
  })
})

const hasActiveFilter = computed(
  () => Boolean(searchQuery.value.trim()) || statusFilter.value !== 'all',
)

function matchesFilter(r: DisplayReservation): boolean {
  const q = searchQuery.value.trim().toLowerCase()
  if (q) {
    const hay = `${r.patient_name} ${r.phone} ${r.referrer} ${r.treatment} ${r.notes} ${r.payment_note}`.toLowerCase()
    if (!hay.includes(q)) return false
  }
  if (statusFilter.value === 'pending_confirm') return r.confirm_status === 'pending'
  if (statusFilter.value === 'confirmed') return r.confirm_status === 'confirmed'
  if (statusFilter.value === 'completed') return r.treatment_status === 'completed'
  if (statusFilter.value === 'cancelled') return r.confirm_status === 'cancelled'
  if (statusFilter.value === 'prepaid') return r.is_prepaid
  return true
}

const visibleDateSet = computed(() => new Set(visibleDates.value))

const periodReservations = computed(() => {
  if (viewMode.value === 'calendar') {
    const prefix = `${anchorYear.value}-${String(anchorMonth.value).padStart(2, '0')}`
    return allBoardItems.value.filter((r) => r.reservation_date.startsWith(prefix))
  }
  return allBoardItems.value.filter((r) => visibleDateSet.value.has(r.reservation_date))
})

const filteredPeriodReservations = computed(() => periodReservations.value.filter(matchesFilter))

// KPI 요약 (현재 기간 기준)
const kpi = computed(() => {
  const list = periodReservations.value
  return {
    total: list.filter((r) => r.confirm_status !== 'cancelled').length,
    confirmed: list.filter((r) => r.confirm_status === 'confirmed').length,
    pendingConfirm: list.filter((r) => r.confirm_status === 'pending').length,
    completed: list.filter((r) => r.treatment_status === 'completed').length,
    cancelled: list.filter((r) => r.confirm_status === 'cancelled').length,
  }
})

// 날짜 -> 공지 목록 맵
const noticesByDate = computed(() => {
  const map = new Map<string, DailyNotice[]>()
  for (const n of store.notices) {
    const arr = map.get(n.notice_date) || []
    arr.push(n)
    map.set(n.notice_date, arr)
  }
  return map
})

// 날짜 -> 슬롯 -> 예약 목록 맵
const reservationsByDateSlot = computed(() => {
  const map = new Map<string, Map<string, DisplayReservation[]>>()
  for (const r of filteredPeriodReservations.value) {
    let slotMap = map.get(r.reservation_date)
    if (!slotMap) {
      slotMap = new Map()
      map.set(r.reservation_date, slotMap)
    }
    const arr = slotMap.get(r.time_slot) || []
    arr.push(r)
    slotMap.set(r.time_slot, arr)
  }
  return map
})

interface DisplayRow {
  key: string
  timeSlot: string
  isFirstOfSlot: boolean
  slotActiveCount: number
  isAfternoonStart: boolean
  reservation: DisplayReservation | null
}

interface DayBlock {
  date: string
  weekday: string
  shortDate: string
  isToday: boolean
  isSat: boolean
  notices: DailyNotice[]
  rows: DisplayRow[]
  totalBookings: number
}

const dayBlocks = computed<DayBlock[]>(() => {
  const shouldHideEmpty = hideEmptySlots.value || hasActiveFilter.value
  const blocks: DayBlock[] = []

  for (const date of visibleDates.value) {
    const slotMap = reservationsByDateSlot.value.get(date)
    const dayNotices = noticesByDate.value.get(date) || []

    // 기본 12개 슬롯 + 예외 시간(예: 12:00 등 기존 시트에서 가져온 비표준 시간) 병합
    const extraSlots = slotMap ? [...slotMap.keys()].filter((t) => !(ALL_TIME_SLOTS as readonly string[]).includes(t)) : []
    const allSlots = [...ALL_TIME_SLOTS, ...extraSlots].sort()

    const rows: DisplayRow[] = []
    let totalBookings = 0
    let seenAfternoon = false

    for (const slot of allSlots) {
      const items = slotMap?.get(slot) || []
      const activeCount = items.filter((r) => r.confirm_status !== 'cancelled').length
      const totalActiveCount = Math.max(activeCount, store.getSlotActiveCount(date, slot))
      totalBookings += items.length

      if (items.length === 0) {
        if (shouldHideEmpty) continue
        const isAfternoonStart = !seenAfternoon && !isMorningSlot(slot)
        if (isAfternoonStart) seenAfternoon = true
        rows.push({
          key: `${date}-${slot}-empty`,
          timeSlot: slot,
          isFirstOfSlot: true,
          slotActiveCount: totalActiveCount,
          isAfternoonStart,
          reservation: null,
        })
      } else {
        items.forEach((res, idx) => {
          const isAfternoonStart = !seenAfternoon && !isMorningSlot(slot)
          if (isAfternoonStart) seenAfternoon = true
          rows.push({
            key: res.id,
            timeSlot: slot,
            isFirstOfSlot: idx === 0,
            slotActiveCount: totalActiveCount,
            isAfternoonStart,
            reservation: res,
          })
        })
      }
    }

    if (shouldHideEmpty && rows.length === 0 && dayNotices.length === 0) {
      continue
    }

    blocks.push({
      date,
      weekday: getKoreanWeekday(date),
      shortDate: formatShortDate(date),
      isToday: date === todayISO,
      isSat: isSaturday(date),
      notices: dayNotices,
      rows,
      totalBookings,
    })
  }

  return blocks
})

// 월간 캘린더 셀 데이터
const calendarCells = computed(() => {
  return getCalendarGridDates(anchorYear.value, anchorMonth.value).map((cell) => {
    const list = allBoardItems.value
      .filter((r) => r.reservation_date === cell.date && matchesFilter(r))
      .sort((a, b) => a.time_slot.localeCompare(b.time_slot))
    return {
      ...cell,
      isToday: cell.date === todayISO,
      isSun: isSunday(cell.date),
      isSat: isSaturday(cell.date),
      reservations: list,
      activeCount: list.filter((r) => r.confirm_status !== 'cancelled').length,
      confirmedCount: list.filter((r) => r.confirm_status === 'confirmed').length,
      notices: noticesByDate.value.get(cell.date) || [],
    }
  })
})

function openNewBooking(date: string, time = '09:30') {
  editingReservation.value = null
  modalDate.value = date
  modalTime.value = time
  bookingModalOpen.value = true
}

function openEditBooking(res: DisplayReservation) {
  if (res.isMasked) {
    toast.info('타 담당자가 등록한 예약은 고객명·시술내용만 확인할 수 있으며 수정할 수 없습니다.')
    return
  }
  editingReservation.value = res
  modalDate.value = res.reservation_date
  modalTime.value = res.time_slot
  bookingModalOpen.value = true
}

function openNewNotice(date: string) {
  if (!auth.canManageNotices) {
    toast.warning('일자별 공지는 원무과 또는 관리자만 등록할 수 있습니다.')
    return
  }
  editingNotice.value = null
  noticeModalDate.value = date
  noticeModalOpen.value = true
}

function openEditNotice(notice: DailyNotice) {
  if (!auth.canManageNotices) return
  editingNotice.value = notice
  noticeModalDate.value = notice.notice_date
  noticeModalOpen.value = true
}

// 원무과 전용 원클릭 토글 (대기 -> 확정(V) -> 취소 -> 대기)
async function handleCycleConfirm(res: Reservation) {
  if (!auth.canCheckStatus) {
    toast.warning('예약확정 체크는 원무과 또는 관리자 권한에서만 가능합니다.')
    return
  }
  const order: ConfirmStatus[] = ['pending', 'confirmed', 'cancelled']
  const next = order[(order.indexOf(res.confirm_status) + 1) % order.length]
  try {
    await store.updateConfirmStatus(res.id, next)
    const labelMap: Record<ConfirmStatus, string> = {
      pending: '확정 대기',
      confirmed: '예약 확정(V)',
      cancelled: '예약 취소',
    }
    toast.success(`${res.patient_name}님 → ${labelMap[next]}`)
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '상태 변경에 실패했습니다.')
  }
}

// 원무과 전용 원클릭 토글 (미시술 -> 시술완료(V) -> 취소 -> 미시술)
async function handleCycleTreatment(res: Reservation) {
  if (!auth.canCheckStatus) {
    toast.warning('시술여부 체크는 원무과 또는 관리자 권한에서만 가능합니다.')
    return
  }
  const order: TreatmentStatus[] = ['pending', 'completed', 'cancelled']
  const next = order[(order.indexOf(res.treatment_status) + 1) % order.length]
  try {
    await store.updateTreatmentStatus(res.id, next)
    const labelMap: Record<TreatmentStatus, string> = {
      pending: '시술 대기',
      completed: '시술 완료(V)',
      cancelled: '취소',
    }
    toast.success(`${res.patient_name}님 → ${labelMap[next]}`)
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '상태 변경에 실패했습니다.')
  }
}

function handleExportCurrent() {
  const list = filteredPeriodReservations.value.filter((r) => !r.isMasked)
  if (list.length === 0) {
    toast.info('내보낼 예약 데이터가 없습니다.')
    return
  }
  exportReservationsToExcel(list, `${anchorYear.value}-${String(anchorMonth.value).padStart(2, '0')}`)
  toast.success(`${list.length}건의 예약을 엑셀 파일로 다운로드했습니다.`)
}

function jumpToDayFromCalendar(date: string) {
  anchorDate.value = date
  viewMode.value = 'day'
}

function splitTreatmentParts(text: string): { text: string; isCorecell: boolean }[] {
  if (!text) return []
  return text
    .split(/(코어셀)/g)
    .filter((p) => p.length > 0)
    .map((part) => ({ text: part, isCorecell: part === '코어셀' }))
}
</script>

<template>
  <div class="space-y-4">
    <!-- 시트 상단 안내 배너 (기존 시트 규칙 그대로 시각화) -->
    <div
      v-if="showClinicRules"
      class="rounded-2xl border border-orange-200/80 bg-gradient-to-r from-orange-50/90 via-amber-50/60 to-emerald-50/50 px-4 py-3"
    >
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="space-y-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="rounded-lg bg-orange-200/80 px-2.5 py-0.5 text-xs font-extrabold text-orange-950">
              {{ auth.currentHospital?.name || '방문예약' }} 방문예약 LIST
            </span>
            <span class="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
              <span class="h-2 w-2 rounded-full bg-emerald-500" />
              진행 당일
            </span>
            <span class="inline-flex items-center gap-1 rounded-full bg-yellow-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
              <span class="h-2 w-2 rounded-full bg-amber-400" />
              선결제
            </span>
            <span class="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-semibold text-orange-800">
              <span class="h-2 w-2 rounded-full bg-orange-400" />
              로얄/골드
            </span>
          </div>
          <div class="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-700">
            <span><strong>1. 예약가능 시간:</strong> 월~토 오전 09:30~11:30 / 오후 14:00~17:00</span>
            <span><strong>2. 시간대 정원:</strong> 같은 시간대 최대 {{ store.settings.max_per_slot }}명 (반드시 예약 후 방문)</span>
            <span>
              <strong>3. 상태 체크:</strong> 예약확정 및 시술여부는 <strong>원무과</strong>에서 클릭 체크
            </span>
          </div>
        </div>
        <button
          type="button"
          class="rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-white/70 hover:text-slate-700"
          @click="showClinicRules = false"
        >
          안내 접기
        </button>
      </div>
    </div>

    <!-- KPI 요약 카드 -->
    <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
      <div class="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div class="text-[11px] font-medium text-slate-500">기간 내 유효 예약</div>
        <div class="mt-1 flex items-baseline gap-1">
          <span class="text-xl font-bold text-slate-900">{{ kpi.total }}</span>
          <span class="text-xs text-slate-400">건</span>
        </div>
      </div>
      <div class="rounded-xl border border-amber-200 bg-amber-50/50 px-4 py-3 shadow-2xs">
        <div class="text-[11px] font-semibold text-amber-700">확정 대기 (원무과 확인)</div>
        <div class="mt-1 flex items-baseline gap-1">
          <span class="text-xl font-bold text-amber-800">{{ kpi.pendingConfirm }}</span>
          <span class="text-xs text-amber-600">건</span>
        </div>
      </div>
      <div class="rounded-xl border border-emerald-200 bg-emerald-50/50 px-4 py-3 shadow-2xs">
        <div class="text-[11px] font-semibold text-emerald-700">예약 확정 (V)</div>
        <div class="mt-1 flex items-baseline gap-1">
          <span class="text-xl font-bold text-emerald-800">{{ kpi.confirmed }}</span>
          <span class="text-xs text-emerald-600">건</span>
        </div>
      </div>
      <div class="rounded-xl border border-sky-200 bg-sky-50/50 px-4 py-3 shadow-2xs">
        <div class="text-[11px] font-semibold text-sky-700">시술 완료 (V)</div>
        <div class="mt-1 flex items-baseline gap-1">
          <span class="text-xl font-bold text-sky-800">{{ kpi.completed }}</span>
          <span class="text-xs text-sky-600">건</span>
        </div>
      </div>
      <div class="col-span-2 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs sm:col-span-1">
        <div class="text-[11px] font-medium text-slate-500">취소</div>
        <div class="mt-1 flex items-baseline gap-1">
          <span class="text-xl font-bold text-rose-600">{{ kpi.cancelled }}</span>
          <span class="text-xs text-slate-400">건</span>
        </div>
      </div>
    </div>

    <!-- 상단 툴바 -->
    <div class="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <!-- 날짜 이동 및 뷰 전환 -->
        <div class="flex flex-wrap items-center gap-2">
          <div class="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              class="rounded-lg p-1.5 text-slate-600 hover:bg-white hover:text-slate-900"
              @click="movePeriod(-1)"
            >
              <ChevronLeft class="h-4 w-4" />
            </button>
            <button
              type="button"
              class="rounded-lg px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
              @click="goToday"
            >
              오늘
            </button>
            <button
              type="button"
              class="rounded-lg p-1.5 text-slate-600 hover:bg-white hover:text-slate-900"
              @click="movePeriod(1)"
            >
              <ChevronRight class="h-4 w-4" />
            </button>
          </div>

          <div class="flex items-center gap-2">
            <span class="text-sm font-bold text-slate-900 sm:text-base">{{ periodLabel }}</span>
            <input
              v-model="anchorDate"
              type="date"
              class="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-600 outline-none focus:border-emerald-500"
            />
          </div>

          <div class="inline-flex rounded-xl bg-slate-100 p-0.5 text-xs font-semibold">
            <button
              type="button"
              class="rounded-lg px-2.5 py-1.5 transition"
              :class="viewMode === 'day' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'"
              @click="viewMode = 'day'"
            >
              일간
            </button>
            <button
              type="button"
              class="rounded-lg px-2.5 py-1.5 transition"
              :class="viewMode === 'week' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'"
              @click="viewMode = 'week'"
            >
              주간(월~토)
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition"
              :class="viewMode === 'month' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'"
              @click="viewMode = 'month'"
            >
              <Table2 class="h-3.5 w-3.5" />
              월간 시트
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition"
              :class="viewMode === 'calendar' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'"
              @click="viewMode = 'calendar'"
            >
              <CalendarIcon class="h-3.5 w-3.5" />
              캘린더
            </button>
          </div>
        </div>

        <!-- 우측 액션 버튼 -->
        <div class="flex flex-wrap items-center gap-2">
          <button
            v-if="!showClinicRules"
            type="button"
            class="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            @click="showClinicRules = true"
          >
            <Info class="h-3.5 w-3.5" />
            안내
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            @click="handleExportCurrent"
          >
            <Download class="h-3.5 w-3.5" />
            엑셀 저장
          </button>
          <button
            v-if="auth.canManageNotices"
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
            @click="openNewNotice(anchorDate)"
          >
            <Megaphone class="h-3.5 w-3.5" />
            일자 공지
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
            @click="openNewBooking(anchorDate)"
          >
            <Plus class="h-4 w-4" />
            새 예약 등록
          </button>
        </div>
      </div>

      <!-- 검색 & 필터 바 -->
      <div class="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3">
        <div class="relative min-w-[220px] flex-1 max-w-sm">
          <Search class="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            v-model="searchQuery"
            type="text"
            placeholder="고객명, 연락처, 시술내용, 예약자 검색..."
            class="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs outline-none focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100"
          />
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <button
            v-for="chip in [
              { id: 'all', label: '전체' },
              { id: 'pending_confirm', label: '확정 대기' },
              { id: 'confirmed', label: '예약확정' },
              { id: 'completed', label: '시술완료' },
              { id: 'prepaid', label: '선결제' },
              { id: 'cancelled', label: '취소' },
            ]"
            :key="chip.id"
            type="button"
            class="rounded-full px-3 py-1 text-xs font-semibold transition"
            :class="
              statusFilter === chip.id
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            "
            @click="statusFilter = chip.id as StatusFilter"
          >
            {{ chip.label }}
          </button>

          <label
            v-if="viewMode !== 'calendar'"
            class="ml-2 flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            <input
              v-model="hideEmptySlots"
              type="checkbox"
              class="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>빈 시간 숨기기</span>
          </label>
        </div>
      </div>
    </div>

    <!-- ================================================================ -->
    <!-- 뷰 1: 시트형 타임테이블 (일간 / 주간 / 월간 시트) -->
    <!-- ================================================================ -->
    <div
      v-if="viewMode !== 'calendar'"
      class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
    >
      <div class="overflow-x-auto">
        <table class="w-full min-w-[1000px] border-collapse text-left text-xs">
          <thead>
            <tr class="border-b border-slate-200 bg-slate-100/90 text-[11px] font-bold text-slate-600">
              <th class="w-10 border-r border-slate-200 px-1.5 py-2.5 text-center">요일</th>
              <th class="w-14 border-r border-slate-200 px-1.5 py-2.5 text-center">Date</th>
              <th class="w-24 border-r border-slate-200 px-2 py-2.5 text-center">Time</th>
              <th class="w-20 border-r border-slate-200 px-2 py-2.5">예약자</th>
              <th class="w-24 border-r border-slate-200 px-2 py-2.5">고객명</th>
              <th class="w-10 border-r border-slate-200 px-1 py-2.5 text-center">성별</th>
              <th class="w-28 border-r border-slate-200 px-2 py-2.5">연락처</th>
              <th class="w-28 border-r border-slate-200 px-2 py-2.5">참고사항</th>
              <th class="w-32 border-r border-slate-200 px-2 py-2.5">비고(결제)</th>
              <th class="min-w-[180px] border-r border-slate-200 px-2 py-2.5">시술내용</th>
              <th class="w-20 border-r border-slate-200 px-1.5 py-2.5 text-center">
                <span class="inline-flex items-center gap-0.5">
                  예약확정
                  <Lock v-if="!auth.canCheckStatus" class="h-3 w-3 text-slate-400" />
                </span>
              </th>
              <th class="w-20 px-1.5 py-2.5 text-center">
                <span class="inline-flex items-center gap-0.5">
                  시술여부
                  <Lock v-if="!auth.canCheckStatus" class="h-3 w-3 text-slate-400" />
                </span>
              </th>
            </tr>
          </thead>

          <tbody v-if="dayBlocks.length === 0">
            <tr>
              <td colspan="12" class="py-16 text-center text-sm text-slate-400">
                조건에 맞는 방문예약 내역이 없습니다.
              </td>
            </tr>
          </tbody>

          <tbody
            v-for="block in dayBlocks"
            :id="`day-block-${block.date}`"
            :key="block.date"
            class="scroll-mt-20 border-b-2 border-slate-300"
          >
            <!-- 일자별 공지 배너 행 -->
            <tr
              v-for="notice in block.notices"
              :key="notice.id"
              class="border-b border-rose-200 bg-rose-50/90 text-rose-900"
            >
              <td
                colspan="12"
                class="px-4 py-2"
              >
                <div class="flex items-center justify-between gap-2">
                  <div class="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <Megaphone class="h-3.5 w-3.5 text-rose-600" />
                    <span class="font-bold">{{ block.shortDate }}({{ block.weekday }})</span>
                    <span
                      class="rounded-full px-2 py-0.5 text-[10px] font-bold"
                      :class="NOTICE_RESTRICTION_META[notice.restriction].badgeClass"
                    >
                      {{ NOTICE_RESTRICTION_META[notice.restriction].label }}
                    </span>
                    <span>{{ notice.content }}</span>
                  </div>
                  <button
                    v-if="auth.canManageNotices"
                    type="button"
                    class="rounded-md px-2 py-0.5 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
                    @click="openEditNotice(notice)"
                  >
                    수정
                  </button>
                </div>
              </td>
            </tr>

            <!-- 예약 슬롯 행 -->
            <tr
              v-for="(row, rowIdx) in block.rows"
              :key="row.key"
              class="border-b border-slate-100 transition"
              :class="[
                row.isAfternoonStart ? 'border-t-2 border-t-slate-200' : '',
                row.reservation
                  ? row.reservation.confirm_status === 'cancelled'
                    ? 'bg-rose-50/40 text-slate-400'
                    : HIGHLIGHT_META[row.reservation.highlight_type].rowClass
                  : 'bg-white hover:bg-emerald-50/30',
              ]"
            >
              <!-- 요일 / 날짜 (날짜 블록 첫 행에만 rowspan 적용) -->
              <td
                v-if="rowIdx === 0"
                :rowspan="block.rows.length"
                class="border-r border-slate-200 px-1.5 py-2 text-center align-top font-bold"
                :class="
                  block.isToday
                    ? 'bg-emerald-100/90 text-emerald-900'
                    : block.isSat
                      ? 'bg-sky-50/70 text-sky-700'
                      : 'bg-slate-50/80 text-slate-700'
                "
              >
                <div class="sticky top-16 py-1">{{ block.weekday }}</div>
              </td>
              <td
                v-if="rowIdx === 0"
                :rowspan="block.rows.length"
                class="border-r border-slate-200 px-2 py-2 text-center align-top"
                :class="
                  block.isToday
                    ? 'bg-emerald-100/90 text-emerald-950'
                    : block.isSat
                      ? 'bg-sky-50/70 text-sky-800'
                      : 'bg-slate-50/80 text-slate-800'
                "
              >
                <div class="sticky top-16 flex flex-col items-center gap-1 py-1">
                  <span class="text-sm font-extrabold">{{ block.shortDate }}</span>
                  <span
                    v-if="block.isToday"
                    class="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold text-white"
                  >
                    TODAY
                  </span>
                  <span class="text-[10px] font-medium text-slate-500">
                    {{ block.totalBookings }}건
                  </span>
                  <button
                    v-if="auth.canManageNotices"
                    type="button"
                    title="이 날짜에 공지 추가"
                    class="mt-1 rounded p-1 text-slate-400 hover:bg-white hover:text-rose-600"
                    @click="openNewNotice(block.date)"
                  >
                    <Megaphone class="h-3 w-3" />
                  </button>
                </div>
              </td>

              <!-- 시간 셀 (오전 크림색 / 오후 흰색 + 정원 표시 + 빠른 추가 버튼) -->
              <td
                class="group border-r border-slate-200 px-2 py-1.5"
                :class="isMorningSlot(row.timeSlot) ? 'bg-amber-50/75' : 'bg-white'"
              >
                <div class="flex items-center justify-between gap-1">
                  <span
                    class="font-mono text-xs font-semibold"
                    :class="row.isFirstOfSlot ? 'text-slate-800' : 'text-slate-400'"
                  >
                    {{ row.timeSlot }}
                  </span>

                  <div class="flex items-center gap-1">
                    <span
                      v-if="row.isFirstOfSlot && row.slotActiveCount > 0"
                      class="rounded px-1 py-0.5 text-[10px] font-bold"
                      :class="
                        row.slotActiveCount > store.settings.max_per_slot
                          ? 'bg-rose-100 text-rose-700'
                          : row.slotActiveCount === store.settings.max_per_slot
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-700'
                      "
                    >
                      {{ row.slotActiveCount }}/{{ store.settings.max_per_slot }}
                    </span>
                    <button
                      v-if="row.isFirstOfSlot"
                      type="button"
                      :title="`${block.shortDate} ${row.timeSlot} 예약 추가`"
                      class="rounded p-0.5 text-slate-400 opacity-60 transition hover:bg-emerald-100 hover:text-emerald-700 group-hover:opacity-100"
                      @click="openNewBooking(block.date, row.timeSlot)"
                    >
                      <Plus class="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </td>

              <!-- 예약이 있는 행 -->
              <template v-if="row.reservation">
                <td
                  class="border-r border-slate-200/80 px-2.5 py-2 text-slate-700"
                  :class="row.reservation.isMasked ? 'cursor-default' : 'cursor-pointer'"
                  @click="openEditBooking(row.reservation)"
                >
                  {{ row.reservation.referrer || '-' }}
                </td>
                <td
                  class="border-r border-slate-200/80 px-2.5 py-2"
                  :class="row.reservation.isMasked ? 'cursor-default' : 'cursor-pointer'"
                  @click="openEditBooking(row.reservation)"
                >
                  <div class="flex items-center justify-between gap-1">
                    <span
                      class="font-bold text-slate-900"
                      :class="row.reservation.confirm_status === 'cancelled' ? 'line-through text-slate-400' : ''"
                    >
                      {{ row.reservation.patient_name }}
                    </span>
                    <Lock v-if="row.reservation.isMasked" class="h-3 w-3 shrink-0 text-slate-300" title="타 담당자 예약" />
                    <Pencil v-else class="h-3 w-3 shrink-0 text-slate-300" />
                  </div>
                </td>
                <td
                  class="border-r border-slate-200/80 px-1.5 py-2 text-center text-slate-600"
                  :class="row.reservation.isMasked ? 'cursor-default text-slate-300' : 'cursor-pointer'"
                  @click="openEditBooking(row.reservation)"
                >
                  {{ row.reservation.isMasked ? '-' : (row.reservation.gender || '-') }}
                </td>
                <td
                  class="border-r border-slate-200/80 px-2.5 py-2 font-mono text-[11px]"
                  :class="row.reservation.isMasked ? 'cursor-default text-slate-400' : 'cursor-pointer text-slate-600'"
                  @click="openEditBooking(row.reservation)"
                >
                  <span v-if="row.reservation.isMasked" class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-sans text-slate-400">
                    비공개
                  </span>
                  <span v-else>{{ row.reservation.phone || '-' }}</span>
                </td>
                <td
                  class="border-r border-slate-200/80 px-2.5 py-2"
                  :class="row.reservation.isMasked ? 'cursor-default' : 'cursor-pointer'"
                  @click="openEditBooking(row.reservation)"
                >
                  <span v-if="row.reservation.isMasked" class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-400">
                    비공개
                  </span>
                  <span
                    v-else
                    :class="
                      /로얄|골드|VIP|늦음/i.test(row.reservation.notes)
                        ? 'font-bold text-rose-600'
                        : 'text-slate-700'
                    "
                  >
                    {{ row.reservation.notes }}
                  </span>
                </td>
                <td
                  class="border-r border-slate-200/80 px-2.5 py-2"
                  :class="[
                    row.reservation.isMasked ? 'cursor-default' : 'cursor-pointer',
                    !row.reservation.isMasked && row.reservation.is_prepaid && row.reservation.confirm_status !== 'cancelled'
                      ? 'bg-yellow-200/80 font-semibold text-amber-950'
                      : 'text-slate-700',
                  ]"
                  @click="openEditBooking(row.reservation)"
                >
                  <span v-if="row.reservation.isMasked" class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-400">
                    비공개
                  </span>
                  <div v-else class="flex items-center gap-1">
                    <span v-if="row.reservation.payment_note">{{ row.reservation.payment_note }}</span>
                    <span
                      v-else-if="row.reservation.is_prepaid"
                      class="text-[11px] font-bold text-amber-800"
                    >
                      선결제
                    </span>
                  </div>
                </td>
                <td
                  class="border-r border-slate-200/80 px-2.5 py-2 leading-snug"
                  :class="[
                    row.reservation.isMasked ? 'cursor-default' : 'cursor-pointer',
                    row.reservation.confirm_status === 'cancelled' ? 'line-through text-slate-400' : 'text-slate-800',
                  ]"
                  @click="openEditBooking(row.reservation)"
                >
                  <template v-for="(part, pIdx) in splitTreatmentParts(row.reservation.treatment)" :key="pIdx">
                    <span
                      :class="
                        part.isCorecell && row.reservation.confirm_status !== 'cancelled'
                          ? 'font-bold text-rose-600'
                          : ''
                      "
                    >
                      {{ part.text }}
                    </span>
                  </template>
                </td>

                <!-- 예약확정 (원무과 체크) -->
                <td class="border-r border-slate-200/80 px-2 py-1.5 text-center">
                  <button
                    type="button"
                    :title="
                      auth.canCheckStatus
                        ? '클릭하여 상태 전환 (대기 → 확정 V → 취소)'
                        : '원무과 계정에서만 변경할 수 있습니다'
                    "
                    class="inline-flex min-w-[66px] items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition"
                    :class="[
                      row.reservation.confirm_status === 'confirmed'
                        ? 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300'
                        : row.reservation.confirm_status === 'cancelled'
                          ? 'bg-rose-100 text-rose-700 ring-1 ring-rose-300'
                          : 'bg-slate-100 text-slate-500 ring-1 ring-slate-200',
                      auth.canCheckStatus ? 'cursor-pointer hover:brightness-95' : 'cursor-not-allowed opacity-80',
                    ]"
                    @click.stop="handleCycleConfirm(row.reservation)"
                  >
                    <Check v-if="row.reservation.confirm_status === 'confirmed'" class="h-3 w-3" />
                    <XIcon v-else-if="row.reservation.confirm_status === 'cancelled'" class="h-3 w-3" />
                    <Clock v-else class="h-3 w-3" />
                    <span>
                      {{
                        row.reservation.confirm_status === 'confirmed'
                          ? 'V 확정'
                          : row.reservation.confirm_status === 'cancelled'
                            ? '취소'
                            : '대기'
                      }}
                    </span>
                  </button>
                </td>

                <!-- 시술여부 (원무과 체크) -->
                <td class="px-2 py-1.5 text-center">
                  <button
                    type="button"
                    :title="
                      auth.canCheckStatus
                        ? '클릭하여 상태 전환 (미시술 → 시술완료 V → 취소)'
                        : '원무과 계정에서만 변경할 수 있습니다'
                    "
                    class="inline-flex min-w-[66px] items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition"
                    :class="[
                      row.reservation.treatment_status === 'completed'
                        ? 'bg-sky-100 text-sky-800 ring-1 ring-sky-300'
                        : row.reservation.treatment_status === 'cancelled'
                          ? 'bg-rose-100 text-rose-700 ring-1 ring-rose-300'
                          : 'bg-slate-100 text-slate-500 ring-1 ring-slate-200',
                      auth.canCheckStatus ? 'cursor-pointer hover:brightness-95' : 'cursor-not-allowed opacity-80',
                    ]"
                    @click.stop="handleCycleTreatment(row.reservation)"
                  >
                    <Check v-if="row.reservation.treatment_status === 'completed'" class="h-3 w-3" />
                    <XIcon v-else-if="row.reservation.treatment_status === 'cancelled'" class="h-3 w-3" />
                    <span>
                      {{
                        row.reservation.treatment_status === 'completed'
                          ? 'V 완료'
                          : row.reservation.treatment_status === 'cancelled'
                            ? '취소'
                            : '-'
                      }}
                    </span>
                  </button>
                </td>
              </template>

              <!-- 빈 슬롯 행 -->
              <template v-else>
                <td
                  colspan="9"
                  class="cursor-pointer px-3 py-1.5 text-[11px] text-slate-300 transition hover:text-emerald-600"
                  @click="openNewBooking(block.date, row.timeSlot)"
                >
                  + 예약 가능 (클릭하여 등록)
                </td>
              </template>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- ================================================================ -->
    <!-- 뷰 2: 월간 캘린더 요약 뷰 -->
    <!-- ================================================================ -->
    <div
      v-else
      class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
    >
      <div class="grid grid-cols-7 border-b border-slate-200 bg-slate-100 text-center text-xs font-bold">
        <div
          v-for="(day, idx) in ['일', '월', '화', '수', '목', '금', '토']"
          :key="day"
          class="py-2.5"
          :class="idx === 0 ? 'text-rose-500' : idx === 6 ? 'text-sky-600' : 'text-slate-700'"
        >
          {{ day }}
        </div>
      </div>

      <div class="grid grid-cols-7 divide-x divide-y divide-slate-200">
        <div
          v-for="cell in calendarCells"
          :key="cell.date"
          class="min-h-[118px] p-2 transition"
          :class="[
            !cell.inMonth ? 'bg-slate-50/70 opacity-50' : cell.isSun ? 'bg-slate-50/60' : 'bg-white hover:bg-emerald-50/30',
            cell.isToday ? 'ring-2 ring-inset ring-emerald-500 bg-emerald-50/40' : '',
          ]"
        >
          <div class="mb-1.5 flex items-center justify-between">
            <button
              type="button"
              class="inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold"
              :class="[
                cell.isToday
                  ? 'bg-emerald-600 text-white'
                  : cell.isSun
                    ? 'text-rose-400'
                    : cell.isSat
                      ? 'text-sky-600'
                      : 'text-slate-700 hover:bg-slate-200',
              ]"
              @click="!cell.isSun && jumpToDayFromCalendar(cell.date)"
            >
              {{ parseInt(cell.date.split('-')[2], 10) }}
            </button>

            <div class="flex items-center gap-1">
              <span
                v-if="cell.activeCount > 0"
                class="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800"
              >
                {{ cell.activeCount }}명
              </span>
              <span v-else-if="cell.isSun && cell.inMonth" class="text-[10px] text-slate-400">휴진</span>
            </div>
          </div>

          <div
            v-for="n in cell.notices"
            :key="n.id"
            class="mb-1 truncate rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800"
            :title="n.content"
          >
            📢 {{ n.content }}
          </div>

          <div class="space-y-1">
            <button
              v-for="res in cell.reservations.slice(0, 3)"
              :key="res.id"
              type="button"
              class="flex w-full items-center justify-between gap-1 truncate rounded px-1.5 py-0.5 text-left text-[10px] transition hover:brightness-95"
              :class="
                res.confirm_status === 'cancelled'
                  ? 'bg-slate-100 text-slate-400 line-through'
                  : res.highlight_type === 'royal'
                    ? 'bg-orange-200 text-orange-950 font-semibold'
                    : res.highlight_type === 'vip'
                      ? 'bg-sky-200 text-sky-950 font-semibold'
                      : res.highlight_type === 'staff'
                        ? 'bg-slate-200 text-slate-800'
                        : res.confirm_status === 'confirmed'
                          ? 'bg-emerald-50 text-emerald-900'
                          : 'bg-slate-100 text-slate-700'
              "
              @click="openEditBooking(res)"
            >
              <span class="truncate">
                <strong>{{ res.time_slot }}</strong> {{ res.patient_name }}
              </span>
              <span v-if="res.confirm_status === 'confirmed'" class="font-bold text-emerald-600">V</span>
            </button>
            <button
              v-if="cell.reservations.length > 3"
              type="button"
              class="w-full text-left text-[10px] font-semibold text-emerald-700 hover:underline"
              @click="jumpToDayFromCalendar(cell.date)"
            >
              +{{ cell.reservations.length - 3 }}건 더보기
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 모달 -->
    <ReservationModal
      :open="bookingModalOpen"
      :initial-date="modalDate"
      :initial-time="modalTime"
      :editing-reservation="editingReservation"
      @close="bookingModalOpen = false"
    />

    <NoticeModal
      :open="noticeModalOpen"
      :initial-date="noticeModalDate"
      :editing-notice="editingNotice"
      @close="noticeModalOpen = false"
    />
  </div>
</template>
