<script setup lang="ts">
import { computed, ref } from 'vue'
import * as XLSX from 'xlsx'
import {
  Coins,
  Package,
  ChevronLeft,
  ChevronRight,
  Search,
  Download,
  Plus,
  Minus,
  X,
  Trash2,
  Pencil,
  CheckCircle2,
} from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { useReservationStore } from '@/stores/reservations'
import { useToastStore } from '@/stores/toast'
import {
  formatShortDate,
  getKoreanWeekday,
  getTodayISO,
  isSaturday,
  isSunday,
} from '@/utils/dates'
import type {
  ConsumableRestock,
  Reservation,
  ReservationSettlementInput,
} from '@/types'

const auth = useAuthStore()
const store = useReservationStore()
const toast = useToastStore()

type SubTab = 'ledger' | 'inventory'
type LedgerFilter = 'all_valid' | 'completed_only' | 'unentered'

const activeTab = ref<SubTab>('ledger')
const now = new Date()
const selectedMonth = ref(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`)
const searchQuery = ref('')
const ledgerFilter = ref<LedgerFilter>('all_valid')

const consumableItems = computed(() => store.settings.consumable_items)

function moveMonth(delta: number) {
  const [y, m] = selectedMonth.value.split('-').map(Number)
  const dt = new Date(y, (m || 1) - 1 + delta, 1)
  selectedMonth.value = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`
}

function splitTreatmentParts(text: string): { text: string; isCorecell: boolean }[] {
  if (!text) return []
  return text
    .split(/(코어셀)/g)
    .filter((p) => p.length > 0)
    .map((part) => ({ text: part, isCorecell: part === '코어셀' }))
}

// 취소되지 않은 모든 유효 예약 맵 (소모품 사용 집계 시 취소된 예약은 제외)
const validReservationMap = computed(() => {
  const map = new Map<string, Reservation>()
  for (const r of store.reservations) {
    if (r.confirm_status !== 'cancelled' && r.treatment_status !== 'cancelled') {
      map.set(r.id, r)
    }
  }
  return map
})

// 금일 기준 현재 보유 재고 (전체 누적 입고 - 전체 누적 사용)
const currentStockByKey = computed(() => {
  const stock: Record<string, number> = {}
  for (const item of consumableItems.value) {
    stock[item.key] = 0
  }
  for (const restock of store.restocks) {
    for (const [k, qty] of Object.entries(restock.quantities || {})) {
      stock[k] = (stock[k] || 0) + (Number(qty) || 0)
    }
  }
  for (const settle of store.settlements) {
    if (!validReservationMap.value.has(settle.reservation_id)) continue
    for (const [k, qty] of Object.entries(settle.consumables || {})) {
      stock[k] = (stock[k] || 0) - (Number(qty) || 0)
    }
  }
  return stock
})

// 선택 월의 운영 대장 대상 예약 목록
const monthValidReservations = computed(() => {
  return store.reservations
    .filter(
      (r) =>
        r.reservation_date.startsWith(selectedMonth.value) &&
        r.confirm_status !== 'cancelled' &&
        r.treatment_status !== 'cancelled',
    )
    .sort((a, b) => {
      if (a.reservation_date !== b.reservation_date) {
        return a.reservation_date.localeCompare(b.reservation_date)
      }
      return a.time_slot.localeCompare(b.time_slot)
    })
})

const filteredLedgerRows = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return monthValidReservations.value.filter((r) => {
    const settle = store.getSettlement(r.id)
    if (ledgerFilter.value === 'completed_only' && r.treatment_status !== 'completed') {
      return false
    }
    if (ledgerFilter.value === 'unentered') {
      const hasEntered =
        settle &&
        (Number(settle.amount) > 0 ||
          Object.keys(settle.consumables || {}).length > 0 ||
          r.is_prepaid)
      if (hasEntered) return false
    }
    if (!q) return true
    const hay = `${r.patient_name} ${r.referrer} ${r.treatment} ${r.notes} ${r.payment_note} ${settle?.counselor || ''} ${settle?.iv_practitioner || ''}`.toLowerCase()
    return hay.includes(q)
  })
})

// 월 합계 계산 (필터된 목록 기준)
const ledgerTotals = computed(() => {
  let totalAmount = 0
  const consumableSums: Record<string, number> = {}
  for (const item of consumableItems.value) {
    consumableSums[item.key] = 0
  }

  for (const r of filteredLedgerRows.value) {
    const s = store.getSettlement(r.id)
    if (!s) continue
    totalAmount += Number(s.amount) || 0
    for (const [k, qty] of Object.entries(s.consumables || {})) {
      consumableSums[k] = (consumableSums[k] || 0) + (Number(qty) || 0)
    }
  }

  const totalConsumableUnits = Object.values(consumableSums).reduce((a, b) => a + b, 0)
  return { totalAmount, consumableSums, totalConsumableUnits }
})

// ============================================================================
// 월별 일자별 재고 대장 (_재고 시트 자동 계산: 전월 이월 + 당일 입고 - 당일 사용 = 보유)
// ============================================================================
const monthStartISO = computed(() => `${selectedMonth.value}-01`)

const carryOverStockByKey = computed(() => {
  const carry: Record<string, number> = {}
  for (const item of consumableItems.value) carry[item.key] = 0

  for (const restock of store.restocks) {
    if (restock.restock_date < monthStartISO.value) {
      for (const [k, qty] of Object.entries(restock.quantities || {})) {
        carry[k] = (carry[k] || 0) + (Number(qty) || 0)
      }
    }
  }

  for (const settle of store.settlements) {
    const res = validReservationMap.value.get(settle.reservation_id)
    if (!res || res.reservation_date >= monthStartISO.value) continue
    for (const [k, qty] of Object.entries(settle.consumables || {})) {
      carry[k] = (carry[k] || 0) - (Number(qty) || 0)
    }
  }
  return carry
})

