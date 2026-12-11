import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import AppShell from '@/components/AppShell.vue'
import SuperAdminLayout from '@/components/SuperAdminLayout.vue'
import LoginView from '@/views/LoginView.vue'
import ScheduleView from '@/views/ScheduleView.vue'
import PatientsView from '@/views/PatientsView.vue'
import OperationsView from '@/views/OperationsView.vue'
import ImportExportView from '@/views/ImportExportView.vue'
import AdminView from '@/views/AdminView.vue'
import SuperDashboardView from '@/views/super/SuperDashboardView.vue'
import SuperHospitalsView from '@/views/super/SuperHospitalsView.vue'
import SuperLogsView from '@/views/super/SuperLogsView.vue'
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
    {
      path: '/:hospitalSlug/login',
      name: 'hospital-login',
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
          path: 'logs',
          name: 'super-logs',
          component: SuperLogsView,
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
          path: 'operations',
          name: 'operations',
          component: OperationsView,
          meta: { operationsOnly: true },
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

  const slug = to.params.hospitalSlug as string | undefined

  if (to.meta.public) {
    if ((to.name === 'login' || to.name === 'hospital-login') && auth.isAuthenticated) {
      if (auth.isSuperAdmin) {
        return slug ? `/${slug}` : '/super/dashboard'
      }
      if (auth.currentHospital?.slug) return `/${auth.currentHospital.slug}`
    }
    return true
  }

  if (!auth.isAuthenticated) {
    return slug ? `/${slug}/login` : { name: 'login' }
  }

  if (to.meta.superOnly) {
    if (!auth.isSuperAdmin) {
      return auth.currentHospital?.slug ? `/${auth.currentHospital.slug}` : '/login'
    }
    return true
  }

  // 결제금액·소모품 화면은 일반직원(staff) URL 직접 접근도 완전 차단
  if (to.meta.operationsOnly && !auth.canAccessOperations) {
    return slug ? `/${slug}` : '/'
  }

  // 병원별 경로 접근 시 슬러그 확인 및 권한 격리
  if (slug) {
    if (auth.isSuperAdmin) {
      if (auth.currentHospital?.slug !== slug) {
        const found = await auth.setActiveHospitalBySlug(slug)
        if (!found) return '/super/hospitals'
      }
      return true
    }

    if (auth.currentHospital?.slug && auth.currentHospital.slug !== slug) {
      return `/${auth.currentHospital.slug}`
    }
  }

  return true
})

export default router
