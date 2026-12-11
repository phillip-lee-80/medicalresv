<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  CalendarDays,
  Users,
  FileSpreadsheet,
  ShieldCheck,
  LogOut,
  Wifi,
  Sparkles,
} from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { useReservationStore } from '@/stores/reservations'
import { useToastStore } from '@/stores/toast'
import { ROLE_META } from '@/constants/clinic'
import type { UserRole } from '@/types'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const store = useReservationStore()
const toast = useToastStore()

const navItems = [
  { name: 'schedule', label: '방문예약 보드', to: '/', icon: CalendarDays },
  { name: 'patients', label: '고객 이력', to: '/patients', icon: Users },
  { name: 'import', label: '시트 가져오기/내보내기', to: '/import', icon: FileSpreadsheet },
  { name: 'admin', label: '권한 · 설정', to: '/admin', icon: ShieldCheck },
]

const demoRoles: UserRole[] = ['admin', 'desk', 'staff']

function handleSwitchDemoRole(newRole: UserRole) {
  auth.switchDemoRole(newRole)
  toast.info(`데모 권한이 [${ROLE_META[newRole].label}](으)로 전환되었습니다.`)
}

async function handleLogout() {
  store.cleanupRealtime()
  await auth.signOut()
  router.push('/login')
}

onMounted(async () => {
  if (!store.loaded) {
    try {
      await store.fetchAll()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '데이터를 불러오는 중 오류가 발생했습니다.')
    }
  }
})

onUnmounted(() => {
  store.cleanupRealtime()
})
</script>

<template>
  <div class="flex min-h-screen flex-col bg-slate-50">
    <!-- 데모 모드 배너 (Supabase 미연결 시 즉시 역할별 테스트 가능) -->
    <div
      v-if="auth.demoMode"
      class="border-b border-amber-200 bg-amber-50/90 px-4 py-2 text-xs text-amber-900"
    >
      <div class="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <Sparkles class="h-3.5 w-3.5 text-amber-600" />
          <span>
            <strong>로컬 데모 모드</strong>로 실행 중입니다.
            <span class="hidden sm:inline">
              권한을 즉시 전환하며 원무과/일반직원 차이를 테스트할 수 있습니다. (.env에 Supabase 키 입력 시 실서버 연동)
            </span>
          </span>
        </div>
        <div class="flex items-center gap-1.5">
          <span class="font-medium text-amber-800">권한 체험:</span>
          <button
            v-for="r in demoRoles"
            :key="r"
            type="button"
            class="rounded-md px-2.5 py-1 text-xs font-semibold transition"
            :class="
              auth.role === r
                ? 'bg-amber-700 text-white shadow-xs'
                : 'bg-white text-amber-900 ring-1 ring-amber-300 hover:bg-amber-100'
            "
            @click="handleSwitchDemoRole(r)"
          >
            {{ ROLE_META[r].label }}
          </button>
        </div>
      </div>
    </div>

    <!-- 상단 네비게이션 -->
    <header class="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div class="mx-auto flex h-15 max-w-[1600px] items-center justify-between gap-4 px-4">
        <div class="flex items-center gap-6">
          <RouterLink to="/" class="flex items-center gap-2.5">
            <div
              class="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-sm font-bold text-white shadow-xs"
            >
              봄
            </div>
            <div class="leading-tight">
              <div class="text-sm font-bold tracking-tight text-slate-900">봄드림 항노화센터</div>
              <div class="text-[11px] font-medium text-slate-500">방문예약 관리 시스템</div>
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
          <!-- Supabase 실시간 연결 표시 -->
          <div
            v-if="!auth.demoMode"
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

          <!-- 사용자 정보 및 역할 배지 -->
          <div v-if="auth.user" class="flex items-center gap-2.5">
            <div class="hidden text-right sm:block">
              <div class="text-xs font-semibold text-slate-800">{{ auth.user.full_name }}</div>
              <div class="text-[11px] text-slate-500">{{ auth.user.email }}</div>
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
