<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Building2, Plus, Pencil, ExternalLink, X, Image as ImageIcon } from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import type { Hospital, UserProfile } from '@/types'

const auth = useAuthStore()
const toast = useToastStore()

const modalOpen = ref(false)
const editingHospital = ref<Hospital | null>(null)
const saving = ref(false)

const form = ref({
  name: '',
  slug: '',
  logo_url: '',
  is_active: true,
  admin_login_id: '',
  admin_email: '',
  admin_password: '',
  admin_name: '',
})

onMounted(async () => {
  await Promise.all([auth.fetchAllHospitals(), auth.fetchAllProfiles()])
})

const hospitalAdminMap = computed(() => {
  const map = new Map<string, UserProfile>()
  for (const p of auth.allProfiles) {
    if (p.hospital_id && p.role === 'admin' && !map.has(p.hospital_id)) {
      map.set(p.hospital_id, p)
    }
  }
  return map
})

function openCreateModal() {
  editingHospital.value = null
  form.value = {
    name: '',
    slug: '',
    logo_url: '',
    is_active: true,
    admin_login_id: '',
    admin_email: '',
    admin_password: '',
    admin_name: '',
  }
  modalOpen.value = true
}

function openEditModal(h: Hospital) {
  editingHospital.value = h
  const admin = hospitalAdminMap.value.get(h.id)
  form.value = {
    name: h.name,
    slug: h.slug,
    logo_url: h.logo_url || '',
    is_active: h.is_active,
    admin_login_id: admin?.login_id || '',
    admin_email: admin?.email || '',
    admin_password: '',
    admin_name: admin?.full_name || '',
  }
  modalOpen.value = true
}

function handleLogoUpload(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (file.size > 300 * 1024) {
    toast.warning('로고 이미지는 300KB 이하로 업로드하거나 이미지 URL을 입력해주세요.')
    return
  }
  const reader = new FileReader()
  reader.onload = () => {
    if (typeof reader.result === 'string') {
      form.value.logo_url = reader.result
    }
  }
  reader.readAsDataURL(file)
}

async function handleSubmit() {
  if (!form.value.name.trim() || !form.value.slug.trim()) {
    toast.warning('병원명과 병원 아이디(URL)를 입력해주세요.')
    return
  }
  if (!/^[a-z0-9-]+$/i.test(form.value.slug.trim())) {
    toast.warning('병원 아이디(URL)는 영문, 숫자, 하이픈(-)만 사용할 수 있습니다.')
    return
  }

  saving.value = true
  try {
    if (editingHospital.value) {
      const existingAdmin = hospitalAdminMap.value.get(editingHospital.value.id)
      await auth.updateHospital({
        id: editingHospital.value.id,
        name: form.value.name,
        slug: form.value.slug,
        logo_url: form.value.logo_url,
        is_active: form.value.is_active,
        admin_id: existingAdmin?.id || null,
        admin_name: form.value.admin_name,
        admin_email: form.value.admin_email,
        admin_password: form.value.admin_password,
      })
      toast.success('병원 정보가 수정되었습니다.')
    } else {
      if (!form.value.admin_email.trim() || !form.value.admin_password.trim()) {
        toast.warning('병원 관리자 이메일(또는 아이디)과 비밀번호를 입력해주세요.')
        return
      }
      await auth.createHospitalWithAdmin({
        name: form.value.name,
        slug: form.value.slug,
        logo_url: form.value.logo_url,
        admin_login_id: form.value.admin_login_id || form.value.admin_email,
        admin_email: form.value.admin_email,
        admin_password: form.value.admin_password,
        admin_name: form.value.admin_name,
      })
      toast.success(`"${form.value.name}" 병원과 관리자 계정이 생성되었습니다.`)
    }
    modalOpen.value = false
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '병원 저장에 실패했습니다.')
  } finally {
    saving.value = false
  }
}

const originPreview = window.location.origin + import.meta.env.BASE_URL
</script>

