<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  ShieldCheck,
  Users,
  Settings,
  KeyRound,
  UserPlus,
  Pencil,
  Plus,
  X,
  Save,
  History,
} from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { useReservationStore } from '@/stores/reservations'
import { useToastStore } from '@/stores/toast'
import { ROLE_META } from '@/constants/clinic'
import ReservationLogsPanel from '@/components/ReservationLogsPanel.vue'
import type { ConsumableItemDef, UserProfile } from '@/types'

const auth = useAuthStore()
const store = useReservationStore()
const toast = useToastStore()

type AdminTab = 'members' | 'account' | 'history' | 'presets'
const activeTab = ref<AdminTab>('members')

// 멤버 추가/수정 모달
const memberModalOpen = ref(false)
const editingMember = ref<UserProfile | null>(null)
const savingMember = ref(false)
const memberForm = ref({
  role: 'staff' as 'desk' | 'staff',
  full_name: '',
  login_id: '',
  password: '',
  is_active: true,
})

// 관리자 본인 설정
const myLoginId = ref(auth.user?.login_id || auth.user?.email || '')
const myFullName = ref(auth.user?.full_name || '')
const myNewPassword = ref('')
const myConfirmPassword = ref('')
const savingAccount = ref(false)

// 센터 예약 프리셋 설정
const maxPerSlot = ref(store.settings.max_per_slot)
const treatmentPresets = ref<string[]>([...store.settings.treatment_presets])
const referrerPresets = ref<string[]>([...store.settings.referrer_presets])
const consumableItems = ref<ConsumableItemDef[]>(store.settings.consumable_items.map((i) => ({ ...i })))
const newTreatment = ref('')
const newReferrer = ref('')
const newConsumableLabel = ref('')
const savingSettings = ref(false)

watch(
  () => auth.user,
  (u) => {
    if (u) {
      myLoginId.value = u.login_id || u.email
      myFullName.value = u.full_name
    }
  },
  { immediate: true },
)

watch(
  () => store.settings,
  (s) => {
    maxPerSlot.value = s.max_per_slot
    treatmentPresets.value = [...s.treatment_presets]
    referrerPresets.value = [...s.referrer_presets]
    consumableItems.value = s.consumable_items.map((i) => ({ ...i }))
  },
  { deep: true },
)

onMounted(() => {
  auth.fetchAllProfiles()
})

const hospitalMembers = computed(() =>
  auth.allProfiles.filter(
    (p) => p.role !== 'super_admin' && (!auth.activeHospitalId || p.hospital_id === auth.activeHospitalId),
  ),
)

function openCreateMember() {
  editingMember.value = null
  memberForm.value = {
    role: 'staff',
    full_name: '',
    login_id: '',
    password: '',
    is_active: true,
  }
  memberModalOpen.value = true
}

function openEditMember(m: UserProfile) {
  editingMember.value = m
  memberForm.value = {
    role: m.role === 'desk' ? 'desk' : 'staff',
    full_name: m.full_name,
    login_id: m.login_id || m.email.split('@')[0],
    password: '',
    is_active: m.is_active,
  }
  memberModalOpen.value = true
}

async function handleSaveMember() {
  if (!memberForm.value.full_name.trim() || !memberForm.value.login_id.trim()) {
    toast.warning('이름/직책과 아이디를 입력해주세요.')
    return
  }
  if (!editingMember.value && memberForm.value.password.length < 6) {
    toast.warning('비밀번호는 6자 이상 입력해주세요.')
    return
  }

  savingMember.value = true
  try {
    if (editingMember.value) {
      await auth.updateMember({
        id: editingMember.value.id,
        full_name: memberForm.value.full_name,
        login_id: memberForm.value.login_id,
        role: editingMember.value.role === 'admin' ? 'admin' : memberForm.value.role,
        is_active: memberForm.value.is_active,
        new_password: memberForm.value.password || undefined,
      })
      toast.success('멤버 정보가 수정되었습니다.')
    } else {
      await auth.createMember({
        full_name: memberForm.value.full_name,
        login_id: memberForm.value.login_id,
        password: memberForm.value.password,
        role: memberForm.value.role,
      })
      toast.success(`"${memberForm.value.full_name}" 멤버가 등록되었습니다.`)
    }
    memberModalOpen.value = false
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '멤버 저장에 실패했습니다.')
  } finally {
    savingMember.value = false
  }
}

