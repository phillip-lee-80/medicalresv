<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router'
import { LayoutDashboard, Building2, History, Settings, LogOut } from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { useReservationStore } from '@/stores/reservations'
import { ROLE_META } from '@/constants/clinic'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const store = useReservationStore()

const navItems = [
  { name: 'super-dashboard', label: '대시보드', to: '/super/dashboard', icon: LayoutDashboard },
  { name: 'super-hospitals', label: '병원관리', to: '/super/hospitals', icon: Building2 },
  { name: 'super-logs', label: '변경 히스토리', to: '/super/logs', icon: History },
  { name: 'super-settings', label: '관리자 설정', to: '/super/settings', icon: Settings },
]

async function handleLogout() {
  store.resetState()
  await auth.signOut()
  router.push('/login')
}
</script>

<template>
  <div class="flex min-h-screen flex-col bg-slate-50">
    <header class="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div class="mx-auto flex h-15 max-w-[1440px] items-center justify-between gap-4 px-4">
        <div class="flex items-center gap-6">
          <RouterLink to="/super/dashboard" class="flex items-center gap-2.5">
            <div
              class="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-purple-600 to-indigo-700 text-sm font-bold text-white shadow-xs"
            >
              슈
            </div>
            <div class="leading-tight">
              <div class="text-sm font-bold tracking-tight text-slate-900">슈퍼셀 병원 예약 관리 시스템</div>
              <div class="text-[11px] font-medium text-purple-600">통합 시스템 관리자 포털</div>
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
                  ? 'bg-purple-50 text-purple-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              "
            >
              <component :is="item.icon" class="h-4 w-4" />
              {{ item.label }}
            </RouterLink>
          </nav>
        </div>

        <div v-if="auth.user" class="flex items-center gap-2.5">
          <div class="hidden text-right sm:block">
            <div class="text-xs font-semibold text-slate-800">{{ auth.user.full_name }}</div>
            <div class="text-[11px] text-slate-500">ID: {{ auth.user.login_id || auth.user.email.split('@')[0] }}</div>
          </div>
          <span
            class="rounded-full border px-2.5 py-0.5 text-xs font-semibold"
            :class="ROLE_META.super_admin.badgeClass"
          >
            {{ ROLE_META.super_admin.label }}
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

      <nav class="flex border-t border-slate-100 bg-white px-2 py-1 md:hidden">
        <RouterLink
          v-for="item in navItems"
          :key="item.name"
          :to="item.to"
          class="flex flex-1 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[11px] font-medium"
          :class="route.name === item.name ? 'bg-purple-50 text-purple-700' : 'text-slate-500'"
        >
          <component :is="item.icon" class="h-4 w-4" />
          <span>{{ item.label }}</span>
        </RouterLink>
      </nav>
    </header>

    <main class="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5">
      <RouterView />
    </main>
  </div>
</template>
