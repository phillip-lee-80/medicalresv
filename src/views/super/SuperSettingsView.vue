<script setup lang="ts">
import { ref, watch } from 'vue'
import { KeyRound, Save } from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'

const auth = useAuthStore()
const toast = useToastStore()

const loginId = ref(auth.user?.login_id || auth.user?.email || '')
const fullName = ref(auth.user?.full_name || '')
const newPassword = ref('')
const confirmPassword = ref('')
const saving = ref(false)

watch(
  () => auth.user,
  (u) => {
    if (u) {
      loginId.value = u.login_id || u.email
      fullName.value = u.full_name
    }
  },
  { immediate: true },
)

async function handleSave() {
  if (!loginId.value.trim() || !fullName.value.trim()) {
    toast.warning('아이디와 담당자명을 입력해주세요.')
    return
  }
  if (newPassword.value && newPassword.value !== confirmPassword.value) {
    toast.warning('새 비밀번호와 확인 비밀번호가 일치하지 않습니다.')
    return
  }
  if (newPassword.value && newPassword.value.length < 6) {
    toast.warning('비밀번호는 6자 이상으로 입력해주세요.')
    return
  }

  saving.value = true
  try {
    await auth.updateMyCredentials({
      login_id: loginId.value,
      full_name: fullName.value,
      new_password: newPassword.value || undefined,
    })
    newPassword.value = ''
    confirmPassword.value = ''
    toast.success('최고 관리자 계정 정보가 업데이트되었습니다.')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '계정 정보 저장에 실패했습니다.')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="mx-auto max-w-xl">
    <div class="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
      <h1 class="flex items-center gap-2 text-lg font-bold text-slate-900">
        <KeyRound class="h-5 w-5 text-purple-600" />
        최고 관리자 설정 (ID / PW 관리)
      </h1>
      <p class="mt-1 text-xs text-slate-500">
        영셀 병원 예약 관리 시스템 최고 관리자의 로그인 아이디와 비밀번호를 관리합니다.
      </p>

      <form class="mt-5 space-y-4 text-xs" @submit.prevent="handleSave">
        <div>
          <label class="mb-1 block font-semibold text-slate-700">관리자 아이디 (ID)</label>
          <input
            v-model="loginId"
            type="text"
            required
            class="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-purple-500"
          />
        </div>

        <div>
          <label class="mb-1 block font-semibold text-slate-700">담당자명</label>
          <input
            v-model="fullName"
            type="text"
            required
            class="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-purple-500"
          />
        </div>

        <div class="border-t border-slate-100 pt-4">
          <label class="mb-1 block font-semibold text-slate-700">새 비밀번호 (변경할 때만 입력)</label>
          <input
            v-model="newPassword"
            type="password"
            minlength="6"
            placeholder="변경하지 않으려면 비워두세요"
            class="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-purple-500"
          />
        </div>

        <div>
          <label class="mb-1 block font-semibold text-slate-700">새 비밀번호 확인</label>
          <input
            v-model="confirmPassword"
            type="password"
            placeholder="새 비밀번호 다시 입력"
            class="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-purple-500"
          />
        </div>

        <div class="flex justify-end pt-2">
          <button
            type="submit"
            :disabled="saving"
            class="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-purple-700 disabled:opacity-60"
          >
            <Save class="h-4 w-4" />
            {{ saving ? '저장 중...' : '변경사항 저장' }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