interface DailyInventoryRow {
  date: string
  dayNum: number
  weekday: string
  isSun: boolean
  isSat: boolean
  incoming: Record<string, number>
  used: Record<string, number>
  onHand: Record<string, number>
  notes: string
}

const dailyInventoryRows = computed<DailyInventoryRow[]>(() => {
  const [y, m] = selectedMonth.value.split('-').map(Number)
  const lastDay = new Date(y, m, 0).getDate()

  // 날짜별 입고 및 비고 맵
  const incomingByDate = new Map<string, Record<string, number>>()
  const notesByDate = new Map<string, string[]>()
  for (const restock of store.restocks) {
    if (!restock.restock_date.startsWith(selectedMonth.value)) continue
    const cur = incomingByDate.get(restock.restock_date) || {}
    for (const [k, qty] of Object.entries(restock.quantities || {})) {
      cur[k] = (cur[k] || 0) + (Number(qty) || 0)
    }
    incomingByDate.set(restock.restock_date, cur)
    if (restock.note) {
      const arr = notesByDate.get(restock.restock_date) || []
      arr.push(restock.note)
      notesByDate.set(restock.restock_date, arr)
    }
  }

  // 날짜별 사용 맵 (운영 대장에서 100% 자동 집계!)
  const usedByDate = new Map<string, Record<string, number>>()
  for (const r of monthValidReservations.value) {
    const s = store.getSettlement(r.id)
    if (!s) continue
    const cur = usedByDate.get(r.reservation_date) || {}
    for (const [k, qty] of Object.entries(s.consumables || {})) {
      cur[k] = (cur[k] || 0) + (Number(qty) || 0)
    }
    usedByDate.set(r.reservation_date, cur)
  }

  const running: Record<string, number> = { ...carryOverStockByKey.value }
  const rows: DailyInventoryRow[] = []

  for (let d = 1; d <= lastDay; d++) {
    const iso = `${selectedMonth.value}-${String(d).padStart(2, '0')}`
    const inc = incomingByDate.get(iso) || {}
    const usd = usedByDate.get(iso) || {}
    const onHandSnap: Record<string, number> = {}

    for (const item of consumableItems.value) {
      const k = item.key
      running[k] = (running[k] || 0) + (inc[k] || 0) - (usd[k] || 0)
      onHandSnap[k] = running[k]
    }

    rows.push({
      date: iso,
      dayNum: d,
      weekday: getKoreanWeekday(iso),
      isSun: isSunday(iso),
      isSat: isSaturday(iso),
      incoming: inc,
      used: usd,
      onHand: onHandSnap,
      notes: (notesByDate.get(iso) || []).join(' / '),
    })
  }

  return rows
})

const inventoryMonthSummary = computed(() => {
  const totalIncoming: Record<string, number> = {}
  const totalUsed: Record<string, number> = {}
  const endingOnHand: Record<string, number> = {}

  for (const item of consumableItems.value) {
    totalIncoming[item.key] = 0
    totalUsed[item.key] = 0
    endingOnHand[item.key] = carryOverStockByKey.value[item.key] || 0
  }

  for (const row of dailyInventoryRows.value) {
    for (const item of consumableItems.value) {
      const k = item.key
      totalIncoming[k] += row.incoming[k] || 0
      totalUsed[k] += row.used[k] || 0
      endingOnHand[k] = row.onHand[k] || 0
    }
  }

  return { totalIncoming, totalUsed, endingOnHand }
})

const monthRestockLogs = computed(() =>
  store.restocks
    .filter((r) => r.restock_date.startsWith(selectedMonth.value))
    .sort((a, b) => b.restock_date.localeCompare(a.restock_date)),
)

// ============================================================================
// 정산 · 소모품 빠른 입력 모달
// ============================================================================
const settleModalOpen = ref(false)
const targetReservation = ref<Reservation | null>(null)
const markCompletedOnSave = ref(true)
const savingSettle = ref(false)
const settleForm = ref<ReservationSettlementInput>({
  counselor: '',
  session_info: '',
  stage_info: '',
  iv_practitioner: '',
  amount: 0,
  consumables: {},
})

function openSettleModal(res: Reservation) {
  targetReservation.value = res
  const existing = store.getSettlement(res.id)
  settleForm.value = {
    counselor: existing?.counselor ?? '',
    session_info: existing?.session_info ?? '',
    stage_info: existing?.stage_info ?? '',
    iv_practitioner: existing?.iv_practitioner ?? '',
    amount: Number(existing?.amount ?? 0),
    consumables: existing?.consumables ? { ...existing.consumables } : {},
  }
  markCompletedOnSave.value = res.treatment_status === 'completed'
  settleModalOpen.value = true
}

function adjustSettleConsumable(key: string, delta: number) {
  const cur = Number(settleForm.value.consumables[key] || 0)
  const next = Math.max(0, cur + delta)
  if (next === 0) delete settleForm.value.consumables[key]
  else settleForm.value.consumables[key] = next
}

async function handleSaveSettlement() {
  if (!targetReservation.value) return
  savingSettle.value = true
  try {
    await store.saveSettlement(targetReservation.value.id, settleForm.value)
    if (markCompletedOnSave.value && targetReservation.value.treatment_status !== 'completed') {
      await store.updateTreatmentStatus(targetReservation.value.id, 'completed')
    }
    toast.success(`${targetReservation.value.patient_name}님 정산·소모품 내역이 저장되었습니다.`)
    settleModalOpen.value = false
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '정산 내역 저장에 실패했습니다.')
  } finally {
    savingSettle.value = false
  }
}

// ============================================================================
// 입고 / 기초재고 / 재고조정 등록 모달
// ============================================================================
const restockModalOpen = ref(false)
const editingRestock = ref<ConsumableRestock | null>(null)
const savingRestock = ref(false)
const restockDate = ref(getTodayISO())
const restockNote = ref('')
const restockQuantities = ref<Record<string, number>>({})

