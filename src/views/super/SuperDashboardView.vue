<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { LayoutDashboard, ExternalLink, RefreshCw, Building2, HardDrive } from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import type { HospitalMonthlyStat, SuperDbOverview } from '@/types'

const auth = useAuthStore()
const toast = useToastStore()

const now = new Date()
const selectedMonth = ref(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`)
const stats = ref<HospitalMonthlyStat[]>([])
const dbOverview = ref<SuperDbOverview | null>(null)
const loading = ref(false)

async function loadStats() {
  loading.value = true
  try {
    const [monthly, overview] = await Promise.all([
      auth.fetchMonthlyHospitalStats(selectedMonth.value),
      auth.fetchSuperDbOverview(),
    ])
    stats.value = monthly
    dbOverview.value = overview
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '대시보드 데이터를 불러오지 못했습니다.')
  } finally {
    loading.value = false
  }
}

watch(selectedMonth, () => {
  loadStats()
})

onMounted(() => {
  loadStats()
})

const totals = computed(() => {
  return stats.value.reduce(
    (acc, row) => {
      acc.total += Number(row.total_count) || 0
      acc.confirmed += Number(row.confirmed_count) || 0
      acc.completed += Number(row.completed_count) || 0
      acc.cancelled += Number(row.cancelled_count) || 0
      return acc
    },
    { total: 0, confirmed: 0, completed: 0, cancelled: 0 },
  )
})

const maxHospitalTotal = computed(() =>
  Math.max(1, ...stats.value.map((s) => Number(s.total_count) || 0)),
)

const usagePercent = computed(() => Math.min(100, Number(dbOverview.value?.usage_percent || 0)))
const usageBarClass = computed(() => {
  if (usagePercent.value >= 85) return 'bg-rose-600'
  if (usagePercent.value >= 70) return 'bg-amber-500'
  return 'bg-emerald-600'
})
</script>

<template>
  <div class="space-y-5">
    <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
      <div>
        <h1 class="flex items-center gap-2 text-lg font-bold text-slate-900">
          <LayoutDashboard class="h-5 w-5 text-purple-600" />
          월별 병원 예약 현황 대시보드
        </h1>
        <p class="mt-0.5 text-xs text-slate-500">
          선택한 월 기준으로 등록된 모든 병원의 예약·확정·시술완료 건수와 전체 DB 용량을 확인합니다.
        </p>
      </div>

      <div class="flex items-center gap-2">
        <input
          v-model="selectedMonth"
          type="month"
          class="rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium outline-none focus:border-purple-500"
        />
        <button
          type="button"
          :disabled="loading"
          class="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          @click="loadStats"
        >
          <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': loading }" />
          새로고침
        </button>
      </div>
    </div>

    <!-- 전체 DB 사용 용량 모니터링 카드 (무료 500MB 기준) -->
    <div
      v-if="dbOverview"
      class="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
    >
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2.5">
          <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
            <HardDrive class="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 class="text-sm font-bold text-slate-900">Supabase DB 사용 용량 (무료 플랜 500MB 기준)</h2>
            <p class="text-xs text-slate-500">
              전체 고객 <strong>{{ Number(dbOverview.total_patients).toLocaleString() }}명</strong> ·
              전체 예약 <strong>{{ Number(dbOverview.total_reservations).toLocaleString() }}건</strong> ·
              변경 로그 <strong>{{ Number(dbOverview.total_logs).toLocaleString() }}건</strong>
            </p>
          </div>
        </div>

        <div class="text-right">
          <div class="text-base font-extrabold text-slate-900">
            {{ dbOverview.db_size_pretty }}
            <span class="text-xs font-medium text-slate-400">/ 500 MB</span>
          </div>
          <div
            class="text-xs font-bold"
            :class="
              usagePercent >= 85
                ? 'text-rose-600'
                : usagePercent >= 70
                  ? 'text-amber-600'
                  : 'text-emerald-700'
            "
          >
            {{ usagePercent }}% 사용 중
          </div>
        </div>
      </div>

      <div class="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          class="h-full rounded-full transition-all duration-300"
          :class="usageBarClass"
          :style="{ width: `${Math.max(2, usagePercent)}%` }"
        />
      </div>
    </div>

    <!-- 전체 요약 카드 -->
    <div class="grid grid-cols-2 gap-3 sm:grid-cols-5">
      <div class="rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-2xs">
        <div class="text-xs font-medium text-slate-500">등록 병원 수</div>
        <div class="mt-1 text-2xl font-bold text-slate-900">{{ stats.length }}</div>
      </div>
      <div class="rounded-xl border border-purple-200 bg-purple-50/50 px-4 py-3.5 shadow-2xs">
        <div class="text-xs font-semibold text-purple-700">{{ selectedMonth }} 총 예약</div>
        <div class="mt-1 text-2xl font-bold text-purple-900">{{ totals.total }}</div>
      </div>
      <div class="rounded-xl border border-emerald-200 bg-emerald-50/50 px-4 py-3.5 shadow-2xs">
        <div class="text-xs font-semibold text-emerald-700">예약 확정</div>
        <div class="mt-1 text-2xl font-bold text-emerald-800">{{ totals.confirmed }}</div>
      </div>
      <div class="rounded-xl border border-sky-200 bg-sky-50/50 px-4 py-3.5 shadow-2xs">
        <div class="text-xs font-semibold text-sky-700">시술 완료</div>
        <div class="mt-1 text-2xl font-bold text-sky-800">{{ totals.completed }}</div>
      </div>
      <div class="col-span-2 rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-2xs sm:col-span-1">
        <div class="text-xs font-medium text-slate-500">취소</div>
        <div class="mt-1 text-2xl font-bold text-rose-600">{{ totals.cancelled }}</div>
      </div>
    </div>

    <!-- 병원별 테이블 -->
    <div class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
      <div class="border-b border-slate-200 bg-slate-50 px-5 py-3.5">
        <h2 class="flex items-center gap-1.5 text-sm font-bold text-slate-800">
          <Building2 class="h-4 w-4 text-purple-600" />
          병원별 {{ selectedMonth }} 예약 건수
        </h2>
      </div>

      <div class="overflow-x-auto">
        <table class="w-full border-collapse text-left text-xs">
          <thead>
            <tr class="border-b border-slate-200 bg-slate-50/70 font-bold text-slate-600">
              <th class="px-5 py-3">병원명</th>
              <th class="px-4 py-3">병원 아이디(URL)</th>
              <th class="px-4 py-3 text-center">상태</th>
              <th class="min-w-[200px] px-4 py-3">유효 예약 건수</th>
              <th class="px-4 py-3 text-center">예약확정</th>
              <th class="px-4 py-3 text-center">시술완료</th>
              <th class="px-4 py-3 text-center">취소</th>
              <th class="px-4 py-3 text-right">예약 보드</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-if="stats.length === 0">
              <td colspan="8" class="py-12 text-center text-slate-400">
                등록된 병원이 없습니다.
              </td>
            </tr>
            <tr v-for="row in stats" :key="row.hospital_id" class="hover:bg-slate-50">
              <td class="px-5 py-3.5 font-bold text-slate-900">{{ row.hospital_name }}</td>
              <td class="px-4 py-3.5 font-mono text-slate-600">/{{ row.slug }}/</td>
              <td class="px-4 py-3.5 text-center">
                <span
                  class="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                  :class="row.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'"
                >
                  {{ row.is_active ? '운영중' : '중지' }}
                </span>
              </td>
              <td class="px-4 py-3.5">
                <div class="flex items-center gap-2.5">
                  <span class="w-10 font-bold text-slate-900">{{ row.total_count }}건</span>
                  <div class="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <div
                      class="h-full rounded-full bg-purple-600 transition-all"
                      :style="{ width: `${Math.round(((Number(row.total_count) || 0) / maxHospitalTotal) * 100)}%` }"
                    />
                  </div>
                </div>
              </td>
              <td class="px-4 py-3.5 text-center font-semibold text-emerald-700">
                {{ row.confirmed_count }}건
              </td>
              <td class="px-4 py-3.5 text-center font-semibold text-sky-700">
                {{ row.completed_count }}건
              </td>
              <td class="px-4 py-3.5 text-center font-semibold text-rose-600">
                {{ row.cancelled_count }}건
              </td>
              <td class="px-4 py-3.5 text-right">
                <RouterLink
                  :to="`/${row.slug}`"
                  class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <span>열기</span>
                  <ExternalLink class="h-3 w-3" />
                </RouterLink>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
