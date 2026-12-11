<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { Lock, Mail, User, Sparkles, ShieldCheck } from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import { ROLE_META } from '@/constants/clinic'
import type { UserRole } from '@/types'

const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

const mode = ref<'signin' | 'signup'>('signin')
const email = ref('')
const password = ref('')
const fullName = ref('')
const submitting = ref(false)
const infoMessage = ref('')
const errorMessage = ref('')

async function handleSubmit() {
  errorMessage.value = ''
  infoMessage.value = ''
  submitting.value = true
  try {
    if (mode.value === 'signin') {
      await auth.signIn(email.value.trim(), password.value)
      toast.success('로그인되었습니다.')
      router.push('/')
    } else {
      if (!fullName.value.trim()) {
        errorMessage.value = '직원 성함을 입력해주세요.'
        return
      }
      const res = await auth.signUp(email.value.trim(), password.value, fullName.value.trim())
      if (res.needsEmailConfirmation) {
        infoMessage.value =
          '가입 확인 이메일을 보냈습니다. 이메일 인증 후 로그인해주세요. (최초 가입 계정은 자동으로 관리자로 지정됩니다.)'
        mode.value = 'signin'
      } else {
        toast.success('회원가입 및 로그인되었습니다.')
        router.push('/')
      }
    }
  } catch (e) {
    errorMessage.value = e instanceof Error ? e.message : '인증 처리 중 오류가 발생했습니다.'
  } finally {
    submitting.value = false
  }
}

function handleStartDemo(role: UserRole) {
  auth.enterDemoMode(role)
  toast.info(`[${ROLE_META[role].label}] 데모 모드로 접속했습니다.`)
  router.push('/')
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center bg-gradient-to-br from-emerald-50 via-slate-50 to-amber-50/40 p-4">
    <div class="w-full max-w-md space-y-5">
      <div class="text-center">
        <div
          class="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-2xl font-bold text-white shadow-md"
        >
          봄
        </div>
        <h1 class="text-2xl font-bold tracking-tight text-slate-900">봄드림 항노화센터</h1>
        <p class="mt-1 text-sm text-slate-500">방문예약 관리 시스템 (직원 전용)</p>
      </div>

      <div class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div
          v-if="!auth.isSupabaseConfigured"
          class="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-900"
        >
          <p class="font-semibold">Supabase 환경변수(.env)가 아직 연결되지 않았습니다.</p>
          <p class="mt-1 text-amber-800">
            아래 <strong>데모 모드</strong> 버튼으로 모든 기능(원무과/일반직원 권한 분리, 시트 가져오기)을 즉시 체험하거나,
            <code class="rounded bg-amber-100 px-1 py-0.5">.env</code>에 Supabase URL/Key를 설정해주세요.
          </p>
        </div>

        <template v-if="auth.isSupabaseConfigured">
          <div class="mb-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-sm font-medium">
            <button
              type="button"
              class="rounded-lg py-2 transition"
              :class="mode === 'signin' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'"
              @click="mode = 'signin'"
            >
              직원 로그인
            </button>
            <button
              type="button"
              class="rounded-lg py-2 transition"
              :class="mode === 'signup' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'"
              @click="mode = 'signup'"
            >
              신규 직원 등록
            </button>
          </div>

          <form class="space-y-4" @submit.prevent="handleSubmit">
            <div v-if="mode === 'signup'">
              <label class="mb-1.5 block text-xs font-semibold text-slate-700">직원 성함 / 직책</label>
              <div class="relative">
                <User class="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  v-model="fullName"
                  type="text"
                  required
                  placeholder="예: 김원무 (원무과)"
                  class="w-full rounded-xl border border-slate-300 py-2.5 pr-3 pl-9 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </div>
            </div>

            <div>
              <label class="mb-1.5 block text-xs font-semibold text-slate-700">이메일</label>
              <div class="relative">
                <Mail class="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  v-model="email"
                  type="email"
                  required
                  placeholder="staff@bomdream.kr"
                  class="w-full rounded-xl border border-slate-300 py-2.5 pr-3 pl-9 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </div>
            </div>

            <div>
              <label class="mb-1.5 block text-xs font-semibold text-slate-700">비밀번호</label>
              <div class="relative">
                <Lock class="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  v-model="password"
                  type="password"
                  required
                  minlength="6"
                  placeholder="6자 이상 입력"
                  class="w-full rounded-xl border border-slate-300 py-2.5 pr-3 pl-9 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
              </div>
            </div>

            <div
              v-if="errorMessage"
              class="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
            >
              {{ errorMessage }}
            </div>
            <div
              v-if="infoMessage"
              class="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700"
            >
              {{ infoMessage }}
            </div>

            <button
              type="submit"
              :disabled="submitting"
              class="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {{ submitting ? '처리 중...' : mode === 'signin' ? '로그인' : '직원 계정 생성' }}
            </button>

            <p v-if="mode === 'signup'" class="text-center text-[11px] text-slate-500">
              최초 가입 1명은 자동으로 <strong>관리자</strong>가 되며, 이후 가입자는 <strong>일반 직원</strong>으로 등록됩니다.
            </p>
          </form>

          <div class="my-5 flex items-center gap-3">
            <div class="h-px flex-1 bg-slate-200" />
            <span class="text-xs text-slate-400">또는</span>
            <div class="h-px flex-1 bg-slate-200" />
          </div>
        </template>

        <div class="space-y-2.5">
          <div class="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Sparkles class="h-3.5 w-3.5 text-amber-500" />
            <span>권한별 데모 체험하기 (로컬 저장)</span>
          </div>
          <div class="grid grid-cols-3 gap-2">
            <button
              type="button"
              class="rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-2.5 text-center transition hover:bg-emerald-100"
              @click="handleStartDemo('admin')"
            >
              <div class="text-xs font-bold text-emerald-800">관리자</div>
              <div class="mt-0.5 text-[10px] text-emerald-700">전체 권한</div>
            </button>
            <button
              type="button"
              class="rounded-xl border border-sky-200 bg-sky-50/70 px-2.5 py-2.5 text-center transition hover:bg-sky-100"
              @click="handleStartDemo('desk')"
            >
              <div class="text-xs font-bold text-sky-800">원무과</div>
              <div class="mt-0.5 text-[10px] text-sky-700">확정·시술체크</div>
            </button>
            <button
              type="button"
              class="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2.5 text-center transition hover:bg-slate-100"
              @click="handleStartDemo('staff')"
            >
              <div class="text-xs font-bold text-slate-800">일반 직원</div>
              <div class="mt-0.5 text-[10px] text-slate-600">예약 등록/수정</div>
            </button>
          </div>
        </div>
      </div>

      <div class="flex items-center justify-center gap-1.5 text-xs text-slate-400">
        <ShieldCheck class="h-3.5 w-3.5" />
        <span>인증된 내부 직원만 고객 예약 정보에 접근할 수 있습니다.</span>
      </div>
    </div>
  </div>
</template>
