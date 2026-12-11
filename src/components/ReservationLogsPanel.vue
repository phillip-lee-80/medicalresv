<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { History, RefreshCw, Search, ArrowRight, Trash2 } from 'lucide-vue-next'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import { HIGHLIGHT_META, DEFAULT_CONSUMABLE_ITEMS, ROLE_META } from '@/constants/clinic'
import type { ReservationLog, ReservationLogAction, UserRole } from '@/types'

const props = defineProps<{
  hospitalId?: string | null
  showHospitalColumn?: boolean
}>()

const auth = useAuthStore()
const toast = useToastStore()

const logs = ref<ReservationLog[]>([])
const loading = ref(false)
const search = ref('')
const actionFilter = ref<'all' | ReservationLogAction>('all')
const selectedHospitalFilter = ref<string>('all')

const ACTION_META: Record<ReservationLogAction, { label: string; badgeClass: string }> = {
  create: { label: '신규 등록', badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  status_change: { label: '상태 변경', badgeClass: 'bg-sky-100 text-sky-800 border-sky-200' },
  update: { label: '내용 수정', badgeClass: 'bg-amber-100 text-amber-800 border-amber-200' },
  delete: { label: '예약 삭제', badgeClass: 'bg-rose-100 text-rose-800 border-rose-200' },
}

const FIELD_LABELS: Record<string, string> = {
  reservation_date: '예약날짜',
  time_slot: '예약시간',
  referrer: '예약자(소개)',
  patient_name: '고객명',
  gender: '성별',
  phone: '연락처',
  notes: '참고사항',
  payment_note: '비고(결제)',
  is_prepaid: '선결제 여부',
  treatment: '시술내용',
  highlight_type: '행 색상 구분',
  confirm_status: '예약확정',
  treatment_status: '시술여부',
  settlement_amount: '시술금액',
  consumables: '소모품사용',
  counselor: '상담자',
}

const CONSUMABLE_LABEL_MAP: Record<string, string> = Object.fromEntries(
  DEFAULT_CONSUMABLE_ITEMS.map((item) => [item.key, item.label]),
)

function formatFieldValue(field: string, val: unknown): string {
  if (val === null || val === undefined || val === '') return '(비어있음)'
  if (field === 'settlement_amount') {
    const num = Number(val) || 0
    return `${num.toLocaleString()}원`
  }
  if (field === 'consumables') {
    try {
      const obj = typeof val === 'string' ? JSON.parse(val) : val
      if (!obj || typeof obj !== 'object') return '(없음)'
      const parts = Object.entries(obj as Record<string, number>)
        .filter(([, q]) => Number(q) > 0)
        .map(([k, q]) => `${CONSUMABLE_LABEL_MAP[k] || k} ${q}`)
      return parts.length > 0 ? parts.join(', ') : '(없음)'
    } catch {
      return String(val)
    }
  }
  if (field === 'is_prepaid') return val ? '선결제' : '일반'
  if (field === 'confirm_status') {
    if (val === 'confirmed') return '확정(V)'
    if (val === 'cancelled') return '취소'
    return '대기'
  }
  if (field === 'treatment_status') {
    if (val === 'completed') return '시술완료(V)'
    if (val === 'cancelled') return '취소'
    return '미시술'
  }
  if (field === 'highlight_type' && typeof val === 'string' && val in HIGHLIGHT_META) {
    return HIGHLIGHT_META[val as keyof typeof HIGHLIGHT_META].label.split(' ')[0]
  }
  return String(val)
}

function formatTimestamp(iso: string): string {
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return iso
  const y = dt.getFullYear()
  const m = String(dt.getMonth() + 1).padStart(2, '0')
  const d = String(dt.getDate()).padStart(2, '0')
  const hh = String(dt.getHours()).padStart(2, '0')
  const mm = String(dt.getMinutes()).padStart(2, '0')
  const ss = String(dt.getSeconds()).padStart(2, '0')
  return `${y}-${m}-${d} ${hh}:${mm}:${ss}`
}

const hospitalNameMap = computed(() => {
  const map = new Map<string, string>()
  for (const h of auth.hospitals) {
    map.set(h.id, h.name)
  }
  return map
})

async function fetchLogs() {
  if (!supabase) return
  loading.value = true
  try {
    let query = supabase
      .from('reservation_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1000)

    const targetHospital =
      props.hospitalId ||
      (selectedHospitalFilter.value !== 'all' ? selectedHospitalFilter.value : null)

    if (targetHospital) {
      query = query.eq('hospital_id', targetHospital)
    }

    const { data, error } = await query
    if (error) throw error
    logs.value = (data || []) as ReservationLog[]
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '변경 히스토리를 불러오지 못했습니다.')
  } finally {
    loading.value = false
  }
}

watch(
  () => [props.hospitalId, selectedHospitalFilter.value],
  () => {
    fetchLogs()
  },
)

onMounted(() => {
  if (props.showHospitalColumn && auth.hospitals.length === 0) {
    auth.fetchAllHospitals()
  }
  fetchLogs()
})

const filteredLogs = computed(() => {
  const q = search.value.trim().toLowerCase()
  return logs.value.filter((log) => {
    if (actionFilter.value !== 'all' && log.action !== actionFilter.value) return false
    if (!q) return true
    const changesStr = JSON.stringify(log.changes || {}).toLowerCase()
    const hay = `${log.actor_name} ${log.actor_login_id} ${log.patient_name} ${log.reservation_date || ''} ${changesStr}`.toLowerCase()
    return hay.includes(q)
  })
})

function roleLabel(role: string): string {
  if (role in ROLE_META) return ROLE_META[role as UserRole].shortLabel
  return role || '-'
}

function roleBadgeClass(role: string): string {
  if (role in ROLE_META) return ROLE_META[role as UserRole].badgeClass
  return 'bg-slate-100 text-slate-600 border-slate-200'
}

async function handleDeleteLog(log: ReservationLog) {
  if (!supabase) return
  if (!window.confirm(`${log.patient_name || ''} (${formatTimestamp(log.created_at)}) 로그를 삭제하시겠습니까?`)) {
    return
  }
  try {
    const { error } = await supabase.from('reservation_logs').delete().eq('id', log.id)
    if (error) throw error
    logs.value = logs.value.filter((item) => item.id !== log.id)
    toast.success('변경 히스토리 로그가 삭제되었습니다.')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '로그 삭제에 실패했습니다.')
  }
}
</script>