function openNewRestock() {
  editingRestock.value = null
  restockDate.value = getTodayISO().startsWith(selectedMonth.value)
    ? getTodayISO()
    : `${selectedMonth.value}-01`
  restockNote.value = ''
  const initQty: Record<string, number> = {}
  for (const item of consumableItems.value) initQty[item.key] = 0
  restockQuantities.value = initQty
  restockModalOpen.value = true
}

function openEditRestock(r: ConsumableRestock) {
  editingRestock.value = r
  restockDate.value = r.restock_date
  restockNote.value = r.note
  const initQty: Record<string, number> = {}
  for (const item of consumableItems.value) {
    initQty[item.key] = Number(r.quantities?.[item.key] || 0)
  }
  restockQuantities.value = initQty
  restockModalOpen.value = true
}

async function handleSaveRestock() {
  const hasAny = Object.values(restockQuantities.value).some((v) => Number(v) !== 0)
  if (!hasAny && !restockNote.value.trim()) {
    toast.warning('입고/조정 수량 또는 비고를 입력해주세요.')
    return
  }
  savingRestock.value = true
  try {
    await store.saveRestock(
      {
        restock_date: restockDate.value,
        quantities: restockQuantities.value,
        note: restockNote.value,
      },
      editingRestock.value?.id,
    )
    toast.success(editingRestock.value ? '재고 입고/조정 내역이 수정되었습니다.' : '재고 입고/조정 내역이 등록되었습니다.')
    restockModalOpen.value = false
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '재고 저장에 실패했습니다.')
  } finally {
    savingRestock.value = false
  }
}

async function handleDeleteRestock(r: ConsumableRestock) {
  if (!window.confirm(`${r.restock_date} 입고/조정 내역을 삭제하시겠습니까?`)) return
  try {
    await store.deleteRestock(r.id)
    toast.success('입고/조정 내역이 삭제되었습니다.')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '삭제에 실패했습니다.')
  }
}

// ============================================================================
// 엑셀 내보내기 (기존 '봄드림 운영 현황'과 동일한 _운영 + _재고 2개 탭 구성)
// ============================================================================
function handleExportOperationsExcel() {
  const wb = XLSX.utils.book_new()
  const hospName = auth.currentHospital?.name || '병원'
  const items = consumableItems.value

  // 1) _운영 탭
  const ledgerHeader = [
    '일자',
    '시간',
    '성명',
    '소개자',
    '상담자',
    '참고사항',
    '회차',
    '단계',
    '시술 내용',
    '시술 금액',
    'IV시술자',
    ...items.map((i) => i.label),
  ]

  const ledgerAoA: (string | number)[][] = [
    [`${hospName} 운영 현황 (${selectedMonth.value})`],
    ledgerHeader,
    ...filteredLedgerRows.value.map((r) => {
      const s = store.getSettlement(r.id)
      return [
        formatShortDate(r.reservation_date),
        r.time_slot,
        r.patient_name,
        r.referrer,
        s?.counselor || '',
        [r.notes, r.payment_note].filter(Boolean).join(' / '),
        s?.session_info || '',
        s?.stage_info || '',
        r.treatment,
        Number(s?.amount || 0),
        s?.iv_practitioner || '',
        ...items.map((i) => Number(s?.consumables?.[i.key] || 0) || ''),
      ]
    }),
    [
      '합 계',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      ledgerTotals.value.totalAmount,
      '',
      ...items.map((i) => ledgerTotals.value.consumableSums[i.key] || 0),
    ],
  ]

  const wsLedger = XLSX.utils.aoa_to_sheet(ledgerAoA)
  XLSX.utils.book_append_sheet(wb, wsLedger, `${selectedMonth.value.slice(2)}_운영`)

  // 2) _재고 탭
  const invTopHeader: string[] = ['요일', '구분']
  const invSubHeader: string[] = ['', '']
  for (const item of items) {
    invTopHeader.push(item.stockLabel || item.label, '', '')
    invSubHeader.push('입고', '사용', '보유')
  }
  invTopHeader.push('기타')
  invSubHeader.push('')

  const invAoA: (string | number)[][] = [
    [`${hospName} 재고 현황 (${selectedMonth.value})`],
    invTopHeader,
    invSubHeader,
    [
      '',
      '전월 이월',
      ...items.flatMap((i) => ['', '', carryOverStockByKey.value[i.key] || 0]),
      '',
    ],
    ...dailyInventoryRows.value.map((row) => [
      row.weekday,
      `${parseInt(selectedMonth.value.split('-')[1], 10)}월 ${row.dayNum}일`,
      ...items.flatMap((i) => [
        row.incoming[i.key] || '',
        row.used[i.key] || '',
        row.onHand[i.key] ?? 0,
      ]),
      row.notes,
    ]),
    [
      '',
      '합계 / 기말보유',
      ...items.flatMap((i) => [
        inventoryMonthSummary.value.totalIncoming[i.key] || 0,
        inventoryMonthSummary.value.totalUsed[i.key] || 0,
        inventoryMonthSummary.value.endingOnHand[i.key] || 0,
      ]),
      '',
    ],
  ]

  const wsInv = XLSX.utils.aoa_to_sheet(invAoA)
  XLSX.utils.book_append_sheet(wb, wsInv, `${selectedMonth.value.slice(2)}_재고`)

  XLSX.writeFile(wb, `${hospName}_운영및재고현황_${selectedMonth.value}.xlsx`)
  toast.success(`${selectedMonth.value} 운영·재고 현황 엑셀 파일을 다운로드했습니다.`)
}
</script>

