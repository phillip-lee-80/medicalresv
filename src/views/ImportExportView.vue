<script setup lang="ts">
import { computed, ref } from 'vue'
import * as XLSX from 'xlsx'
import {
  Upload,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Sparkles,
} from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { useReservationStore } from '@/stores/reservations'
import { useToastStore } from '@/stores/toast'
import { parseClinicWorkbook, type WorkbookParseResult } from '@/utils/sheetImporter'
import { exportReservationsToExcel } from '@/utils/sheetExporter'

const auth = useAuthStore()
const store = useReservationStore()
const toast = useToastStore()

const parsing = ref(false)
const importing = ref(false)
const dragActive = ref(false)
const fileName = ref('')
const parseResult = ref<WorkbookParseResult | null>(null)
const skipDuplicates = ref(true)
const importDoneSummary = ref<{
  insertedReservations: number
  skippedDuplicates: number
  insertedNotices: number
  newPatients: number
} | null>(null)

// 엑셀 내보내기 월 선택
const now = new Date()
const exportMonth = ref(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`)

const selectedSheetNames = computed(() => {
  if (!parseResult.value) return new Set<string>()
  return new Set(parseResult.value.summaries.filter((s) => s.selected).map((s) => s.sheetName))
})

const selectedReservations = computed(() => {
  if (!parseResult.value) return []
  return parseResult.value.reservations.filter((r) => selectedSheetNames.value.has(r.sheetName))
})

const selectedNotices = computed(() => {
  if (!parseResult.value) return []
  return parseResult.value.notices.filter((n) => selectedSheetNames.value.has(n.sheetName))
})

const duplicateCount = computed(
  () => selectedReservations.value.filter((r) => r.isDuplicate).length,
)

async function processFile(file: File) {
  parsing.value = true
  importDoneSummary.value = null
  fileName.value = file.name
  try {
    const result = await parseClinicWorkbook(file, store.reservations)
    parseResult.value = result
    const totalRes = result.reservations.length
    if (totalRes === 0) {
      toast.warning('인식된 예약 데이터가 없습니다. 시트 헤더(고객명/시술내용)를 확인해주세요.')
    } else {
      toast.success(`총 ${result.summaries.length}개 탭에서 ${totalRes}건의 예약을 분석했습니다.`)
    }
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '파일 분석 중 오류가 발생했습니다.')
  } finally {
    parsing.value = false
  }
}

function handleFileInput(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) processFile(file)
  input.value = ''
}

function handleDrop(event: DragEvent) {
  dragActive.value = false
  const file = event.dataTransfer?.files?.[0]
  if (file) processFile(file)
}

async function handleRunImport() {
  if (!parseResult.value || selectedReservations.value.length === 0) return
  importing.value = true
  try {
    const summary = await store.importBatch(
      selectedReservations.value,
      selectedNotices.value,
      skipDuplicates.value,
    )
    importDoneSummary.value = summary
    toast.success(
      `가져오기 완료! 예약 ${summary.insertedReservations}건, 신규 고객 ${summary.newPatients}명, 공지 ${summary.insertedNotices}건 반영`,
    )
    // 중복 표시 갱신
    parseResult.value.reservations.forEach((r) => {
      if (selectedSheetNames.value.has(r.sheetName)) r.isDuplicate = true
    })
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '데이터 가져오기에 실패했습니다.')
  } finally {
    importing.value = false
  }
}

function handleExportMonth() {
  const list = store.reservations.filter((r) => r.reservation_date.startsWith(exportMonth.value))
  if (list.length === 0) {
    toast.info(`${exportMonth.value}에 등록된 예약이 없습니다.`)
    return
  }
  exportReservationsToExcel(list, exportMonth.value)
  toast.success(`${exportMonth.value} 예약 ${list.length}건을 엑셀로 저장했습니다.`)
}

function handleExportAll() {
  if (store.reservations.length === 0) {
    toast.info('내보낼 예약이 없습니다.')
    return
  }
  exportReservationsToExcel(store.reservations, '전체')
  toast.success(`전체 예약 ${store.reservations.length}건을 엑셀로 저장했습니다.`)
}

// 테스트용 샘플 시트(.xlsx) 다운로드 (실제 병원 시트와 동일한 구조)
function downloadSampleTemplate() {
  const rows = [
    ['', '봄드림_항노화센터 방문예약 LIST'],
    ['', '예약시트 작성시 주의사항'],
    ['', '1. 예약가능 시간 : 월~토 오전 09:30~11:30 / 14:00~17:00'],
    ['', '', '', '', '고객 정보', '', '', '', '', '', '', '', ''],
    [
      '',
      'Date',
      'Time',
      '예약자(소개자)',
      '고객명',
      '성별',
      '생년월일',
      '연락처',
      '참고사항',
      '비고(결제)',
      '시술내용',
      '예약확정',
      '시술여부',
    ],
    [
      '월',
      '12/14',
      '9:30',
      '센터장',
      '홍길동',
      '남',
      '',
      '010-1111-2222',
      '로얄',
      '선결제',
      '유포톤+PRP IV+고압산소',
      'V',
      'V',
    ],
    [
      '',
      '',
      '10:00',
      '실장님',
      '김영희',
      '여',
      '',
      '010-3333-4444',
      '골드(2/6회)',
      '12/1 선결제',
      '알리온 2/3회차 + PRP SKIN',
      'V',
      '',
    ],
    [
      '',
      '',
      '14:00',
      '',
      '오전진료만 합니다. (원내 실사)',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
    ],
  ]
  const ws = XLSX.utils.aoa_to_sheet(rows)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, '26.12월')
  XLSX.writeFile(wb, '봄드림_가져오기_테스트샘플.xlsx')
  toast.info('테스트용 샘플 시트를 다운로드했습니다. 바로 업로드해 테스트해보세요!')
}
</script>

<template>
  <div class="space-y-5">
    <!-- 상단: 가져오기 섹션 -->
    <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 class="flex items-center gap-2 text-lg font-bold text-slate-900">
            <FileSpreadsheet class="h-5 w-5 text-emerald-600" />
            기존 구글 시트 데이터 가져오기 (Import)
          </h1>
          <p class="mt-1 text-xs leading-relaxed text-slate-600">
            구글 스프레드시트 상단 메뉴에서 <strong>[파일 → 다운로드 → Microsoft Excel (.xlsx)]</strong>로 내려받은 파일을 올리면
            <br class="hidden sm:inline" />
            월별 탭(<code>26.2월</code>~<code>26.12월</code>)의 병합된 날짜·변동 열·숨긴 열·공지 배너·선결제·확정(V) 상태를 자동 분석해 DB로 옮깁니다.
          </p>
        </div>

        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          @click="downloadSampleTemplate"
        >
          <Sparkles class="h-3.5 w-3.5 text-amber-500" />
          테스트용 샘플(.xlsx) 받기
        </button>
      </div>

      <div
        v-if="!auth.canImportData"
        class="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600"
      >
        <Lock class="h-4 w-4 text-slate-400" />
        <span>데이터 일괄 가져오기는 <strong>관리자</strong> 또는 <strong>원무과</strong> 계정에서만 실행할 수 있습니다.</span>
      </div>

      <template v-else>
        <!-- 드래그 앤 드롭 업로더 -->
        <label
          class="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition"
          :class="
            dragActive
              ? 'border-emerald-500 bg-emerald-50'
              : 'border-slate-300 bg-slate-50/70 hover:border-emerald-400 hover:bg-emerald-50/40'
          "
          @dragover.prevent="dragActive = true"
          @dragleave.prevent="dragActive = false"
          @drop.prevent="handleDrop"
        >
          <Upload class="mb-2 h-8 w-8 text-emerald-600" />
          <div class="text-sm font-bold text-slate-800">
            {{ parsing ? '시트 구조를 분석하는 중...' : '엑셀(.xlsx) 또는 CSV 파일을 드래그하거나 클릭해 선택하세요' }}
          </div>
          <div class="mt-1 text-xs text-slate-500">
            {{ fileName ? `선택된 파일: ${fileName}` : '브라우저에서 안전하게 분석 후 미리보기를 확인하고 저장합니다.' }}
          </div>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            class="hidden"
            @change="handleFileInput"
          />
        </label>

        <!-- 완료 배너 -->
        <div
          v-if="importDoneSummary"
          class="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900"
        >
          <CheckCircle2 class="h-5 w-5 text-emerald-600" />
          <div>
            <strong>가져오기 완료!</strong>
            예약 <strong>{{ importDoneSummary.insertedReservations }}건</strong> 저장,
            신규 고객 <strong>{{ importDoneSummary.newPatients }}명</strong> 생성,
            일자 공지 <strong>{{ importDoneSummary.insertedNotices }}건</strong> 등록
            <span v-if="importDoneSummary.skippedDuplicates > 0">
              (중복 {{ importDoneSummary.skippedDuplicates }}건 건너뜀)
            </span>
          </div>
        </div>

        <!-- 파싱 결과: 탭 선택 & 미리보기 -->
        <div v-if="parseResult" class="mt-5 space-y-4">
          <div>
            <h2 class="mb-2 text-sm font-bold text-slate-800">1. 가져올 월별 시트 탭 선택</h2>
            <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              <label
                v-for="tab in parseResult.summaries"
                :key="tab.sheetName"
                class="flex cursor-pointer flex-col gap-1 rounded-xl border p-3 text-xs transition"
                :class="
                  tab.selected
                    ? 'border-emerald-500 bg-emerald-50/70'
                    : 'border-slate-200 bg-white opacity-75 hover:opacity-100'
                "
              >
                <div class="flex items-center justify-between">
                  <span class="font-bold text-slate-900">{{ tab.sheetName }}</span>
                  <input
                    v-model="tab.selected"
                    type="checkbox"
                    :disabled="tab.reservationCount === 0 && tab.noticeCount === 0"
                    class="h-4 w-4 rounded border-slate-300 text-emerald-600"
                  />
                </div>
                <div class="text-[11px] text-slate-600">
                  예약 <strong>{{ tab.reservationCount }}</strong>건 · 공지 {{ tab.noticeCount }}건
                </div>
                <div
                  v-if="tab.warnings.length > 0"
                  class="flex items-start gap-1 text-[10px] text-amber-700"
                >
                  <AlertTriangle class="mt-0.5 h-3 w-3 shrink-0" />
                  <span>{{ tab.warnings[0] }}</span>
                </div>
              </label>
            </div>
          </div>

          <!-- 실행 바 -->
          <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
            <div class="space-y-1 text-xs text-slate-700">
              <div>
                선택된 예약: <strong class="text-emerald-700">{{ selectedReservations.length }}건</strong>
                <span v-if="selectedNotices.length > 0">
                  · 공지 배너: <strong class="text-rose-700">{{ selectedNotices.length }}건</strong>
                </span>
                <span v-if="duplicateCount > 0" class="ml-1 text-amber-700">
                  (기존 DB와 중복 {{ duplicateCount }}건 감지됨)
                </span>
              </div>
              <label class="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600">
                <input
                  v-model="skipDuplicates"
                  type="checkbox"
                  class="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
                />
                <span>이미 등록된 예약(날짜+시간+고객명 동일)은 건너뛰기</span>
              </label>
            </div>

            <button
              type="button"
              :disabled="importing || (selectedReservations.length === 0 && selectedNotices.length === 0)"
              class="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50"
              @click="handleRunImport"
            >
              {{ importing ? 'DB에 저장하는 중...' : '선택한 데이터 DB로 가져오기' }}
            </button>
          </div>

          <!-- 미리보기 테이블 (최대 50건 표시) -->
          <div>
            <div class="mb-2 flex items-center justify-between">
              <h2 class="text-sm font-bold text-slate-800">
                2. 변환 결과 미리보기 (상위 {{ Math.min(selectedReservations.length, 50) }}건)
              </h2>
              <span class="text-xs text-slate-500">날짜·시간·확정(V)·선결제 자동 변환 확인</span>
            </div>

            <div class="max-h-96 overflow-auto rounded-xl border border-slate-200">
              <table class="w-full min-w-[960px] border-collapse text-left text-xs">
                <thead class="sticky top-0 bg-slate-100 text-[11px] font-bold text-slate-600">
                  <tr class="border-b border-slate-200">
                    <th class="px-2.5 py-2">탭</th>
                    <th class="px-2.5 py-2">날짜</th>
                    <th class="px-2 py-2">시간</th>
                    <th class="px-2.5 py-2">예약자</th>
                    <th class="px-2.5 py-2">고객명</th>
                    <th class="px-2 py-2">연락처</th>
                    <th class="px-2.5 py-2">참고/결제</th>
                    <th class="px-2.5 py-2">시술내용</th>
                    <th class="px-2 py-2 text-center">확정/시술</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  <tr
                    v-for="(r, idx) in selectedReservations.slice(0, 50)"
                    :key="`${r.sheetName}-${r.rowNumber}-${idx}`"
                    :class="r.isDuplicate ? 'bg-amber-50/50 text-slate-400' : 'bg-white'"
                  >
                    <td class="px-2.5 py-2 font-medium text-slate-500">{{ r.sheetName }}</td>
                    <td class="px-2.5 py-2 font-mono">{{ r.reservation_date }}</td>
                    <td class="px-2 py-2 font-mono">{{ r.time_slot }}</td>
                    <td class="px-2.5 py-2">{{ r.referrer || '-' }}</td>
                    <td class="px-2.5 py-2 font-bold text-slate-900">
                      {{ r.patient_name }}
                      <span
                        v-if="r.isDuplicate"
                        class="ml-1 rounded bg-amber-100 px-1 py-0.5 text-[10px] text-amber-800"
                      >
                        중복
                      </span>
                    </td>
                    <td class="px-2 py-2 font-mono text-[11px]">{{ r.phone || '-' }}</td>
                    <td class="px-2.5 py-2">
                      <span v-if="r.notes" class="mr-1 text-rose-600">{{ r.notes }}</span>
                      <span
                        v-if="r.payment_note"
                        class="rounded px-1 py-0.5"
                        :class="r.is_prepaid ? 'bg-yellow-200 text-amber-950' : 'text-slate-600'"
                      >
                        {{ r.payment_note }}
                      </span>
                    </td>
                    <td class="max-w-[260px] truncate px-2.5 py-2">{{ r.treatment }}</td>
                    <td class="px-2 py-2 text-center text-[11px] font-semibold">
                      {{ r.confirm_status === 'confirmed' ? 'V' : r.confirm_status === 'cancelled' ? '취소' : '-' }}
                      /
                      {{ r.treatment_status === 'completed' ? 'V' : r.treatment_status === 'cancelled' ? '취소' : '-' }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </template>
    </div>

    <!-- 하단: 엑셀 내보내기 (백업/보고용) -->
    <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
      <h2 class="flex items-center gap-2 text-base font-bold text-slate-900">
        <Download class="h-5 w-5 text-sky-600" />
        엑셀(.xlsx) 백업 내보내기
      </h2>
      <p class="mt-1 text-xs text-slate-500">
        기존 구글 시트와 동일한 13개 컬럼 양식으로 월별 또는 전체 예약을 엑셀 파일로 다운로드합니다.
      </p>

      <div class="mt-4 flex flex-wrap items-center gap-3">
        <input
          v-model="exportMonth"
          type="month"
          class="rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500"
        />
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700"
          @click="handleExportMonth"
        >
          <Download class="h-4 w-4" />
          선택 월 엑셀 다운로드
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          @click="handleExportAll"
        >
          전체 기간 엑셀 다운로드 ({{ store.reservations.length }}건)
        </button>
      </div>
    </div>
  </div>
</template>
