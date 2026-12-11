<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import {
  ShieldCheck,
  Users,
  Settings,
  Database,
  Plus,
  X,
  RotateCcw,
  CheckCircle2,
} from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { useReservationStore } from '@/stores/reservations'
import { useToastStore } from '@/stores/toast'
import { ROLE_META } from '@/constants/clinic'
import type { UserRole } from '@/types'

const auth = useAuthStore()
const store = useReservationStore()
const toast = useToastStore()

const maxPerSlot = ref(store.settings.max_per_slot)
const treatmentPresets = ref<string[]>([...store.settings.treatment_presets])
const referrerPresets = ref<string[]>([...store.settings.referrer_presets])
const newTreatment = ref('')
const newReferrer = ref('')
const savingSettings = ref(false)

watch(
  () => store.settings,
  (s) => {
    maxPerSlot.value = s.max_per_slot
    treatmentPresets.value = [...s.treatment_presets]
    referrerPresets.value = [...s.referrer_presets]
  },
  { deep: true },
)

onMounted(() => {
  auth.fetchAllProfiles()
})

async function handleRoleChange(profileId: string, role: UserRole) {
  try {
    await auth.updateUserRole(profileId, role)
    toast.success(`직원 권한이 [${ROLE_META[role].label}](으)로 변경되었습니다.`)
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '권한 변경에 실패했습니다.')
  }
}

async function handleActiveToggle(profileId: string, active: boolean) {
  try {
    await auth.toggleUserActive(profileId, active)
    toast.success(active ? '계정이 활성화되었습니다.' : '계정이 비활성화되었습니다.')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '상태 변경에 실패했습니다.')
  }
}

function addTreatmentPreset() {
  const val = newTreatment.value.trim()
  if (!val || treatmentPresets.value.includes(val)) return
  treatmentPresets.value.push(val)
  newTreatment.value = ''
}

function addReferrerPreset() {
  const val = newReferrer.value.trim()
  if (!val || referrerPresets.value.includes(val)) return
  referrerPresets.value.push(val)
  newReferrer.value = ''
}

async function handleSaveSettings() {
  savingSettings.value = true
  try {
    await store.updateSettings({
      max_per_slot: Math.max(1, Math.min(10, Number(maxPerSlot.value) || 2)),
      treatment_presets: treatmentPresets.value,
      referrer_presets: referrerPresets.value,
    })
    toast.success('센터 공통 설정이 저장되었습니다.')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '설정 저장에 실패했습니다.')
  } finally {
    savingSettings.value = false
  }
}

function handleResetDemo() {
  if (!window.confirm('데모 데이터를 초기 샘플 상태로 되돌리시겠습니까?')) return
  store.resetDemoData()
  toast.info('데모 데이터가 초기화되었습니다.')
}
</script>