<template>
  <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="flex items-center gap-2 text-base font-bold text-slate-900">
          <History class="h-5 w-5 text-emerald-600" />
          예약 변경 히스토리 (감사 로그)
        </h2>
        <p class="mt-0.5 text-xs text-slate-500">
          예약 등록·내용 수정·예약확정·시술여부 체크·삭제 시 작업자와 변경 전/후 내역이 자동 기록됩니다. (최근 1,000건)
        </p>
      </div>

      <button
        type="button"
        :disabled="loading"
        class="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
        @click="fetchLogs"
      >
        <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': loading }" />
        새로고침
      </button>
    </div>

    <!-- 검색 & 필터 -->
    <div class="mt-4 flex flex-wrap items-center justify-between gap-2.5">
      <div class="flex flex-wrap items-center gap-2 flex-1">
        <div class="relative min-w-[220px] flex-1 max-w-sm">
          <Search class="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            v-model="search"
            type="text"
            placeholder="담당자, 고객명, 변경내용 검색..."
            class="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs outline-none focus:border-emerald-500 focus:bg-white"
          />
        </div>

        <select
          v-if="showHospitalColumn && !hospitalId"
          v-model="selectedHospitalFilter"
          class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium outline-none focus:border-purple-500"
        >
          <option value="all">전체 병원</option>
          <option v-for="h in auth.hospitals" :key="h.id" :value="h.id">
            {{ h.name }}
          </option>
        </select>
      </div>

      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="tab in [
            { id: 'all', label: '전체' },
            { id: 'create', label: '신규 등록' },
            { id: 'status_change', label: '상태 변경' },
            { id: 'update', label: '내용 수정' },
            { id: 'delete', label: '삭제' },
          ]"
          :key="tab.id"
          type="button"
          class="rounded-full px-3 py-1 text-xs font-semibold transition"
          :class="
            actionFilter === tab.id
              ? 'bg-slate-900 text-white'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          "
          @click="actionFilter = tab.id as 'all' | ReservationLogAction"
        >
          {{ tab.label }}
        </button>
      </div>
    </div>

    <!-- 로그 테이블 -->
    <div class="mt-4 overflow-x-auto rounded-xl border border-slate-200">
      <table class="w-full min-w-[920px] border-collapse text-left text-xs">
        <thead>
          <tr class="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600">
            <th class="w-40 px-3 py-2.5">일시</th>
            <th v-if="showHospitalColumn" class="w-36 px-3 py-2.5">병원</th>
            <th class="w-44 px-3 py-2.5">작업자</th>
            <th class="w-24 px-3 py-2.5 text-center">액션</th>
            <th class="w-44 px-3 py-2.5">대상 예약</th>
            <th class="px-3 py-2.5">변경 상세 내역</th>
            <th class="w-16 px-2 py-2.5 text-center">관리</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-if="filteredLogs.length === 0">
            <td :colspan="showHospitalColumn ? 7 : 6" class="py-12 text-center text-slate-400">
              기록된 예약 변경 히스토리가 없습니다.
            </td>
          </tr>
          <tr v-for="log in filteredLogs" :key="log.id" class="align-top hover:bg-slate-50/70">
            <td class="px-3 py-3 font-mono text-[11px] text-slate-500">
              {{ formatTimestamp(log.created_at) }}
            </td>
            <td v-if="showHospitalColumn" class="px-3 py-3 font-semibold text-slate-800">
              {{ (log.hospital_id && hospitalNameMap.get(log.hospital_id)) || '-' }}
            </td>
            <td class="px-3 py-3">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="font-bold text-slate-900">{{ log.actor_name || '알 수 없음' }}</span>
                <span
                  v-if="log.actor_role"
                  class="rounded-full border px-1.5 py-0.5 text-[10px] font-semibold"
                  :class="roleBadgeClass(log.actor_role)"
                >
                  {{ roleLabel(log.actor_role) }}
                </span>
              </div>
              <div v-if="log.actor_login_id" class="mt-0.5 font-mono text-[10px] text-slate-400">
                {{ log.actor_login_id }}
              </div>
            </td>
            <td class="px-3 py-3 text-center">
              <span
                class="inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                :class="ACTION_META[log.action].badgeClass"
              >
                {{ ACTION_META[log.action].label }}
              </span>
            </td>
            <td class="px-3 py-3">
              <div class="font-bold text-slate-900">{{ log.patient_name || '-' }}</div>
              <div class="mt-0.5 font-mono text-[11px] text-slate-500">
                {{ log.reservation_date || '-' }} {{ log.time_slot }}
              </div>
            </td>
            <td class="px-3 py-3">
              <div class="flex flex-wrap gap-1.5">
                <div
                  v-for="(diff, fieldKey) in log.changes"
                  :key="fieldKey"
                  class="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px]"
                >
                  <span class="font-bold text-slate-700">
                    {{ FIELD_LABELS[fieldKey] || fieldKey }}:
                  </span>
                  <template v-if="log.action === 'create'">
                    <span class="font-medium text-emerald-700">
                      {{ formatFieldValue(String(fieldKey), diff.new) }}
                    </span>
                  </template>
                  <template v-else-if="log.action === 'delete'">
                    <span class="text-rose-600 line-through">
                      {{ formatFieldValue(String(fieldKey), diff.old) }}
                    </span>
                  </template>
                  <template v-else>
                    <span class="text-slate-500 line-through">
                      {{ formatFieldValue(String(fieldKey), diff.old) }}
                    </span>
                    <ArrowRight class="h-3 w-3 text-slate-400" />
                    <span class="font-bold text-slate-900">
                      {{ formatFieldValue(String(fieldKey), diff.new) }}
                    </span>
                  </template>
                </div>
              </div>
            </td>
            <td class="px-2 py-3 text-center">
              <button
                type="button"
                title="로그 삭제"
                class="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                @click="handleDeleteLog(log)"
              >
                <Trash2 class="h-3.5 w-3.5" />
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