<template>
  <div class="space-y-5">
    <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
      <div>
        <h1 class="flex items-center gap-2 text-lg font-bold text-slate-900">
          <Building2 class="h-5 w-5 text-purple-600" />
          병원 관리
        </h1>
        <p class="mt-0.5 text-xs text-slate-500">
          병원을 등록하면 전용 URL(<code>{{ originPreview }}병원아이디/</code>)과 병원 관리자 계정이 즉시 생성됩니다.
        </p>
      </div>

      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-purple-700"
        @click="openCreateModal"
      >
        <Plus class="h-4 w-4" />
        새 병원 등록
      </button>
    </div>

    <!-- 병원 카드 목록 -->
    <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      <div
        v-for="h in auth.hospitals"
        :key="h.id"
        class="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
      >
        <div>
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-3">
              <img
                v-if="h.logo_url"
                :src="h.logo_url"
                :alt="h.name"
                class="h-11 w-11 rounded-xl border border-slate-200 object-cover"
              />
              <div
                v-else
                class="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-base font-bold text-white"
              >
                {{ h.name.trim().charAt(0) }}
              </div>
              <div>
                <h2 class="text-base font-bold text-slate-900">{{ h.name }}</h2>
                <div class="font-mono text-xs text-slate-500">/{{ h.slug }}/</div>
              </div>
            </div>

            <span
              class="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
              :class="h.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'"
            >
              {{ h.is_active ? '운영중' : '중지' }}
            </span>
          </div>

          <div class="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
            <div class="font-semibold text-slate-700">병원 관리자</div>
            <template v-if="hospitalAdminMap.get(h.id)">
              <div class="mt-1">
                담당자: <strong>{{ hospitalAdminMap.get(h.id)?.full_name }}</strong>
              </div>
              <div>
                아이디/이메일:
                <span class="font-mono">
                  {{ hospitalAdminMap.get(h.id)?.login_id || hospitalAdminMap.get(h.id)?.email }}
                </span>
              </div>
            </template>
            <div v-else class="mt-1 text-slate-400">등록된 관리자 정보 없음</div>
          </div>
        </div>

        <div class="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            class="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            @click="openEditModal(h)"
          >
            <Pencil class="h-3.5 w-3.5" />
            정보 수정
          </button>
          <RouterLink
            :to="`/${h.slug}`"
            class="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <span>예약 보드 열기</span>
            <ExternalLink class="h-3.5 w-3.5" />
          </RouterLink>
        </div>
      </div>
    </div>

    <!-- 병원 등록 / 수정 모달 -->
    <Teleport to="body">
      <div
        v-if="modalOpen"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        @mousedown.self="modalOpen = false"
      >
        <div class="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <div class="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4">
            <h2 class="text-base font-bold text-slate-900">
              {{ editingHospital ? '병원 정보 수정' : '새 병원 등록' }}
            </h2>
            <button
              type="button"
              class="rounded-lg p-1 text-slate-400 hover:bg-slate-200"
              @click="modalOpen = false"
            >
              <X class="h-5 w-5" />
            </button>
          </div>

          <form autocomplete="off" class="flex-1 space-y-4 overflow-y-auto p-5 text-xs" @submit.prevent="handleSubmit">
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label class="mb-1 block font-semibold text-slate-700">병원명 *</label>
                <input
                  v-model="form.name"
                  type="text"
                  required
                  placeholder="예: 봄드림 항노화센터"
                  class="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-purple-500"
                />
              </div>
              <div>
                <label class="mb-1 block font-semibold text-slate-700">병원 아이디 (URL 사용) *</label>
                <input
                  v-model="form.slug"
                  type="text"
                  required
                  placeholder="예: bomdream"
                  class="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-purple-500"
                />
              </div>
            </div>

            <div class="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              접속 URL 미리보기:
              <strong class="font-mono text-purple-700">{{ originPreview }}{{ form.slug || '병원아이디' }}/</strong>
            </div>

            <div>
              <label class="mb-1 flex items-center gap-1 font-semibold text-slate-700">
                <ImageIcon class="h-3.5 w-3.5" />
                <span>병원 로고 (선택 — 미입력 시 병원명 첫 글자 표시)</span>
              </label>
              <div class="flex items-center gap-2">
                <input
                  v-model="form.logo_url"
                  type="text"
                  placeholder="이미지 URL 입력 또는 우측 파일 선택"
                  class="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-purple-500"
                />
                <label class="cursor-pointer rounded-xl border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50">
                  파일 선택
                  <input type="file" accept="image/*" class="hidden" @change="handleLogoUpload" />
                </label>
              </div>
            </div>

            <div v-if="editingHospital" class="flex items-center gap-2">
              <input id="hosp-active" v-model="form.is_active" type="checkbox" class="h-4 w-4 rounded text-purple-600" />
              <label for="hosp-active" class="font-semibold text-slate-700">병원 운영 활성화</label>
            </div>

            <div class="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div class="font-bold text-slate-800">병원 관리자 계정</div>
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label class="mb-1 block font-semibold text-slate-700">담당자명 *</label>
                  <input
                    v-model="form.admin_name"
                    type="text"
                    required
                    placeholder="예: 홍길동 센터장"
                    class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-purple-500"
                  />
                </div>
                <div v-if="!editingHospital">
                  <label class="mb-1 block font-semibold text-slate-700">로그인 아이디</label>
                  <input
                    v-model="form.admin_login_id"
                    type="text"
                    autocomplete="off"
                    readonly
                    onfocus="this.removeAttribute('readonly')"
                    placeholder="미입력 시 이메일 사용"
                    class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label class="mb-1 block font-semibold text-slate-700">관리자 이메일주소 *</label>
                  <input
                    v-model="form.admin_email"
                    type="text"
                    required
                    autocomplete="off"
                    readonly
                    onfocus="this.removeAttribute('readonly')"
                    placeholder="admin@hospital.kr"
                    class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label class="mb-1 block font-semibold text-slate-700">
                    {{ editingHospital ? '비밀번호 변경 (변경 시만 입력)' : '비밀번호 *' }}
                  </label>
                  <input
                    v-model="form.admin_password"
                    type="password"
                    :required="!editingHospital"
                    minlength="6"
                    autocomplete="new-password"
                    readonly
                    onfocus="this.removeAttribute('readonly')"
                    placeholder="6자 이상 입력"
                    class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-purple-500"
                  />
                </div>
              </div>
            </div>

            <div class="flex justify-end gap-2 pt-2">
              <button
                type="button"
                class="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                @click="modalOpen = false"
              >
                취소
              </button>
              <button
                type="submit"
                :disabled="saving"
                class="rounded-xl bg-purple-600 px-5 py-2 text-sm font-semibold text-white hover:bg-purple-700 disabled:opacity-60"
              >
                {{ saving ? '저장 중...' : editingHospital ? '수정 저장' : '병원 등록' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>
  </div>
</template>