<template>
  <div class="space-y-4">
    <!-- 상단: 금일 기준 현재 보유 재고 현황 바 (기존 운영 시트 상단 재고표 대체) -->
    <div class="rounded-2xl border border-indigo-200/80 bg-white p-4 shadow-2xs">
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <Package class="h-4.5 w-4.5 text-indigo-600" />
          <h2 class="text-sm font-bold text-slate-900">금일 현재 소모품 보유 재고 현황</h2>
          <span class="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
            원무과 · 관리자 전용 (일반직원 비공개)
          </span>
        </div>

        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
          @click="openNewRestock"
        >
          <Plus class="h-3.5 w-3.5" />
          소모품 입고 / 기초재고 등록
        </button>
      </div>

      <div class="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-9">
        <div
          v-for="item in consumableItems"
          :key="item.key"
          class="rounded-xl border px-3 py-2 text-center"
          :class="
            (currentStockByKey[item.key] || 0) <= 0
              ? 'border-rose-200 bg-rose-50/70'
              : (currentStockByKey[item.key] || 0) <= 5
                ? 'border-amber-200 bg-amber-50/70'
                : 'border-slate-200 bg-slate-50/70'
          "
        >
          <div class="truncate text-[11px] font-semibold text-slate-600">
            <span v-if="item.group === '아티셀'" class="text-rose-500">아티셀 </span>{{ item.label }}
          </div>
          <div
            class="mt-0.5 font-mono text-base font-extrabold"
            :class="
              (currentStockByKey[item.key] || 0) <= 0
                ? 'text-rose-600'
                : (currentStockByKey[item.key] || 0) <= 5
                  ? 'text-amber-700'
                  : 'text-indigo-700'
            "
          >
            {{ currentStockByKey[item.key] ?? 0 }}
          </div>
        </div>
      </div>
    </div>

    <!-- 메인 컨트롤 툴바 -->
    <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
      <div class="flex flex-wrap items-center gap-2.5">
        <div class="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5">
          <button
            type="button"
            class="rounded-lg p-1.5 text-slate-600 hover:bg-white"
            @click="moveMonth(-1)"
          >
            <ChevronLeft class="h-4 w-4" />
          </button>
          <input
            v-model="selectedMonth"
            type="month"
            class="bg-transparent px-2 py-1 text-sm font-bold text-slate-900 outline-none"
          />
          <button
            type="button"
            class="rounded-lg p-1.5 text-slate-600 hover:bg-white"
            @click="moveMonth(1)"
          >
            <ChevronRight class="h-4 w-4" />
          </button>
        </div>

        <div class="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition"
            :class="activeTab === 'ledger' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'"
            @click="activeTab = 'ledger'"
          >
            <Coins class="h-3.5 w-3.5 text-emerald-600" />
            월별 운영 · 결제 대장
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition"
            :class="activeTab === 'inventory' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'"
            @click="activeTab = 'inventory'"
          >
            <Package class="h-3.5 w-3.5 text-indigo-600" />
            월별 일자별 재고 대장
          </button>
        </div>
      </div>

      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        @click="handleExportOperationsExcel"
      >
        <Download class="h-3.5 w-3.5" />
        운영·재고 엑셀(.xlsx) 저장
      </button>
    </div>

    <!-- ================================================================ -->
    <!-- 서브탭 1: 월별 운영 · 결제 대장 (예약 데이터 자동 연동!) -->
    <!-- ================================================================ -->
    <template v-if="activeTab === 'ledger'">
      <!-- 월간 매출 & 소모품 요약 -->
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div class="rounded-xl border border-emerald-200 bg-emerald-50/50 px-4 py-3 shadow-2xs">
          <div class="text-[11px] font-semibold text-emerald-700">{{ selectedMonth }} 총 시술 금액</div>
          <div class="mt-1 font-mono text-lg font-extrabold text-emerald-900 sm:text-xl">
            ₩{{ ledgerTotals.totalAmount.toLocaleString() }}
          </div>
        </div>
        <div class="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
          <div class="text-[11px] font-medium text-slate-500">조회 방문 건수</div>
          <div class="mt-1 text-xl font-bold text-slate-900">{{ filteredLedgerRows.length }}건</div>
        </div>
        <div class="rounded-xl border border-sky-200 bg-sky-50/50 px-4 py-3 shadow-2xs">
          <div class="text-[11px] font-semibold text-sky-700">시술 완료(V) 건수</div>
          <div class="mt-1 text-xl font-bold text-sky-800">
            {{ filteredLedgerRows.filter((r) => r.treatment_status === 'completed').length }}건
          </div>
        </div>
        <div class="rounded-xl border border-indigo-200 bg-indigo-50/50 px-4 py-3 shadow-2xs">
          <div class="text-[11px] font-semibold text-indigo-700">월 소모품 총 사용 수량</div>
          <div class="mt-1 text-xl font-bold text-indigo-900">
            {{ ledgerTotals.totalConsumableUnits.toLocaleString() }}개
          </div>
        </div>
      </div>

      <!-- 검색 & 필터 -->
      <div class="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div class="relative min-w-[220px] flex-1 max-w-sm">
          <Search class="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            v-model="searchQuery"
            type="text"
            placeholder="고객명, 소개자, 상담자, 시술내용 검색..."
            class="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs outline-none focus:border-emerald-500 focus:bg-white"
          />
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <button
            v-for="f in [
              { id: 'all_valid', label: '전체 유효예약' },
              { id: 'completed_only', label: '시술완료(V)만' },
              { id: 'unentered', label: '정산 미입력건' },
            ]"
            :key="f.id"
            type="button"
            class="rounded-full px-3 py-1 text-xs font-semibold transition"
            :class="
              ledgerFilter === f.id
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            "
            @click="ledgerFilter = f.id as LedgerFilter"
          >
            {{ f.label }}
          </button>
        </div>
      </div>

      <!-- 운영 대장 테이블 -->
      <div class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div class="overflow-x-auto">
          <table class="w-full min-w-[1260px] border-collapse text-left text-xs">
            <thead>
              <tr class="border-b border-slate-200 bg-slate-100 text-[11px] font-bold text-slate-700">
                <th rowspan="2" class="w-16 border-r border-slate-200 px-2 py-2 text-center">일자</th>
                <th rowspan="2" class="w-14 border-r border-slate-200 px-1.5 py-2 text-center">시간</th>
                <th colspan="4" class="border-r border-b border-slate-200 bg-slate-100 px-2 py-1.5 text-center">
                  방문자 정보 (예약 자동 연동)
                </th>
                <th colspan="5" class="border-r border-b border-slate-200 bg-orange-50 px-2 py-1.5 text-center text-orange-950">
                  시술 · 결제 내역
                </th>
                <th
                  :colspan="consumableItems.filter((i) => i.group !== '아티셀').length"
                  class="border-r border-b border-slate-200 bg-sky-50 px-2 py-1.5 text-center text-sky-950"
                >
                  소모품 사용
                </th>
                <th
                  v-if="consumableItems.some((i) => i.group === '아티셀')"
                  :colspan="consumableItems.filter((i) => i.group === '아티셀').length"
                  class="border-b border-slate-200 bg-rose-50 px-2 py-1.5 text-center text-rose-950"
                >
                  아티셀
                </th>
              </tr>
              <tr class="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600">
                <th class="w-20 border-r border-slate-200 px-2 py-2">성명</th>
                <th class="w-18 border-r border-slate-200 px-2 py-2">소개자</th>
                <th class="w-18 border-r border-slate-200 px-2 py-2">상담자</th>
                <th class="w-36 border-r border-slate-200 px-2 py-2">참고사항</th>
                <th class="w-12 border-r border-slate-200 bg-orange-50/40 px-1.5 py-2 text-center">회차</th>
                <th class="w-12 border-r border-slate-200 bg-orange-50/40 px-1.5 py-2 text-center">단계</th>
                <th class="min-w-[180px] border-r border-slate-200 bg-orange-50/40 px-2 py-2">시술 내용</th>
                <th class="w-28 border-r border-slate-200 bg-orange-50/40 px-2 py-2 text-right">시술 금액</th>
                <th class="w-18 border-r border-slate-200 bg-orange-50/40 px-2 py-2 text-center">IV시술자</th>
                <th
                  v-for="item in consumableItems"
                  :key="item.key"
                  class="w-15 border-r border-slate-200 px-1 py-2 text-center last:border-r-0"
                  :class="item.group === '아티셀' ? 'bg-rose-50/40' : 'bg-sky-50/40'"
                >
                  {{ item.label }}
                </th>
              </tr>
            </thead>

            <tbody class="divide-y divide-slate-100">
              <tr v-if="filteredLedgerRows.length === 0">
                <td :colspan="11 + consumableItems.length" class="py-14 text-center text-slate-400">
                  선택한 월에 해당하는 방문 내역이 없습니다. (예약 보드에 등록된 예약이 자동으로 표시됩니다)
                </td>
              </tr>

              <tr
                v-for="(res, idx) in filteredLedgerRows"
                :key="res.id"
                class="cursor-pointer transition hover:bg-indigo-50/40"
                @click="openSettleModal(res)"
              >
                <td
                  class="border-r border-slate-200 px-2 py-2 text-center font-semibold"
                  :class="
                    idx === 0 || filteredLedgerRows[idx - 1].reservation_date !== res.reservation_date
                      ? 'bg-emerald-50/80 text-emerald-950'
                      : 'text-slate-300'
                  "
                >
                  {{
                    idx === 0 || filteredLedgerRows[idx - 1].reservation_date !== res.reservation_date
                      ? `${formatShortDate(res.reservation_date)}(${getKoreanWeekday(res.reservation_date)})`
                      : formatShortDate(res.reservation_date)
                  }}
                </td>
                <td class="border-r border-slate-200 px-1.5 py-2 text-center font-mono text-slate-600">
                  {{ res.time_slot }}
                </td>
                <td
                  class="border-r border-slate-200 px-2 py-2 font-bold text-slate-900"
                  :class="res.highlight_type === 'royal' ? 'bg-sky-50/80' : ''"
                >
                  <div class="flex items-center justify-between gap-1">
                    <span>{{ res.patient_name }}</span>
                    <CheckCircle2
                      v-if="res.treatment_status === 'completed'"
                      class="h-3 w-3 shrink-0 text-sky-600"
                      title="시술완료"
                    />
                  </div>
                </td>
                <td class="border-r border-slate-200 px-2 py-2 text-slate-600">
                  {{ res.referrer || '-' }}
                </td>
                <td class="border-r border-slate-200 px-2 py-2 text-slate-700">
                  {{ store.getSettlement(res.id)?.counselor || '-' }}
                </td>
                <td class="border-r border-slate-200 px-2 py-2 text-[11px] text-slate-600">
                  <span v-if="res.notes" class="mr-1 text-rose-600 font-medium">{{ res.notes }}</span>
                  <span
                    v-if="res.payment_note"
                    class="rounded px-1 py-0.5"
                    :class="res.is_prepaid ? 'bg-yellow-200/80 font-semibold text-amber-950' : ''"
                  >
                    {{ res.payment_note }}
                  </span>
                </td>
                <td class="border-r border-slate-200 px-1.5 py-2 text-center text-slate-600">
                  {{ store.getSettlement(res.id)?.session_info || '' }}
                </td>
                <td class="border-r border-slate-200 px-1.5 py-2 text-center text-slate-600">
                  {{ store.getSettlement(res.id)?.stage_info || '' }}
                </td>
                <td class="border-r border-slate-200 px-2 py-2 text-slate-800">
                  <template v-for="(part, pIdx) in splitTreatmentParts(res.treatment)" :key="pIdx">
                    <span :class="part.isCorecell ? 'font-bold text-rose-600' : ''">
                      {{ part.text }}
                    </span>
                  </template>
                </td>
                <td class="border-r border-slate-200 px-2 py-2 text-right font-mono font-bold">
                  <span v-if="(store.getSettlement(res.id)?.amount || 0) > 0" class="text-slate-900">
                    ₩{{ Number(store.getSettlement(res.id)?.amount).toLocaleString() }}
                  </span>
                  <span v-else-if="store.getSettlement(res.id) || res.is_prepaid" class="text-slate-400">
                    ₩ -
                  </span>
                  <span v-else class="text-[10px] font-normal text-indigo-500">+ 금액입력</span>
                </td>
                <td class="border-r border-slate-200 px-2 py-2 text-center text-slate-600">
                  {{ store.getSettlement(res.id)?.iv_practitioner || '' }}
                </td>
                <td
                  v-for="item in consumableItems"
                  :key="item.key"
                  class="border-r border-slate-200 px-1 py-2 text-center font-mono font-bold last:border-r-0"
                  :class="
                    (store.getSettlement(res.id)?.consumables?.[item.key] || 0) > 0
                      ? 'bg-indigo-50/70 text-indigo-800'
                      : 'text-slate-300'
                  "
                >
                  {{ store.getSettlement(res.id)?.consumables?.[item.key] || '' }}
                </td>
              </tr>
            </tbody>

            <!-- 하단 월 합계 행 (기존 시트 합계 행과 동일) -->
            <tfoot v-if="filteredLedgerRows.length > 0">
              <tr class="border-t-2 border-slate-300 bg-amber-50/90 text-xs font-extrabold text-slate-900">
                <td colspan="9" class="border-r border-slate-200 px-4 py-3 text-center">
                  합 계 ({{ filteredLedgerRows.length }}건)
                </td>
                <td class="border-r border-slate-200 px-2 py-3 text-right font-mono text-emerald-800">
                  ₩{{ ledgerTotals.totalAmount.toLocaleString() }}
                </td>
                <td class="border-r border-slate-200 px-2 py-3" />
                <td
                  v-for="item in consumableItems"
                  :key="item.key"
                  class="border-r border-slate-200 px-1 py-3 text-center font-mono text-indigo-900 last:border-r-0"
                >
                  {{ ledgerTotals.consumableSums[item.key] || 0 }}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </template>

    <!-- ================================================================ -->
    <!-- 서브탭 2: 월별 소모품 재고 대장 (_재고 시트 100% 자동 연동!) -->
    <!-- ================================================================ -->
    <template v-else>
      <!-- 당월 입고/조정 등록 이력 -->
      <div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-bold text-slate-900">
              {{ selectedMonth }} 소모품 입고 · 기초재고 · 조정 내역 ({{ monthRestockLogs.length }}건)
            </h3>
            <p class="text-xs text-slate-500">
              <strong>사용 수량</strong>은 운영 대장(예약별 소모품 사용)에서 일자별로 자동 합산되므로, <strong>입고 또는 기초재고</strong>만 등록하시면 됩니다.
            </p>
          </div>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            @click="openNewRestock"
          >
            <Plus class="h-3.5 w-3.5" />
            입고 / 조정 추가
          </button>
        </div>

        <div v-if="monthRestockLogs.length > 0" class="mt-3 flex flex-wrap gap-2">
          <div
            v-for="r in monthRestockLogs"
            :key="r.id"
            class="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
          >
            <span class="font-mono font-bold text-slate-800">{{ r.restock_date }}</span>
            <span class="text-indigo-700 font-semibold">
              {{
                consumableItems
                  .filter((i) => r.quantities?.[i.key])
                  .map((i) => `${i.label} ${r.quantities[i.key] > 0 ? '+' : ''}${r.quantities[i.key]}`)
                  .join(', ')
              }}
            </span>
            <span v-if="r.note" class="text-slate-500">({{ r.note }})</span>
            <button
              type="button"
              class="rounded p-1 text-slate-400 hover:bg-white hover:text-slate-700"
              @click="openEditRestock(r)"
            >
              <Pencil class="h-3 w-3" />
            </button>
            <button
              type="button"
              class="rounded p-1 text-slate-400 hover:bg-white hover:text-rose-600"
              @click="handleDeleteRestock(r)"
            >
              <Trash2 class="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>

      <!-- 일자별 입고 / 사용 / 보유 테이블 -->
      <div class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div class="overflow-x-auto">
          <table class="w-full min-w-[1320px] border-collapse text-center text-[11px]">
            <thead>
              <tr class="border-b border-slate-200 bg-slate-100 font-bold text-slate-700">
                <th rowspan="2" class="w-10 border-r border-slate-200 px-1 py-2">요일</th>
                <th rowspan="2" class="w-20 border-r border-slate-200 px-2 py-2">구분</th>
                <th
                  v-for="item in consumableItems"
                  :key="item.key"
                  colspan="3"
                  class="border-r border-b border-slate-200 px-1 py-1.5"
                  :class="item.group === '아티셀' ? 'bg-rose-50 text-rose-950' : 'bg-sky-50 text-sky-950'"
                >
                  {{ item.stockLabel || item.label }}
                </th>
                <th rowspan="2" class="min-w-[160px] px-2 py-2 text-left">기타 (입고/비고)</th>
              </tr>
              <tr class="border-b border-slate-200 bg-slate-50 text-[10px] font-bold text-slate-500">
                <template v-for="item in consumableItems" :key="`${item.key}-sub`">
                  <th class="w-10 border-r border-slate-200 py-1">입고</th>
                  <th class="w-10 border-r border-slate-200 py-1">사용</th>
                  <th class="w-11 border-r border-slate-200 bg-emerald-50/70 py-1 text-emerald-900">보유</th>
                </template>
              </tr>
            </thead>

            <tbody class="divide-y divide-slate-100">
              <!-- 전월 이월 행 -->
              <tr class="bg-slate-50 font-bold text-slate-700">
                <td class="border-r border-slate-200 py-2">-</td>
                <td class="border-r border-slate-200 py-2">전월 이월</td>
                <template v-for="item in consumableItems" :key="`${item.key}-carry`">
                  <td class="border-r border-slate-200 py-2 text-slate-300">-</td>
                  <td class="border-r border-slate-200 py-2 text-slate-300">-</td>
                  <td class="border-r border-slate-200 bg-emerald-50/80 py-2 font-mono text-emerald-900">
                    {{ carryOverStockByKey[item.key] || 0 }}
                  </td>
                </template>
                <td class="px-2 py-2 text-left text-slate-400">전월 말일 기준 자동 이월</td>
              </tr>

              <!-- 1일 ~ 말일 행 -->
              <tr
                v-for="row in dailyInventoryRows"
                :key="row.date"
                :class="row.isSun ? 'bg-slate-100/70 text-slate-400' : 'hover:bg-slate-50'"
              >
                <td
                  class="border-r border-slate-200 py-1.5 font-bold"
                  :class="row.isSun ? 'text-rose-500' : row.isSat ? 'text-sky-600' : 'text-slate-600'"
                >
                  {{ row.weekday }}
                </td>
                <td
                  class="border-r border-slate-200 py-1.5 font-semibold"
                  :class="row.isSun ? 'text-rose-500' : row.isSat ? 'text-sky-600' : 'text-slate-800'"
                >
                  {{ parseInt(selectedMonth.split('-')[1], 10) }}월 {{ row.dayNum }}일
                </td>
                <template v-for="item in consumableItems" :key="`${row.date}-${item.key}`">
                  <td class="border-r border-slate-200 py-1.5 font-mono font-bold text-indigo-700">
                    {{ row.incoming[item.key] || '' }}
                  </td>
                  <td class="border-r border-slate-200 py-1.5 font-mono font-bold text-rose-600">
                    {{ row.used[item.key] || '' }}
                  </td>
                  <td class="border-r border-slate-200 bg-emerald-50/60 py-1.5 font-mono font-semibold text-emerald-950">
                    {{ row.onHand[item.key] ?? 0 }}
                  </td>
                </template>
                <td class="px-2 py-1.5 text-left text-slate-600">{{ row.notes }}</td>
              </tr>
            </tbody>

            <tfoot>
              <tr class="border-t-2 border-slate-300 bg-slate-900 text-[11px] font-extrabold text-white">
                <td colspan="2" class="border-r border-slate-700 py-2.5">합 계</td>
                <template v-for="item in consumableItems" :key="`${item.key}-tot`">
                  <td class="border-r border-slate-700 bg-slate-800 py-2.5 font-mono text-indigo-200">
                    {{ inventoryMonthSummary.totalIncoming[item.key] || 0 }}
                  </td>
                  <td class="border-r border-slate-700 bg-slate-800 py-2.5 font-mono text-rose-200">
                    {{ inventoryMonthSummary.totalUsed[item.key] || 0 }}
                  </td>
                  <td class="border-r border-slate-700 bg-slate-950 py-2.5 font-mono text-emerald-300">
                    {{ inventoryMonthSummary.endingOnHand[item.key] || 0 }}
                  </td>
                </template>
                <td class="bg-slate-800 px-2 py-2.5 text-left text-[10px] font-normal text-slate-300">
                  입고 합계 / 사용 합계 / 월말 보유량
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </template>

    <!-- ================================================================ -->
    <!-- 모달 1: 정산 · 소모품 빠른 입력 모달 -->
    <!-- ================================================================ -->
    <Teleport to="body">
      <div
        v-if="settleModalOpen && targetReservation"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        @mousedown.self="settleModalOpen = false"
      >
        <div class="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <div class="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4">
            <div>
              <h3 class="text-base font-bold text-slate-900">
                {{ targetReservation.patient_name }}님 — 시술 금액 · 소모품 입력
              </h3>
              <p class="mt-0.5 text-xs text-slate-500">
                {{ targetReservation.reservation_date }} ({{ getKoreanWeekday(targetReservation.reservation_date) }})
                {{ targetReservation.time_slot }} · {{ targetReservation.treatment || '시술내용 미기재' }}
              </p>
            </div>
            <button
              type="button"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-200"
              @click="settleModalOpen = false"
            >
              <X class="h-5 w-5" />
            </button>
          </div>

          <form class="flex-1 space-y-4 overflow-y-auto p-5 text-xs" @submit.prevent="handleSaveSettlement">
            <!-- 기존 예약 정보 요약 (중복 입력 불필요 안내) -->
            <div class="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              <div><strong>소개자(예약자):</strong> {{ targetReservation.referrer || '-' }}</div>
              <div v-if="targetReservation.notes || targetReservation.payment_note" class="mt-0.5">
                <strong>참고 / 결제비고:</strong>
                {{ [targetReservation.notes, targetReservation.payment_note].filter(Boolean).join(' · ') }}
              </div>
            </div>

            <div class="grid grid-cols-2 gap-3 sm:grid-cols-12">
              <div class="col-span-2 sm:col-span-6">
                <label class="mb-1 flex items-center justify-between font-semibold text-slate-700">
                  <span>시술 금액 (원)</span>
                  <span class="font-mono font-bold text-emerald-700">
                    ₩{{ (Number(settleForm.amount) || 0).toLocaleString() }}
                  </span>
                </label>
                <input
                  v-model.number="settleForm.amount"
                  type="number"
                  min="0"
                  step="1000"
                  class="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-indigo-500"
                />
                <div class="mt-1.5 flex flex-wrap gap-1">
                  <button
                    v-for="add in [
                      { label: '+100만', val: 1000000 },
                      { label: '+50만', val: 500000 },
                      { label: '+10만', val: 100000 },
                      { label: '+5만', val: 50000 },
                      { label: '+1만', val: 10000 },
                    ]"
                    :key="add.label"
                    type="button"
                    class="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                    @click="settleForm.amount = (Number(settleForm.amount) || 0) + add.val"
                  >
                    {{ add.label }}
                  </button>
                  <button
                    type="button"
                    class="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-200"
                    @click="settleForm.amount = 0"
                  >
                    0원(선결제)
                  </button>
                </div>
              </div>

              <div class="sm:col-span-3">
                <label class="mb-1 block font-semibold text-slate-700">상담자</label>
                <input
                  v-model="settleForm.counselor"
                  type="text"
                  placeholder="원장님, 센터장 등"
                  class="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-500"
                />
              </div>

              <div class="sm:col-span-3">
                <label class="mb-1 block font-semibold text-slate-700">IV시술자</label>
                <input
                  v-model="settleForm.iv_practitioner"
                  type="text"
                  placeholder="담당자"
                  class="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-500"
                />
              </div>

              <div class="sm:col-span-6">
                <label class="mb-1 block font-semibold text-slate-700">회차</label>
                <input
                  v-model="settleForm.session_info"
                  type="text"
                  placeholder="예: 2/6회차"
                  class="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-500"
                />
              </div>

              <div class="sm:col-span-6">
                <label class="mb-1 block font-semibold text-slate-700">단계</label>
                <input
                  v-model="settleForm.stage_info"
                  type="text"
                  placeholder="단계"
                  class="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div>
              <label class="mb-1.5 block font-semibold text-slate-700">소모품 사용 수량</label>
              <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <div
                  v-for="item in consumableItems"
                  :key="item.key"
                  class="flex items-center justify-between rounded-xl border px-3 py-2 transition"
                  :class="
                    (settleForm.consumables[item.key] || 0) > 0
                      ? 'border-indigo-500 bg-indigo-50/70 font-bold text-indigo-950'
                      : 'border-slate-200 bg-white text-slate-600'
                  "
                >
                  <button
                    type="button"
                    class="flex-1 truncate text-left"
                    @click="adjustSettleConsumable(item.key, 1)"
                  >
                    {{ item.label }}
                  </button>
                  <div class="ml-1 flex items-center gap-1">
                    <button
                      type="button"
                      class="rounded bg-slate-100 p-0.5 hover:bg-slate-200 disabled:opacity-30"
                      :disabled="!(settleForm.consumables[item.key] > 0)"
                      @click="adjustSettleConsumable(item.key, -1)"
                    >
                      <Minus class="h-3 w-3" />
                    </button>
                    <span class="w-4 text-center font-mono">
                      {{ settleForm.consumables[item.key] || 0 }}
                    </span>
                    <button
                      type="button"
                      class="rounded bg-indigo-100 p-0.5 text-indigo-700 hover:bg-indigo-200"
                      @click="adjustSettleConsumable(item.key, 1)"
                    >
                      <Plus class="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <label class="flex cursor-pointer items-center gap-2 rounded-xl border border-sky-200 bg-sky-50/60 px-3.5 py-2.5 font-semibold text-sky-900">
              <input
                v-model="markCompletedOnSave"
                type="checkbox"
                class="h-4 w-4 rounded border-sky-400 text-sky-600"
              />
              <span>저장 시 예약 보드의 시술여부도 함께 [시술완료(V)]로 체크</span>
            </label>

            <div class="flex justify-end gap-2 pt-2">
              <button
                type="button"
                class="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                @click="settleModalOpen = false"
              >
                취소
              </button>
              <button
                type="submit"
                :disabled="savingSettle"
                class="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {{ savingSettle ? '저장 중...' : '정산 내역 저장' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>

    <!-- ================================================================ -->
    <!-- 모달 2: 소모품 입고 / 기초재고 / 재고조정 모달 -->
    <!-- ================================================================ -->
    <Teleport to="body">
      <div
        v-if="restockModalOpen"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        @mousedown.self="restockModalOpen = false"
      >
        <div class="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <div class="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4">
            <h3 class="text-base font-bold text-slate-900">
              {{ editingRestock ? '입고 / 재고조정 수정' : '소모품 입고 / 기초재고 등록' }}
            </h3>
            <button
              type="button"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-200"
              @click="restockModalOpen = false"
            >
              <X class="h-5 w-5" />
            </button>
          </div>

          <form class="flex-1 space-y-4 overflow-y-auto p-5 text-xs" @submit.prevent="handleSaveRestock">
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label class="mb-1 block font-semibold text-slate-700">입고 / 기준 일자 *</label>
                <input
                  v-model="restockDate"
                  type="date"
                  required
                  class="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label class="mb-1 block font-semibold text-slate-700">기타 비고</label>
                <input
                  v-model="restockNote"
                  type="text"
                  placeholder="예: 초기 기초재고, PRP 50개 입고"
                  class="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div class="rounded-xl bg-slate-50 p-3 text-[11px] text-slate-600">
              입고 및 최초 기초재고는 <strong>양수(+)</strong>로, 외부 반출/폐기 차감 조정은 <strong>음수(-)</strong>로 입력하세요.
            </div>

            <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <div
                v-for="item in consumableItems"
                :key="item.key"
                class="rounded-xl border border-slate-200 p-2.5"
              >
                <label class="mb-1 block truncate font-semibold text-slate-700">
                  {{ item.stockLabel || item.label }}
                </label>
                <input
                  v-model.number="restockQuantities[item.key]"
                  type="number"
                  class="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-sm outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div class="flex justify-end gap-2 pt-2">
              <button
                type="button"
                class="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                @click="restockModalOpen = false"
              >
                취소
              </button>
              <button
                type="submit"
                :disabled="savingRestock"
                class="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {{ savingRestock ? '저장 중...' : '저장' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>
  </div>
</template>
