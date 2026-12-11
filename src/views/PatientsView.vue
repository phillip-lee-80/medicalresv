<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  Search,
  UserPlus,
  CalendarPlus,
  Phone,
  Clock,
  CheckCircle2,
  XCircle,
  Save,
  Trash2,
} from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { useReservationStore } from '@/stores/reservations'
import { useToastStore } from '@/stores/toast'
import { PATIENT_GRADE_META } from '@/constants/clinic'
import { formatPhoneNumber, getKoreanWeekday, getTodayISO } from '@/utils/dates'
import ReservationModal from '@/components/ReservationModal.vue'
import type { Gender, Patient, PatientGrade } from '@/types'

const auth = useAuthStore()
const store = useReservationStore()
const toast = useToastStore()

const search = ref('')
const gradeFilter = ref<'all' | PatientGrade>('all')
const selectedPatientId = ref<string | null>(null)

// 신규 고객 추가 모달
const newPatientOpen = ref(false)
const newPatientForm = ref({
  name: '',
  gender: '여' as Gender,
  birth_date: '',
  phone: '',
  grade: 'normal' as PatientGrade,
  memo: '',
})

// 선택된 고객 편집 상태
const editForm = ref({
  name: '',
  gender: '' as Gender,
  birth_date: '',
  phone: '',
  grade: 'normal' as PatientGrade,
  memo: '',
})
const savingPatient = ref(false)

// 이 고객으로 새 예약 등록 모달
const bookingOpen = ref(false)

const patientStatsMap = computed(() => {
  const map = new Map<
    string,
    { total: number; completed: number; lastDate: string; nextDate: string }
  >()
  const today = getTodayISO()

  for (const r of store.reservations) {
    if (!r.patient_id) continue
    const cur = map.get(r.patient_id) || { total: 0, completed: 0, lastDate: '', nextDate: '' }
    if (r.confirm_status !== 'cancelled') {
      cur.total++
      if (r.treatment_status === 'completed') cur.completed++
      if (r.reservation_date <= today && r.reservation_date > cur.lastDate) {
        cur.lastDate = r.reservation_date
      }
      if (r.reservation_date >= today && (!cur.nextDate || r.reservation_date < cur.nextDate)) {
        cur.nextDate = r.reservation_date
      }
    }
    map.set(r.patient_id, cur)
  }
  return map
})

const filteredPatients = computed(() => {
  const q = search.value.trim().toLowerCase()
  return store.patients
    .filter((p) => {
      if (gradeFilter.value !== 'all' && p.grade !== gradeFilter.value) return false
      if (!q) return true
      const hay = `${p.name} ${p.phone} ${p.memo}`.toLowerCase()
      if (hay.includes(q)) return true
      // 해당 고객의 시술내용에서도 검색
      return store.reservations.some(
        (r) => r.patient_id === p.id && r.treatment.toLowerCase().includes(q),
      )
    })
    .sort((a, b) => {
      const aCount = patientStatsMap.value.get(a.id)?.total || 0
      const bCount = patientStatsMap.value.get(b.id)?.total || 0
      if (bCount !== aCount) return bCount - aCount
      return a.name.localeCompare(b.name, 'ko')
    })
})

const selectedPatient = computed<Patient | null>(
  () => store.patients.find((p) => p.id === selectedPatientId.value) || null,
)

const selectedHistory = computed(() => {
  if (!selectedPatient.value) return []
  const pid = selectedPatient.value.id
  const pname = selectedPatient.value.name.trim()
  return store.reservations
    .filter((r) => r.patient_id === pid || (!r.patient_id && r.patient_name.trim() === pname))
    .sort((a, b) => {
      if (a.reservation_date !== b.reservation_date) {
        return b.reservation_date.localeCompare(a.reservation_date)
      }
      return b.time_slot.localeCompare(a.time_slot)
    })
})

function selectPatient(p: Patient) {
  selectedPatientId.value = p.id
  editForm.value = {
    name: p.name,
    gender: p.gender,
    birth_date: p.birth_date,
    phone: p.phone,
    grade: p.grade,
    memo: p.memo,
  }
}

async function handleSavePatient() {
  if (!selectedPatient.value || !editForm.value.name.trim()) return
  savingPatient.value = true
  try {
    await store.savePatient(
      {
        ...editForm.value,
        phone: formatPhoneNumber(editForm.value.phone),
      },
      selectedPatient.value.id,
    )
    toast.success('고객 정보가 저장되었습니다.')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '고객 정보 저장에 실패했습니다.')
  } finally {
    savingPatient.value = false
  }
}