async function handleSaveMyAccount() {
  if (!myLoginId.value.trim() || !myFullName.value.trim()) {
    toast.warning('아이디와 이름을 입력해주세요.')
    return
  }
  if (myNewPassword.value && myNewPassword.value !== myConfirmPassword.value) {
    toast.warning('새 비밀번호와 확인 비밀번호가 일치하지 않습니다.')
    return
  }
  if (myNewPassword.value && myNewPassword.value.length < 6) {
    toast.warning('비밀번호는 6자 이상 입력해주세요.')
    return
  }

  savingAccount.value = true
  try {
    await auth.updateMyCredentials({
      login_id: myLoginId.value,
      full_name: myFullName.value,
      new_password: myNewPassword.value || undefined,
    })
    myNewPassword.value = ''
    myConfirmPassword.value = ''
    toast.success('관리자 계정 정보가 변경되었습니다.')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '관리자 정보 저장에 실패했습니다.')
  } finally {
    savingAccount.value = false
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

function addConsumableItem() {
  const val = newConsumableLabel.value.trim()
  if (!val) return
  if (consumableItems.value.some((i) => i.label === val)) return
  const key = `custom_${Date.now().toString(36)}`
  consumableItems.value.push({
    key,
    label: val,
    stockLabel: val,
    group: '소모품 사용',
  })
  newConsumableLabel.value = ''
}

async function handleSaveSettings() {
  savingSettings.value = true
  try {
    await store.updateSettings({
      max_per_slot: Math.max(1, Math.min(10, Number(maxPerSlot.value) || 2)),
      treatment_presets: treatmentPresets.value,
      referrer_presets: referrerPresets.value,
      consumable_items: consumableItems.value,
    })
    toast.success('센터 예약 및 소모품 프리셋이 저장되었습니다.')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '설정 저장에 실패했습니다.')
  } finally {
    savingSettings.value = false
  }
}
</script>

