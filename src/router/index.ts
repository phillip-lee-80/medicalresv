import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import AppShell from '@/components/AppShell.vue'
import SuperAdminLayout from '@/components/SuperAdminLayout.vue'
import LoginView from '@/views/LoginView.vue'
import ScheduleView from '@/views/ScheduleView.vue'
import PatientsView from '@/views/PatientsView.vue'
import ImportExportView from '@/views/ImportExportView.vue'
import AdminView from '@/views/AdminView.vue'
import SuperDashboardView from '@/views/super/SuperDashboardView.vue'
import SuperHospitalsView from '@/views/super/SuperHospitalsView.vue'
import SuperSettingsView from '@/views/super/SuperSettingsView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: LoginView,
      meta: { public: true },
    },
    // 시스템 최고 관리자 포털
    {
      path: '/super',
      component: SuperAdminLayout,
      meta: { superOnly: true },
      children: [
        {
          path: '',
          redirect: '/super/dashboard',
        },
        {
          path: 'dashboard',
          name: 'super-dashboard',
          component: SuperDashboardView,
        },
        {
          path: 'hospitals',
          name: 'super-hospitals',
          component: SuperHospitalsView,
        },
        {
          path: 'settings',
          name: 'super-settings',
          component: SuperSettingsView,
        },
      ],
    },
    // 병원별 경로: https://도메인주소/:hospitalSlug/
    {
      path: '/:hospitalSlug',
      component: AppShell,
      children: [
        {
          path: '',
          name: 'schedule',
          component: ScheduleView,
        },
        {
          path: 'patients',
          name: 'patients',
          component: PatientsView,
        },
        {
          path: 'import',
          name: 'import',
          component: ImportExportView,
        },
        {
          path: 'admin',
          name: 'admin',
          component: AdminView,
        },
      ],
    },
    // 루트 접근 시 로그인 상태에 따라 자동 분기
    {
      path: '/',
      name: 'root',
      redirect: () => {
        const auth = useAuthStore()
        if (!auth.isAuthenticated) return '/login'
        if (auth.isSuperAdmin) return '/super/dashboard'
        if (auth.currentHospital?.slug) return `/${auth.currentHospital.slug}`
        return '/login'
      },
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()
  if (!auth.initialized) {
    await auth.initialize()
  }

  if (to.meta.public) {
    if (to.name === 'login' && auth.isAuthenticated) {
      if (auth.isSuperAdmin) return '/super/dashboard'
      if (auth.currentHospital?.slug) return `/${auth.currentHospital.slug}`
    }
    return true
  }

  if (!auth.isAuthenticated) {
    return { name: 'login' }
  }

  if (to.meta.superOnly) {
    if (!auth.isSuperAdmin) {
      return auth.currentHospital?.slug ? `/${auth.currentHospital.slug}` : '/login'
    }
    return true
  }

  // 병원별 경로 접근 시 슬러그 확인 및 권한 격리
  const slug = to.params.hospitalSlug as string | undefined
  if (slug) {
    if (auth.isSuperAdmin) {
      // 최고 관리자가 특정 병원 보드를 열람하는 경우
      if (auth.currentHospital?.slug !== slug) {
        const found = await auth.setActiveHospitalBySlug(slug)
        if (!found) return '/super/hospitals'
      }
      return true
    }

    // 일반 병원 직원은 본인 소속 병원 URL로만 접근 가능
    if (auth.currentHospital?.slug && auth.currentHospital.slug !== slug) {
      return `/${auth.currentHospital.slug}`
    }
  }

  return true
})

export default router
