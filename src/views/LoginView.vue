<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Lock, User, ShieldCheck } from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import { getRememberMePreference } from '@/lib/supabase'
import { updateDocumentMeta } from '@/utils/seo'
import type { Hospital } from '@/types'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

const loginId = ref('')
const password = ref('')
const rememberMe = ref(getRememberMePreference())
const submitting = ref(false)
const errorMessage = ref('')

const hospitalSlug = computed(() => (route.params.hospitalSlug as string | undefined)?.toLowerCase() || '')
const targetHospital = ref<Hospital | null>(null)
const loadingHospital = ref(false)
const hospitalNotFound = ref(false)

async function loadTargetHospital() {
  errorMessage.value = ''
  hospitalNotFound.value = false
  if (!hospitalSlug.value) {
    targetHospital.value = null
    return
  }
  loadingHospital.value = true
  try {
    const found = await auth.fetchHospitalBySlug(hospitalSlug.value)
    if (!found || !found.is_active) {
      targetHospital.value = null
      hospitalNotFound.value = true
    } else {
      targetHospital.value = found
      updateDocumentMeta({
        title: `${found.name} | 슈퍼셀 병원 예약 관리 시스템`,
        ogTitle: `${found.name} - 방문예약 관리`,
        description: `${found.name} 방문예약 보드 · 원무과 확정/시술 체크 · 고객 이력 관리`,
        appTitle: found.name,
      })
    }
  } finally {
    loadingHospital.value = false
  }
}

watch(hospitalSlug, () => {
  loadTargetHospital()
}, { immediate: true })

const brandTitle = computed(() =>
  targetHospital.value ? targetHospital.value.name : '슈퍼셀 병원 예약 관리 시스템',
)

const brandSubtitle = computed(() =>
  targetHospital.value ? '슈퍼셀 병원 예약 관리 시스템' : '병원별 통합 방문예약 관리 플랫폼',
)

const brandInitial = computed(() =>
  targetHospital.value ? targetHospital.value.name.trim().charAt(0) : '슈',
)

async function handleSubmit() {
  errorMessage.value = ''
  if (hospitalSlug.value && hospitalNotFound.value) {
    errorMessage.value = '등록되지 않았거나 운영 중지된 병원입니다.'
    return
  }

  submitting.value = true
  try {
    const profile = await auth.signIn(loginId.value, password.value, rememberMe.value)

    if (hospitalSlug.value) {
      if (profile.role === 'super_admin') {
        await auth.setActiveHospitalBySlug(hospitalSlug.value)
        toast.success(`${profile.full_name}님, ${targetHospital.value?.name || hospitalSlug.value} 보드로 이동합니다.`)
        router.push(`/${hospitalSlug.value}`)
        return
      }
      if (auth.currentHospital?.slug !== hospitalSlug.value) {
        await auth.signOut()
        errorMessage.value = '해당 병원에 소속된 계정이 아닙니다.'
        return
      }
      toast.success(`${profile.full_name}님, 환영합니다.`)
      router.push(`/${hospitalSlug.value}`)
      return
    }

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
        <img
          v-if="targetHospital?.logo_url"
          :src="targetHospital.logo_url"
          :alt="brandTitle"
          class="mx-auto mb-3 h-14 w-14 rounded-2xl border border-slate-200 object-cover shadow-md"
        />
        <div
          v-else
          class="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-2xl font-bold text-white shadow-md"
        >
          {{ brandInitial }}
        </div>
        <h1 class="text-2xl font-bold tracking-tight text-slate-900">{{ brandTitle }}</h1>
        <p class="mt-1 text-sm text-slate-500">{{ brandSubtitle }}</p>
      </div>

      <div class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div
          v-if="!auth.isSupabaseConfigured"
          class="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
        >
          Supabase 환경변수(.env)가 설정되지 않았습니다. 관리자에게 문의하세요.
        </div>

        <div
          v-else-if="hospitalSlug && hospitalNotFound && !loadingHospital"
          class="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
        >
          요청하신 병원 아이디(<code>/{{ hospitalSlug }}</code>)를 찾을 수 없거나 현재 운영 중지 상태입니다.
        </div>

        <form class="space-y-4" @submit.prevent="handleSubmit">
          <div>
            <label class="mb-1.5 block text-xs font-semibold text-slate-700">아이디</label>
            <div class="relative">
              <User class="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input
                v-model="loginId"
                type="text"
                required
                autocomplete="username"
                placeholder="아이디 입력"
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

          <div class="flex items-center justify-between">
            <label class="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 select-none">
              <input
                v-model="rememberMe"
                type="checkbox"
                class="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>로그인 유지</span>
            </label>
            <span class="text-[11px] text-slate-400">
              {{ rememberMe ? '브라우저를 닫아도 유지' : '창을 닫으면 자동 로그아웃' }}
            </span>
          </div>

          <div
            v-if="errorMessage"
            class="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
          >
            {{ errorMessage }}
          </div>

          <button
            type="submit"
            :disabled="submitting || !auth.isSupabaseConfigured || (Boolean(hospitalSlug) && hospitalNotFound)"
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