<template>
  <div class="space-y-5">
    <!-- 권한 정책 요약 매트릭스 -->
    <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
      <h1 class="flex items-center gap-2 text-base font-bold text-slate-900">
        <ShieldCheck class="h-5 w-5 text-emerald-600" />
        역할별 권한 구조 (원무과 vs 일반 직원)
      </h1>
      <p class="mt-1 text-xs text-slate-500">
        Supabase RLS 정책 및 PostgreSQL 트리거가 서버(DB) 레벨에서 권한을 강제합니다.
      </p>

      <div class="mt-4 overflow-x-auto">
        <table class="w-full min-w-[640px] border-collapse text-left text-xs">
          <thead>
            <tr class="border-b border-slate-200 bg-slate-50 font-bold text-slate-700">
              <th class="px-3 py-2.5">기능</th>
              <th class="px-3 py-2.5 text-center">일반 직원 (staff)</th>
              <th class="px-3 py-2.5 text-center">원무과 (desk)</th>
              <th class="px-3 py-2.5 text-center">관리자 (admin)</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr>
              <td class="px-3 py-2.5 font-medium text-slate-800">예약 조회 / 신규 등록 / 정보 수정</td>
              <td class="px-3 py-2.5 text-center font-bold text-emerald-600">가능</td>
              <td class="px-3 py-2.5 text-center font-bold text-emerald-600">가능</td>
              <td class="px-3 py-2.5 text-center font-bold text-emerald-600">가능</td>
            </tr>
            <tr class="bg-sky-50/40">
              <td class="px-3 py-2.5 font-bold text-slate-900">예약확정(V) · 시술여부(V) · 취소 체크</td>
              <td class="px-3 py-2.5 text-center text-slate-400">읽기 전용 (불가)</td>
              <td class="px-3 py-2.5 text-center font-bold text-sky-700">가능 (전용)</td>
              <td class="px-3 py-2.5 text-center font-bold text-emerald-700">가능</td>
            </tr>
            <tr>
              <td class="px-3 py-2.5 font-medium text-slate-800">일자별 공지 / 휴무 배너 관리 · 엑셀 가져오기</td>
              <td class="px-3 py-2.5 text-center text-slate-400">열람만 가능</td>
              <td class="px-3 py-2.5 text-center font-bold text-sky-700">가능</td>
              <td class="px-3 py-2.5 text-center font-bold text-emerald-700">가능</td>
            </tr>
            <tr>
              <td class="px-3 py-2.5 font-medium text-slate-800">직원 권한 변경 · 센터 프리셋 설정</td>
              <td class="px-3 py-2.5 text-center text-slate-400">불가</td>
              <td class="px-3 py-2.5 text-center text-slate-400">불가</td>
              <td class="px-3 py-2.5 text-center font-bold text-emerald-700">가능</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 직원 계정 및 권한 관리 -->
    <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
      <div class="flex items-center justify-between">
        <div>
          <h2 class="flex items-center gap-2 text-base font-bold text-slate-900">
            <Users class="h-5 w-5 text-sky-600" />
            직원 계정 및 권한 관리
          </h2>
          <p class="mt-0.5 text-xs text-slate-500">
            신규 직원이 회원가입하면 기본 <strong>일반 직원</strong>으로 등록되며, 관리자가 여기서 <strong>원무과</strong> 등으로 지정할 수 있습니다.
          </p>
        </div>
      </div>

      <div class="mt-4 overflow-x-auto">
        <table class="w-full min-w-[600px] border-collapse text-left text-xs">
          <thead>
            <tr class="border-b border-slate-200 bg-slate-50 font-bold text-slate-600">
              <th class="px-3 py-2.5">직원명</th>
              <th class="px-3 py-2.5">이메일</th>
              <th class="px-3 py-2.5">권한</th>
              <th class="px-3 py-2.5 text-center">계정 상태</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="p in auth.allProfiles" :key="p.id">
              <td class="px-3 py-3 font-bold text-slate-900">
                {{ p.full_name }}
                <span
                  v-if="p.id === auth.user?.id"
                  class="ml-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-800"
                >
                  나
                </span>
              </td>
              <td class="px-3 py-3 text-slate-600">{{ p.email }}</td>
              <td class="px-3 py-3">
                <select
                  v-if="auth.canManageUsers"
                  :value="p.role"
                  class="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold outline-none focus:border-emerald-500"
                  @change="handleRoleChange(p.id, ($event.target as HTMLSelectElement).value as UserRole)"
                >
                  <option value="admin">관리자 (admin)</option>
                  <option value="desk">원무과 (desk)</option>
                  <option value="staff">일반 직원 (staff)</option>
                </select>
                <span
                  v-else
                  class="rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                  :class="ROLE_META[p.role].badgeClass"
                >
                  {{ ROLE_META[p.role].label }}
                </span>
              </td>
              <td class="px-3 py-3 text-center">
                <button
                  v-if="auth.canManageUsers && p.id !== auth.user?.id"
                  type="button"
                  class="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                  :class="p.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'"
                  @click="handleActiveToggle(p.id, !p.is_active)"
                >
                  {{ p.is_active ? '활성' : '비활성' }}
                </button>
                <span v-else class="text-emerald-700 font-semibold">활성</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 센터 프리셋 설정 -->
    <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
      <div class="flex items-center justify-between">
        <div>
          <h2 class="flex items-center gap-2 text-base font-bold text-slate-900">
            <Settings class="h-5 w-5 text-slate-600" />
            센터 예약 프리셋 설정
          </h2>
          <p class="mt-0.5 text-xs text-slate-500">
            예약 등록 모달에서 원클릭으로 추가할 자주 쓰는 시술명과 예약자 목록을 관리합니다.
          </p>
        </div>
        <button
          v-if="auth.isAdmin"
          type="button"
          :disabled="savingSettings"
          class="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          @click="handleSaveSettings"
        >
          {{ savingSettings ? '저장 중...' : '설정 저장' }}
        </button>
      </div>

      <div class="mt-4 space-y-4 text-xs">
        <div class="max-w-xs">
          <label class="mb-1 block font-semibold text-slate-700">동일 시간대 권장 최대 예약 인원</label>
          <input
            v-model.number="maxPerSlot"
            type="number"
            min="1"
            max="10"
            :disabled="!auth.isAdmin"
            class="w-28 rounded-xl border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-emerald-500 disabled:bg-slate-100"
          />
          <span class="ml-2 text-slate-500">명 (초과 시 경고 표시)</span>
        </div>

        <div>
          <label class="mb-1.5 block font-semibold text-slate-700">자주 쓰는 시술 프리셋</label>
          <div class="flex flex-wrap gap-1.5">
            <span
              v-for="(item, idx) in treatmentPresets"
              :key="item"
              class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700"
            >
              {{ item }}
              <button
                v-if="auth.isAdmin"
                type="button"
                class="text-slate-400 hover:text-rose-600"
                @click="treatmentPresets.splice(idx, 1)"
              >
                <X class="h-3 w-3" />
              </button>
            </span>
          </div>
          <div v-if="auth.isAdmin" class="mt-2 flex max-w-sm gap-2">
            <input
              v-model="newTreatment"
              type="text"
              placeholder="새 시술명 추가..."
              class="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 outline-none focus:border-emerald-500"
              @keyup.enter.prevent="addTreatmentPreset"
            />
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
              @click="addTreatmentPreset"
            >
              <Plus class="h-3.5 w-3.5" />
              추가
            </button>
          </div>
        </div>

        <div>
          <label class="mb-1.5 block font-semibold text-slate-700">자주 쓰는 예약자(소개자) 프리셋</label>
          <div class="flex flex-wrap gap-1.5">
            <span
              v-for="(item, idx) in referrerPresets"
              :key="item"
              class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700"
            >
              {{ item }}
              <button
                v-if="auth.isAdmin"
                type="button"
                class="text-slate-400 hover:text-rose-600"
                @click="referrerPresets.splice(idx, 1)"
              >
                <X class="h-3 w-3" />
              </button>
            </span>
          </div>
          <div v-if="auth.isAdmin" class="mt-2 flex max-w-sm gap-2">
            <input
              v-model="newReferrer"
              type="text"
              placeholder="새 예약자/직원명 추가..."
              class="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 outline-none focus:border-emerald-500"
              @keyup.enter.prevent="addReferrerPreset"
            />
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
              @click="addReferrerPreset"
            >
              <Plus class="h-3.5 w-3.5" />
              추가
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Supabase 연동 상태 -->
    <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2.5">
          <Database class="h-5 w-5 text-emerald-600" />
          <div>
            <h2 class="text-sm font-bold text-slate-900">데이터베이스 연결 상태</h2>
            <p class="text-xs text-slate-500">
              <span v-if="!auth.demoMode" class="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <CheckCircle2 class="h-3.5 w-3.5" />
                Supabase 실서버 연결됨 (PostgreSQL + Realtime)
              </span>
              <span v-else>
                현재 <strong>로컬 데모 모드</strong>로 실행 중입니다. 프로젝트 루트에 <code>.env</code> 파일을 만들고
                <code>supabase/schema.sql</code>을 실행하면 즉시 실서버로 전환됩니다.
              </span>
            </p>
          </div>
        </div>

        <button
          v-if="auth.demoMode"
          type="button"
          class="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          @click="handleResetDemo"
        >
          <RotateCcw class="h-3.5 w-3.5" />
          데모 데이터 초기화
        </button>
      </div>
    </div>
  </div>
</template>
