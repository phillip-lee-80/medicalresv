<script setup lang="ts">
import { computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  CalendarDays,
  Users,
  FileSpreadsheet,
  ShieldCheck,
  LogOut,
  Wifi,
  ArrowLeft,
  Coins,
} from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { useReservationStore } from '@/stores/reservations'
import { useToastStore } from '@/stores/toast'
import { ROLE_META } from '@/constants/clinic'
import { updateDocumentMeta } from '@/utils/seo'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const store = useReservationStore()
const toast = useToastStore()

const hospitalSlug = computed(
  () => (route.params.hospitalSlug as string) || auth.currentHospital?.slug || '',
)

const hospitalName = computed(() => auth.currentHospital?.name || '슈퍼셀 병원')
const hospitalLogoUrl = computed(() => auth.currentHospital?.logo_url || '')
const hospitalInitial = computed(() => hospitalName.value.trim().charAt(0) || '병')

const navItems = computed(() => {
  const base = `/${hospitalSlug.value}`
  const items = [
    { name: 'schedule', label: '방문예약 보드', to: base, icon: CalendarDays },
    { name: 'patients', label: '고객 이력', to: `${base}/patients`, icon: Users },
  ]
  if (auth.canAccessOperations) {
    items.push({ name: 'operations', label: '운영 · 소모품', to: `${base}/operations`, icon: Coins })
  }
  items.push({ name: 'import', label: '시트 가져오기/내보내기', to: `${base}/import`, icon: FileSpreadsheet })
  if (auth.isAdmin) {
    items.push({ name: 'admin', label: '관리 설정', to: `${base}/admin`, icon: ShieldCheck })
  }
  return items
})

async function loadHospitalData() {
  if (!auth.activeHospitalId) return
  try {
    await store.fetchAll()
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '데이터를 불러오는 중 오류가 발생했습니다.')
  }
}

watch(
  () => auth.currentHospital,
  (hospital) => {
    if (hospital) {
      updateDocumentMeta({
        title: `${hospital.name} | 슈퍼셀 병원 예약 관리 시스템`,
        ogTitle: `${hospital.name} - 방문예약 관리`,
        description: `${hospital.name} 방문예약 보드 · 원무과 확정/시술 체크 · 고객 이력 관리`,
        appTitle: hospital.name,
      })
    }
  },
  { immediate: true },
)

watch(
  () => auth.activeHospitalId,
  () => {
    loadHospitalData()
  },
)

onMounted(() => {
  loadHospitalData()
})

onUnmounted(() => {
  store.cleanupRealtime()
})

async function handleLogout() {
  const slug = hospitalSlug.value
  store.resetState()
  await auth.signOut()
  router.push(slug ? `/${slug}/login` : '/login')
}
</script>

<template>
  <div class="flex min-h-screen flex-col bg-slate-50">
    <!-- 상단 네비게이션 -->
    <header class="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div class="mx-auto flex h-15 max-w-[1600px] items-center justify-between gap-4 px-4">
        <div class="flex items-center gap-6">
          <RouterLink :to="`/${hospitalSlug}`" class="flex items-center gap-2.5">
            <img
              v-if="hospitalLogoUrl"
              :src="hospitalLogoUrl"
              :alt="hospitalName"
              class="h-9 w-9 rounded-xl border border-slate-200 object-cover shadow-xs"
            />
            <div
              v-else
              class="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-sm font-bold text-white shadow-xs"
            >
              {{ hospitalInitial }}
            </div>
            <div class="leading-tight">
              <div class="text-sm font-bold tracking-tight text-slate-900">{{ hospitalName }}</div>
              <div class="text-[11px] font-medium text-slate-500">슈퍼셀 병원 예약 관리 시스템</div>
            </div>
          </RouterLink>

          <nav class="hidden items-center gap-1 md:flex">
            <RouterLink
              v-for="item in navItems"
              :key="item.name"
              :to="item.to"
              class="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition"
              :class="
                route.name === item.name
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              "
            >
              <component :is="item.icon" class="h-4 w-4" />
              {{ item.label }}
            </RouterLink>
          </nav>
        </div>

        <div class="flex items-center gap-3">
          <RouterLink
            v-if="auth.isSuperAdmin"
            to="/super/dashboard"
            class="hidden items-center gap-1 rounded-lg border border-purple-200 bg-purple-50 px-2.5 py-1.5 text-xs font-semibold text-purple-700 hover:bg-purple-100 sm:inline-flex"
          >
            <ArrowLeft class="h-3.5 w-3.5" />
            통합 관리자
          </RouterLink>

          <div
            class="hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium lg:flex"
            :class="
              store.realtimeConnected
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-slate-100 text-slate-500'
            "
          >
            <Wifi class="h-3.5 w-3.5" />
            <span>{{ store.realtimeConnected ? '실시간 동기화 중' : '연결 대기' }}</span>
          </div>

          <div v-if="auth.user" class="flex items-center gap-2.5">
            <div class="hidden text-right sm:block">
              <div class="text-xs font-semibold text-slate-800">{{ auth.user.full_name }}</div>
              <div class="text-[11px] text-slate-500">
                ID: {{ auth.user.login_id || auth.user.email.split('@')[0] }}
              </div>
            </div>
            <span
              class="rounded-full border px-2.5 py-0.5 text-xs font-semibold"
              :class="ROLE_META[auth.role].badgeClass"
            >
              {{ ROLE_META[auth.role].label }}
            </span>
            <button
              type="button"
              title="로그아웃"
              class="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              @click="handleLogout"
            >
              <LogOut class="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <!-- 모바일 하단 네비게이션 -->
      <nav class="flex border-t border-slate-100 bg-white px-2 py-1 md:hidden">
        <RouterLink
          v-for="item in navItems"
          :key="item.name"
          :to="item.to"
          class="flex flex-1 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[11px] font-medium"
          :class="route.name === item.name ? 'bg-emerald-50 text-emerald-700' : 'text-slate-500'"
        >
          <component :is="item.icon" class="h-4 w-4" />
          <span class="truncate">{{ item.label.split(' ')[0] }}</span>
        </RouterLink>
      </nav>
    </header>

    <main class="mx-auto w-full max-w-[1600px] flex-1 px-3 py-4 sm:px-4 lg:px-6">
      <RouterView />
    </main>
  </div>
</template>
