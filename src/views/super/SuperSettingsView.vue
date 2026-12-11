<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { KeyRound, Save, Rocket, CheckCircle2, AlertCircle } from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'

const auth = useAuthStore()
const toast = useToastStore()

const loginId = ref(auth.user?.login_id || auth.user?.email || '')
const fullName = ref(auth.user?.full_name || '')
const newPassword = ref('')
const confirmPassword = ref('')
const saving = ref(false)

// GitHub Pages 자동 재배포 연동
const hasDeployToken = ref(false)
const deployTokenInput = ref('')
const savingToken = ref(false)
const testingDeploy = ref(false)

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

onMounted(async () => {
  hasDeployToken.value = await auth.hasGithubDeployToken()
})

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

async function handleSaveDeployToken() {
  savingToken.value = true
  try {
    await auth.saveGithubDeployToken(deployTokenInput.value)
    hasDeployToken.value = await auth.hasGithubDeployToken()
    deployTokenInput.value = ''
    toast.success(
      hasDeployToken.value
        ? '자동 재배포 토큰이 안전하게 저장되었습니다.'
        : '자동 재배포 토큰이 해제되었습니다.',
    )
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '토큰 저장에 실패했습니다.')
  } finally {
    savingToken.value = false
  }
}

async function handleTestDeploy() {
  testingDeploy.value = true
  try {
    const ok = await auth.triggerGithubPagesDeploy()
    if (ok) {
      toast.success('GitHub Actions 재배포 요청을 전송했습니다! (1~2분 후 반영)')
    } else {
      toast.warning('토큰이 설정되지 않았거나 pg_net 확장이 비활성화되어 있습니다.')
    }
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '재배포 요청에 실패했습니다.')
  } finally {
    testingDeploy.value = false
  }
}
</script>

<template>
  <div class="mx-auto max-w-xl space-y-5">
    <!-- 1. 최고 관리자 ID / PW 설정 -->
    <div class="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
      <h1 class="flex items-center gap-2 text-lg font-bold text-slate-900">
        <KeyRound class="h-5 w-5 text-purple-600" />
        최고 관리자 설정 (ID / PW 관리)
      </h1>
      <p class="mt-1 text-xs text-slate-500">
        슈퍼셀 병원 예약 관리 시스템 최고 관리자의 로그인 아이디와 비밀번호를 관리합니다.
      </p>

      <form autocomplete="off" class="mt-5 space-y-4 text-xs" @submit.prevent="handleSave">
        <div>
          <label class="mb-1 block font-semibold text-slate-700">관리자 아이디 (ID)</label>
          <input
            v-model="loginId"
            type="text"
            required
            autocomplete="off"
            readonly
            onfocus="this.removeAttribute('readonly')"
            class="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-purple-500"
          />
        </div>

        <div>
          <label class="mb-1 block font-semibold text-slate-700">담당자명</label>
          <input
            v-model="fullName"
            type="text"
            required
            autocomplete="off"
            class="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-purple-500"
          />
        </div>

        <div class="border-t border-slate-100 pt-4">
          <label class="mb-1 block font-semibold text-slate-700">새 비밀번호 (변경할 때만 입력)</label>
          <input
            v-model="newPassword"
            type="password"
            minlength="6"
            autocomplete="new-password"
            readonly
            onfocus="this.removeAttribute('readonly')"
            placeholder="변경하지 않으려면 비워두세요"
            class="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-purple-500"
          />
        </div>

        <div>
          <label class="mb-1 block font-semibold text-slate-700">새 비밀번호 확인</label>
          <input
            v-model="confirmPassword"
            type="password"
            autocomplete="new-password"
            readonly
            onfocus="this.removeAttribute('readonly')"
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

    <!-- 2. 병원 추가/수정 시 자동 OG 재배포 설정 -->
    <div class="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
      <div class="flex items-start justify-between gap-3">
        <div>
          <h2 class="flex items-center gap-2 text-base font-bold text-slate-900">
            <Rocket class="h-5 w-5 text-emerald-600" />
            병원 변경 시 자동 재배포 연동
          </h2>
          <p class="mt-1 text-xs leading-relaxed text-slate-500">
            병원을 새로 등록하거나 병원명/URL을 수정할 때 수동으로 GitHub Actions를 누르지 않아도,
            DB 트리거가 자동으로 <strong>Deploy to GitHub Pages</strong> 워크플로우를 실행해 병원별 OG 메타태그를 최신화합니다.
          </p>
        </div>

        <span
          class="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold"
          :class="hasDeployToken ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'"
        >
          <CheckCircle2 v-if="hasDeployToken" class="h-3.5 w-3.5" />
          <AlertCircle v-else class="h-3.5 w-3.5" />
          {{ hasDeployToken ? '연동됨' : '미설정' }}
        </span>
      </div>

      <div class="mt-4 space-y-3 text-xs">
        <div class="rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-600">
          GitHub <strong>Settings → Developer settings → Personal access tokens → Fine-grained tokens</strong>에서
          <code>medicalresv</code> 리포지토리의 <strong>Actions (Read and write)</strong> 권한만 가진 토큰을 생성해 입력하면 됩니다.
          (저장된 토큰은 서버 비공개 테이블에만 보관되며 브라우저로 다시 조회되지 않습니다.)
        </div>

        <form autocomplete="off" class="flex gap-2" @submit.prevent="handleSaveDeployToken">
          <input
            v-model="deployTokenInput"
            type="password"
            autocomplete="new-password"
            readonly
            onfocus="this.removeAttribute('readonly')"
            :placeholder="hasDeployToken ? '새 토큰으로 교체 (비우고 저장 시 해제)' : 'github_pat_... 토큰 입력'"
            class="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            :disabled="savingToken"
            class="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {{ savingToken ? '저장 중...' : '토큰 저장' }}
          </button>
        </form>

        <div v-if="hasDeployToken" class="flex justify-end">
          <button
            type="button"
            :disabled="testingDeploy"
            class="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            @click="handleTestDeploy"
          >
            <Rocket class="h-3.5 w-3.5" />
            {{ testingDeploy ? '요청 중...' : '지금 재배포 테스트 실행' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