async function handleCreatePatient() {
  if (!newPatientForm.value.name.trim()) {
    toast.warning('고객명을 입력해주세요.')
    return
  }
  savingPatient.value = true
  try {
    await store.savePatient({
      ...newPatientForm.value,
      phone: formatPhoneNumber(newPatientForm.value.phone),
    })
    toast.success('신규 고객이 등록되었습니다.')
    newPatientOpen.value = false
    newPatientForm.value = {
      name: '',
      gender: '여',
      birth_date: '',
      phone: '',
      grade: 'normal',
      memo: '',
    }
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '고객 등록에 실패했습니다.')
  } finally {
    savingPatient.value = false
  }
}

async function handleDeletePatient(patient: Patient) {
  if (!window.confirm(`"${patient.name}" 고객을 고객 목록에서 삭제하시겠습니까?\n(기존 방문예약 기록은 유지됩니다.)`)) {
    return
  }
  try {
    await store.deletePatient(patient.id)
    if (selectedPatientId.value === patient.id) {
      selectedPatientId.value = null
    }
    toast.success(`"${patient.name}" 고객이 삭제되었습니다.`)
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '고객 삭제에 실패했습니다.')
  }
}
</script>

<template>
  <div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
    <!-- 좌측: 고객 목록 -->
    <div class="space-y-3 lg:col-span-7">
      <div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 class="text-base font-bold text-slate-900">고객 마스터 및 방문 이력</h1>
            <p class="text-xs text-slate-500">
              총 {{ store.patients.length }}명 등록 · 예약 등록 시 고객이 자동 연동됩니다.
            </p>
          </div>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            @click="newPatientOpen = true"
          >
            <UserPlus class="h-4 w-4" />
            신규 고객 등록
          </button>
        </div>

        <div class="mt-3 flex flex-wrap items-center gap-2">
          <div class="relative min-w-[200px] flex-1">
            <Search class="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              v-model="search"
              type="text"
              placeholder="고객명, 연락처, 시술명(예: 알리온, 유포톤) 검색..."
              class="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs outline-none focus:border-emerald-500 focus:bg-white"
            />
          </div>
          <div class="flex flex-wrap gap-1">
            <button
              v-for="g in [
                { id: 'all', label: '전체' },
                { id: 'royal', label: '로얄' },
                { id: 'gold', label: '골드' },
                { id: 'vip', label: 'VIP' },
                { id: 'normal', label: '일반' },
                { id: 'staff', label: '직원/지인' },
              ]"
              :key="g.id"
              type="button"
              class="rounded-full px-2.5 py-1 text-xs font-semibold transition"
              :class="
                gradeFilter === g.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              "
              @click="gradeFilter = g.id as 'all' | PatientGrade"
            >
              {{ g.label }}
            </button>
          </div>
        </div>
      </div>

      <div class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div class="overflow-x-auto">
          <table class="w-full border-collapse text-left text-xs">
            <thead>
              <tr class="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600">
                <th class="px-4 py-2.5">고객명</th>
                <th class="px-3 py-2.5">등급</th>
                <th class="px-3 py-2.5">연락처</th>
                <th class="px-3 py-2.5 text-center">총 예약 / 완료</th>
                <th class="px-3 py-2.5">최근 / 예정일</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-if="filteredPatients.length === 0">
                <td colspan="5" class="py-12 text-center text-slate-400">
                  검색 결과가 없습니다.
                </td>
              </tr>
              <tr
                v-for="p in filteredPatients"
                :key="p.id"
                class="cursor-pointer transition"
                :class="
                  selectedPatientId === p.id
                    ? 'bg-emerald-50/90'
                    : 'hover:bg-slate-50'
                "
                @click="selectPatient(p)"
              >
                <td class="px-4 py-3">
                  <div class="font-bold text-slate-900">
                    {{ p.name }}
                    <span v-if="p.gender" class="ml-1 font-normal text-slate-500">({{ p.gender }})</span>
                  </div>
                  <div v-if="p.memo" class="mt-0.5 max-w-[200px] truncate text-[11px] text-slate-500">
                    {{ p.memo }}
                  </div>
                </td>
                <td class="px-3 py-3">
                  <span
                    class="rounded-full px-2 py-0.5 text-[11px]"
                    :class="PATIENT_GRADE_META[p.grade].badgeClass"
                  >
                    {{ PATIENT_GRADE_META[p.grade].label }}
                  </span>
                </td>
                <td class="px-3 py-3 font-mono text-slate-600">{{ p.phone || '-' }}</td>
                <td class="px-3 py-3 text-center">
                  <span class="font-bold text-slate-900">{{ patientStatsMap.get(p.id)?.total || 0 }}</span>
                  <span class="text-slate-400"> / </span>
                  <span class="font-semibold text-sky-700">{{ patientStatsMap.get(p.id)?.completed || 0 }}</span>
                </td>
                <td class="px-3 py-3 text-[11px]">
                  <div v-if="patientStatsMap.get(p.id)?.nextDate" class="font-semibold text-emerald-700">
                    예정: {{ patientStatsMap.get(p.id)?.nextDate }}
                  </div>
                  <div v-if="patientStatsMap.get(p.id)?.lastDate" class="text-slate-500">
                    최근: {{ patientStatsMap.get(p.id)?.lastDate }}
                  </div>
                  <span
                    v-if="!patientStatsMap.get(p.id)?.nextDate && !patientStatsMap.get(p.id)?.lastDate"
                    class="text-slate-400"
                  >
                    이력 없음
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- 우측: 선택 고객 상세 & 타임라인 -->
    <div class="lg:col-span-5">
      <div
        v-if="!selectedPatient"
        class="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center"
      >
        <p class="text-sm font-semibold text-slate-600">좌측 목록에서 고객을 선택하세요</p>
        <p class="mt-1 text-xs text-slate-400">
          고객 기본 정보 수정과 과거~예정 시술 이력(회차 포함)을 한눈에 확인할 수 있습니다.
        </p>
      </div>

      <div v-else class="space-y-4">
        <!-- 고객 프로필 편집 카드 -->
        <div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div class="mb-3 flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <h2 class="text-base font-bold text-slate-900">{{ selectedPatient.name }}</h2>
              <span
                class="rounded-full px-2 py-0.5 text-[11px]"
                :class="PATIENT_GRADE_META[selectedPatient.grade].badgeClass"
              >
                {{ PATIENT_GRADE_META[selectedPatient.grade].label }}
              </span>
            </div>
            <button
              type="button"
              class="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              @click="bookingOpen = true"
            >
              <CalendarPlus class="h-3.5 w-3.5" />
              이 고객 예약 추가
            </button>
          </div>

          <div class="grid grid-cols-2 gap-2.5 text-xs">
            <div>
              <label class="mb-1 block font-semibold text-slate-600">고객명</label>
              <input
                v-model="editForm.name"
                type="text"
                class="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label class="mb-1 block font-semibold text-slate-600">등급</label>
              <select
                v-model="editForm.grade"
                class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 outline-none focus:border-emerald-500"
              >
                <option value="normal">일반</option>
                <option value="royal">로얄</option>
                <option value="gold">골드</option>
                <option value="vip">VIP</option>
                <option value="staff">직원/지인</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block font-semibold text-slate-600">성별</label>
              <select
                v-model="editForm.gender"
                class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 outline-none focus:border-emerald-500"
              >
                <option value="">미지정</option>
                <option value="여">여</option>
                <option value="남">남</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block font-semibold text-slate-600">생년월일</label>
              <input
                v-model="editForm.birth_date"
                type="text"
                placeholder="YYYY-MM-DD"
                class="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 outline-none focus:border-emerald-500"
              />
            </div>
            <div class="col-span-2">
              <label class="mb-1 block font-semibold text-slate-600">연락처</label>
              <div class="relative">
                <Phone class="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  v-model="editForm.phone"
                  type="text"
                  class="w-full rounded-lg border border-slate-300 py-1.5 pr-2.5 pl-8 outline-none focus:border-emerald-500"
                />
              </div>
            </div>
            <div class="col-span-2">
              <label class="mb-1 block font-semibold text-slate-600">고정 메모 (패키지/특이사항)</label>
              <textarea
                v-model="editForm.memo"
                rows="2"
                class="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div class="mt-3 flex items-center justify-between">
            <button
              v-if="auth.isAdmin"
              type="button"
              class="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
              @click="handleDeletePatient(selectedPatient)"
            >
              <Trash2 class="h-3.5 w-3.5" />
              고객 삭제
            </button>
            <span v-else />
            <button
              type="button"
              :disabled="savingPatient"
              class="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              @click="handleSavePatient"
            >
              <Save class="h-3.5 w-3.5" />
              정보 저장
            </button>
          </div>
        </div>

        <!-- 방문 & 시술 이력 타임라인 -->
        <div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <h3 class="mb-3 text-sm font-bold text-slate-900">
            방문 및 시술 이력 ({{ selectedHistory.length }}건)
          </h3>

          <div v-if="selectedHistory.length === 0" class="py-8 text-center text-xs text-slate-400">
            등록된 방문 예약 이력이 없습니다.
          </div>

          <div v-else class="max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
            <div
              v-for="item in selectedHistory"
              :key="item.id"
              class="rounded-xl border p-3 text-xs"
              :class="
                item.confirm_status === 'cancelled'
                  ? 'border-rose-100 bg-rose-50/40 opacity-75'
                  : 'border-slate-200 bg-slate-50/70'
              "
            >
              <div class="flex flex-wrap items-center justify-between gap-1">
                <div class="font-bold text-slate-900">
                  {{ item.reservation_date }} ({{ getKoreanWeekday(item.reservation_date) }})
                  <span class="ml-1 font-mono text-emerald-700">{{ item.time_slot }}</span>
                </div>
                <div class="flex items-center gap-1">
                  <span
                    v-if="item.confirm_status === 'confirmed'"
                    class="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800"
                  >
                    <CheckCircle2 class="h-3 w-3" /> 확정
                  </span>
                  <span
                    v-else-if="item.confirm_status === 'cancelled'"
                    class="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700"
                  >
                    <XCircle class="h-3 w-3" /> 취소
                  </span>
                  <span
                    v-else
                    class="inline-flex items-center gap-0.5 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600"
                  >
                    <Clock class="h-3 w-3" /> 대기
                  </span>

                  <span
                    v-if="item.treatment_status === 'completed'"
                    class="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800"
                  >
                    시술완료
                  </span>
                </div>
              </div>

              <div class="mt-1.5 font-medium text-slate-800">
                {{ item.treatment || '(시술내용 미기재)' }}
              </div>
              <div class="mt-1 flex flex-wrap gap-2 text-[11px] text-slate-500">
                <span v-if="item.referrer">예약자: {{ item.referrer }}</span>
                <span v-if="item.notes" class="text-rose-600">참고: {{ item.notes }}</span>
                <span
                  v-if="item.payment_note || item.is_prepaid"
                  class="rounded px-1.5 py-0.5"
                  :class="item.is_prepaid ? 'bg-yellow-200/80 font-semibold text-amber-950' : ''"
                >
                  결제: {{ item.payment_note || '선결제' }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 신규 고객 모달 -->
    <Teleport to="body">
      <div
        v-if="newPatientOpen"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        @mousedown.self="newPatientOpen = false"
      >
        <div class="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
          <h3 class="text-base font-bold text-slate-900">신규 고객 등록</h3>
          <form class="mt-4 space-y-3 text-xs" @submit.prevent="handleCreatePatient">
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="mb-1 block font-semibold text-slate-700">고객명 *</label>
                <input
                  v-model="newPatientForm.name"
                  required
                  type="text"
                  class="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label class="mb-1 block font-semibold text-slate-700">등급</label>
                <select
                  v-model="newPatientForm.grade"
                  class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
                >
                  <option value="normal">일반</option>
                  <option value="royal">로얄</option>
                  <option value="gold">골드</option>
                  <option value="vip">VIP</option>
                  <option value="staff">직원/지인</option>
                </select>
              </div>
              <div>
                <label class="mb-1 block font-semibold text-slate-700">성별</label>
                <select
                  v-model="newPatientForm.gender"
                  class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
                >
                  <option value="여">여</option>
                  <option value="남">남</option>
                  <option value="">미지정</option>
                </select>
              </div>
              <div>
                <label class="mb-1 block font-semibold text-slate-700">생년월일</label>
                <input
                  v-model="newPatientForm.birth_date"
                  type="text"
                  placeholder="1980-01-01"
                  class="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>
            </div>
            <div>
              <label class="mb-1 block font-semibold text-slate-700">연락처</label>
              <input
                v-model="newPatientForm.phone"
                type="text"
                placeholder="010-0000-0000"
                class="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label class="mb-1 block font-semibold text-slate-700">메모</label>
              <textarea
                v-model="newPatientForm.memo"
                rows="2"
                class="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
              />
            </div>
            <div class="flex justify-end gap-2 pt-2">
              <button
                type="button"
                class="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                @click="newPatientOpen = false"
              >
                취소
              </button>
              <button
                type="submit"
                :disabled="savingPatient"
                class="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                등록
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>

    <!-- 이 고객으로 바로 예약 등록 -->
    <ReservationModal
      :open="bookingOpen"
      :initial-date="getTodayISO()"
      :prefill-patient="selectedPatient"
      @close="bookingOpen = false"
    />
  </div>
</template>