<template>
  <div class="space-y-5">
    <!-- 상단 탭 네비게이션 -->
    <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
      <div class="flex items-center gap-2">
        <ShieldCheck class="h-5 w-5 text-emerald-600" />
        <div>
          <h1 class="text-base font-bold text-slate-900">병원 관리 설정</h1>
          <p class="text-xs text-slate-500">
            {{ auth.currentHospital?.name }}의 멤버(원무과/일반직원), 관리자 계정, 예약 프리셋을 관리합니다.
          </p>
        </div>
      </div>

      <div class="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition"
          :class="activeTab === 'members' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'"
          @click="activeTab = 'members'"
        >
          <Users class="h-3.5 w-3.5" />
          멤버관리
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition"
          :class="activeTab === 'account' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'"
          @click="activeTab = 'account'"
        >
          <KeyRound class="h-3.5 w-3.5" />
          관리자 설정
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition"
          :class="activeTab === 'history' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'"
          @click="activeTab = 'history'"
        >
          <History class="h-3.5 w-3.5" />
          변경 히스토리
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition"
          :class="activeTab === 'presets' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'"
          @click="activeTab = 'presets'"
        >
          <Settings class="h-3.5 w-3.5" />
          예약 프리셋 · 권한안내
        </button>
      </div>
    </div>

    <!-- ================================================================ -->
    <!-- 탭 1: 멤버관리 (원무과 / 일반직원) -->
    <!-- ================================================================ -->
    <div
      v-if="activeTab === 'members'"
      class="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
    >
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-bold text-slate-900">병원 멤버 관리 (원무과 / 일반직원)</h2>
          <p class="mt-0.5 text-xs text-slate-500">
            등록한 직원은 발급한 아이디와 비밀번호로 바로 로그인할 수 있습니다.
          </p>
        </div>
        <button
          v-if="auth.canManageUsers"
          type="button"
          class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          @click="openCreateMember"
        >
          <UserPlus class="h-4 w-4" />
          멤버 추가
        </button>
      </div>

      <div class="mt-4 overflow-x-auto">
        <table class="w-full min-w-[640px] border-collapse text-left text-xs">
          <thead>
            <tr class="border-b border-slate-200 bg-slate-50 font-bold text-slate-600">
              <th class="px-3 py-2.5">등급</th>
              <th class="px-3 py-2.5">이름 / 직책</th>
              <th class="px-3 py-2.5">아이디 (ID)</th>
              <th class="px-3 py-2.5 text-center">상태</th>
              <th class="px-3 py-2.5 text-right">관리</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-if="hospitalMembers.length === 0">
              <td colspan="5" class="py-10 text-center text-slate-400">
                등록된 멤버가 없습니다. 우측 상단 [멤버 추가] 버튼으로 원무과·일반직원을 등록하세요.
              </td>
            </tr>
            <tr v-for="m in hospitalMembers" :key="m.id" class="hover:bg-slate-50">
              <td class="px-3 py-3">
                <span
                  class="rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                  :class="ROLE_META[m.role].badgeClass"
                >
                  {{ ROLE_META[m.role].label }}
                </span>
              </td>
              <td class="px-3 py-3 font-bold text-slate-900">
                {{ m.full_name }}
                <span
                  v-if="m.id === auth.user?.id"
                  class="ml-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-800"
                >
                  나
                </span>
              </td>
              <td class="px-3 py-3 font-mono text-slate-600">
                {{ m.login_id || m.email.split('@')[0] }}
              </td>
              <td class="px-3 py-3 text-center">
                <span
                  class="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                  :class="m.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'"
                >
                  {{ m.is_active ? '활성' : '비활성' }}
                </span>
              </td>
              <td class="px-3 py-3 text-right">
                <button
                  v-if="auth.canManageUsers && m.role !== 'admin'"
                  type="button"
                  class="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  @click="openEditMember(m)"
                >
                  <Pencil class="h-3 w-3" />
                  수정 / 비번변경
                </button>
                <span v-else class="text-[11px] text-slate-400">
                  {{ m.role === 'admin' ? '관리자 설정 탭에서 수정' : '-' }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- ================================================================ -->
    <!-- 탭 2: 관리자 설정 (ID, PW, 이름 관리) -->
    <!-- ================================================================ -->
    <div
      v-else-if="activeTab === 'account'"
      class="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs"
    >
      <h2 class="flex items-center gap-2 text-base font-bold text-slate-900">
        <KeyRound class="h-5 w-5 text-emerald-600" />
        병원 관리자 설정 (ID / PW / 이름)
      </h2>
      <p class="mt-1 text-xs text-slate-500">
        현재 로그인된 병원 관리자 계정의 로그인 아이디, 이름, 비밀번호를 변경합니다.
      </p>

      <form autocomplete="off" class="mt-5 space-y-4 text-xs" @submit.prevent="handleSaveMyAccount">
        <div>
          <label class="mb-1 block font-semibold text-slate-700">관리자 아이디 (ID)</label>
          <input
            v-model="myLoginId"
            type="text"
            required
            autocomplete="off"
            readonly
            onfocus="this.removeAttribute('readonly')"
            class="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
          />
        </div>

        <div>
          <label class="mb-1 block font-semibold text-slate-700">관리자 이름 / 직책</label>
          <input
            v-model="myFullName"
            type="text"
            required
            autocomplete="off"
            class="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
          />
        </div>

        <div class="border-t border-slate-100 pt-4">
          <label class="mb-1 block font-semibold text-slate-700">새 비밀번호 (변경할 때만 입력)</label>
          <input
            v-model="myNewPassword"
            type="password"
            minlength="6"
            autocomplete="new-password"
            readonly
            onfocus="this.removeAttribute('readonly')"
            placeholder="변경하지 않으려면 비워두세요"
            class="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
          />
        </div>

        <div>
          <label class="mb-1 block font-semibold text-slate-700">새 비밀번호 확인</label>
          <input
            v-model="myConfirmPassword"
            type="password"
            autocomplete="new-password"
            readonly
            onfocus="this.removeAttribute('readonly')"
            placeholder="새 비밀번호 다시 입력"
            class="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
          />
        </div>

        <div class="flex justify-end pt-2">
          <button
            type="submit"
            :disabled="savingAccount"
            class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            <Save class="h-4 w-4" />
            {{ savingAccount ? '저장 중...' : '관리자 정보 저장' }}
          </button>
        </div>
      </form>
    </div>

    <!-- ================================================================ -->
    <!-- 탭 3: 예약 변경 히스토리 -->
    <!-- ================================================================ -->
    <ReservationLogsPanel
      v-else-if="activeTab === 'history'"
      :hospital-id="auth.activeHospitalId"
    />

    <!-- ================================================================ -->
    <!-- 탭 4: 예약 프리셋 & 권한 정책 -->
    <!-- ================================================================ -->
    <div v-else class="space-y-5">
      <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div class="flex items-center justify-between">
          <div>
            <h2 class="text-base font-bold text-slate-900">센터 예약 프리셋 설정</h2>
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
              class="w-28 rounded-xl border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-emerald-500"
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
                  type="button"
                  class="text-slate-400 hover:text-rose-600"
                  @click="treatmentPresets.splice(idx, 1)"
                >
                  <X class="h-3 w-3" />
                </button>
              </span>
            </div>
            <div class="mt-2 flex max-w-sm gap-2">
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
                  type="button"
                  class="text-slate-400 hover:text-rose-600"
                  @click="referrerPresets.splice(idx, 1)"
                >
                  <X class="h-3 w-3" />
                </button>
              </span>
            </div>
            <div class="mt-2 flex max-w-sm gap-2">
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

          <div>
            <label class="mb-1.5 block font-semibold text-slate-700">관리 소모품 품목 (운영·재고 대장 연동)</label>
            <div class="flex flex-wrap gap-1.5">
              <span
                v-for="(item, idx) in consumableItems"
                :key="item.key"
                class="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/60 px-2.5 py-1 font-medium text-indigo-900"
              >
                <span v-if="item.group === '아티셀'" class="text-[10px] text-rose-600">[아티셀]</span>
                {{ item.label }}
                <button
                  type="button"
                  class="text-indigo-400 hover:text-rose-600"
                  @click="consumableItems.splice(idx, 1)"
                >
                  <X class="h-3 w-3" />
                </button>
              </span>
            </div>
            <div class="mt-2 flex max-w-sm gap-2">
              <input
                v-model="newConsumableLabel"
                type="text"
                placeholder="새 소모품명 추가..."
                class="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 outline-none focus:border-emerald-500"
                @keyup.enter.prevent="addConsumableItem"
              />
              <button
                type="button"
                class="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                @click="addConsumableItem"
              >
                <Plus class="h-3.5 w-3.5" />
                추가
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <h3 class="text-sm font-bold text-slate-900">병원 내 역할별 권한 구조</h3>
        <div class="mt-3 overflow-x-auto">
          <table class="w-full min-w-[560px] border-collapse text-left text-xs">
            <thead>
              <tr class="border-b border-slate-200 bg-slate-50 font-bold text-slate-700">
                <th class="px-3 py-2">기능</th>
                <th class="px-3 py-2 text-center">일반직원</th>
                <th class="px-3 py-2 text-center">원무과</th>
                <th class="px-3 py-2 text-center">병원 관리자</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr>
                <td class="px-3 py-2">예약 및 고객정보 열람 · 수정</td>
                <td class="px-3 py-2 text-center font-semibold text-amber-700">본인 등록건만 가능 (타 담당자 비공개)</td>
                <td class="px-3 py-2 text-center font-bold text-sky-700">전체 가능</td>
                <td class="px-3 py-2 text-center font-bold text-emerald-700">전체 가능</td>
              </tr>
              <tr class="bg-sky-50/40">
                <td class="px-3 py-2 font-bold">예약확정(V) · 시술여부(V) · 취소 체크</td>
                <td class="px-3 py-2 text-center text-slate-400">읽기 전용</td>
                <td class="px-3 py-2 text-center font-bold text-sky-700">가능</td>
                <td class="px-3 py-2 text-center font-bold text-emerald-700">가능</td>
              </tr>
              <tr class="bg-indigo-50/40">
                <td class="px-3 py-2 font-bold">시술 결제 금액 · 소모품 사용 및 재고 관리</td>
                <td class="px-3 py-2 text-center font-semibold text-rose-500">비공개 (열람·등록 불가)</td>
                <td class="px-3 py-2 text-center font-bold text-sky-700">가능</td>
                <td class="px-3 py-2 text-center font-bold text-emerald-700">가능</td>
              </tr>
              <tr>
                <td class="px-3 py-2">일자 공지 · 시트 가져오기</td>
                <td class="px-3 py-2 text-center text-slate-400">열람만 가능</td>
                <td class="px-3 py-2 text-center font-bold text-sky-700">가능</td>
                <td class="px-3 py-2 text-center font-bold text-emerald-700">가능</td>
              </tr>
              <tr>
                <td class="px-3 py-2">멤버관리 · 관리자 설정 · 프리셋</td>
                <td class="px-3 py-2 text-center text-slate-400">불가</td>
                <td class="px-3 py-2 text-center text-slate-400">불가</td>
                <td class="px-3 py-2 text-center font-bold text-emerald-700">가능</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- 멤버 추가/수정 모달 -->
    <Teleport to="body">
      <div
        v-if="memberModalOpen"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        @mousedown.self="memberModalOpen = false"
      >
        <div class="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <div class="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4">
            <h3 class="text-base font-bold text-slate-900">
              {{ editingMember ? '멤버 정보 수정' : '새 멤버 추가' }}
            </h3>
            <button
              type="button"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-200"
              @click="memberModalOpen = false"
            >
              <X class="h-5 w-5" />
            </button>
          </div>

          <form autocomplete="off" class="space-y-3.5 p-5 text-xs" @submit.prevent="handleSaveMember">
            <div>
              <label class="mb-1 block font-semibold text-slate-700">등급 *</label>
              <div class="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  class="rounded-xl border py-2 text-xs font-bold transition"
                  :class="
                    memberForm.role === 'desk'
                      ? 'border-sky-500 bg-sky-50 text-sky-800 ring-1 ring-sky-500'
                      : 'border-slate-200 bg-white text-slate-600'
                  "
                  @click="memberForm.role = 'desk'"
                >
                  원무과 (확정/시술 체크)
                </button>
                <button
                  type="button"
                  class="rounded-xl border py-2 text-xs font-bold transition"
                  :class="
                    memberForm.role === 'staff'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-800 ring-1 ring-emerald-500'
                      : 'border-slate-200 bg-white text-slate-600'
                  "
                  @click="memberForm.role = 'staff'"
                >
                  일반직원 (예약 등록/수정)
                </button>
              </div>
            </div>

            <div>
              <label class="mb-1 block font-semibold text-slate-700">이름 / 직책 *</label>
              <input
                v-model="memberForm.full_name"
                type="text"
                required
                placeholder="예: 김원무 / 원무과"
                class="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label class="mb-1 block font-semibold text-slate-700">아이디 (ID) *</label>
              <input
                v-model="memberForm.login_id"
                type="text"
                required
                autocomplete="off"
                readonly
                onfocus="this.removeAttribute('readonly')"
                placeholder="예: bomdream_desk"
                class="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label class="mb-1 block font-semibold text-slate-700">
                {{ editingMember ? '비밀번호 변경 (변경 시만 입력)' : '비밀번호 *' }}
              </label>
              <input
                v-model="memberForm.password"
                type="password"
                :required="!editingMember"
                minlength="6"
                autocomplete="new-password"
                readonly
                onfocus="this.removeAttribute('readonly')"
                placeholder="6자 이상 입력"
                class="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
              />
            </div>

            <div v-if="editingMember" class="flex items-center gap-2 pt-1">
              <input id="mem-active" v-model="memberForm.is_active" type="checkbox" class="h-4 w-4 rounded text-emerald-600" />
              <label for="mem-active" class="font-semibold text-slate-700">계정 활성화</label>
            </div>

            <div class="flex justify-end gap-2 pt-2">
              <button
                type="button"
                class="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                @click="memberModalOpen = false"
              >
                취소
              </button>
              <button
                type="submit"
                :disabled="savingMember"
                class="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {{ savingMember ? '저장 중...' : editingMember ? '수정 저장' : '멤버 등록' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>
  </div>
</template>
