import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import AppShell from '@/components/AppShell.vue'
import LoginView from '@/views/LoginView.vue'
import ScheduleView from '@/views/ScheduleView.vue'
import PatientsView from '@/views/PatientsView.vue'
import ImportExportView from '@/views/ImportExportView.vue'
import AdminView from '@/views/AdminView.vue'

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
      path: '/',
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
  if (!to.meta.public && !auth.isAuthenticated) {
    return { name: 'login' }
  }
  if (to.name === 'login' && auth.isAuthenticated) {
    return { name: 'schedule' }
  }
  return true
})

export default router
