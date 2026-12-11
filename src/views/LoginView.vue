<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { Lock, User, ShieldCheck } from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'

const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

const loginId = ref('')
const password = ref('')
const submitting = ref(false)
const errorMessage = ref('')

async function handleSubmit() {
  errorMessage.value = ''
  submitting.value = true
  try {
    const profile = await auth.signIn(loginId.value, password.value)
    toast.success(`${profile.full_name}님, 환영합니다.`)
    if (profile.role === 'super_admin') {
      router.push('/super/dashboard')
    } else if (auth.currentHospital?.slug) {
      router.push(`/${auth.currentHospital.slug}`)
    } else {
      errorMessage.value = '소속 병원 정보를 찾을 수 없습니다.'
    }
  } catch (e) {
    errorMessage.value = e instanceof Error ? e.message : '로그인 처리 중 오류가 발생했습니다.'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center bg-gradient-to-br from-emerald-50 via-slate-50 to-purple-50/40 p-4">
    <div class="w-full max-w-md space-y-5">
      <div class="text-center">
        <div
          class="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-2xl font-bold text-white shadow-md"
        >
          영
        </div>
        <h1 class="text-2xl font-bold tracking-tight text-slate-900">영셀 병원 예약 관리 시스템</h1>
        <p class="mt-1 text-sm text-slate-500">병원별 통합 방문예약 관리 플랫폼</p>
      </div>

      <div class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div
          v-if="!auth.isSupabaseConfigured"
          class="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
        >
          Supabase 환경변수(.env)가 설정되지 않았습니다. 관리자에게 문의하세요.
        </div>

        <form class="space-y-4" @submit.prevent="handleSubmit">
          <div>
            <label class="mb-1.5 block text-xs font-semibold text-slate-700">아이디 (또는 이메일)</label>
            <div class="relative">
              <User class="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input
                v-model="loginId"
                type="text"
                required
                autocomplete="username"
                placeholder="아이디 또는 이메일 입력"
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
                autocomplete="current-password"
                placeholder="비밀번호 입력"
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

          <button
            type="submit"
            :disabled="submitting || !auth.isSupabaseConfigured"
            class="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {{ submitting ? '로그인 중...' : '로그인' }}
          </button>
        </form>
      </div>

      <div class="flex items-center justify-center gap-1.5 text-xs text-slate-400">
        <ShieldCheck class="h-3.5 w-3.5" />
        <span>발급받은 아이디와 비밀번호로 로그인해 주세요.</span>
      </div>
    </div>
  </div>
</template>
