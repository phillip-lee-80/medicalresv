import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import { DEMO_PROFILES } from '@/data/demoSeed'
import type { UserProfile, UserRole } from '@/types'

const DEMO_ROLE_STORAGE_KEY = 'bomdream_demo_role'
const DEMO_MODE_STORAGE_KEY = 'bomdream_demo_mode'

export const useAuthStore = defineStore('auth', () => {
  const user = ref<UserProfile | null>(null)
  const allProfiles = ref<UserProfile[]>([])
  const initialized = ref(false)
  const loading = ref(false)
  const demoMode = ref(!isSupabaseConfigured)

  const isAuthenticated = computed(() => Boolean(user.value))
  const role = computed<UserRole>(() => user.value?.role ?? 'staff')
  const isAdmin = computed(() => role.value === 'admin')
  const isDesk = computed(() => role.value === 'desk')
  const isStaff = computed(() => role.value === 'staff')

  // 시트 규칙 3번: 예약확정 및 시술여부란은 원무과(desk) 및 관리자(admin)만 체크 가능
  const canCheckStatus = computed(() => role.value === 'admin' || role.value === 'desk')
  const canManageNotices = computed(() => role.value === 'admin' || role.value === 'desk')
  const canManageUsers = computed(() => role.value === 'admin')
  const canImportData = computed(() => role.value === 'admin' || role.value === 'desk')

  function enterDemoMode(preferredRole?: UserRole) {
    demoMode.value = true
    localStorage.setItem(DEMO_MODE_STORAGE_KEY, '1')
    const savedRole = (preferredRole ||
      (localStorage.getItem(DEMO_ROLE_STORAGE_KEY) as UserRole | null) ||
      'admin') as UserRole
    const matched = DEMO_PROFILES.find((p) => p.role === savedRole) || DEMO_PROFILES[0]
    user.value = { ...matched }
    allProfiles.value = DEMO_PROFILES.map((p) => ({ ...p }))
    localStorage.setItem(DEMO_ROLE_STORAGE_KEY, matched.role)
  }

  function switchDemoRole(newRole: UserRole) {
    if (!demoMode.value) return
    const matched = allProfiles.value.find((p) => p.role === newRole) || DEMO_PROFILES[0]
    user.value = { ...matched }
    localStorage.setItem(DEMO_ROLE_STORAGE_KEY, matched.role)
  }

  async function fetchProfile(userId: string) {
    if (!supabase) return null
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single()

    if (error || !data) return null
    return data as UserProfile
  }

  async function fetchAllProfiles() {
    if (demoMode.value) {
      if (allProfiles.value.length === 0) {
        allProfiles.value = DEMO_PROFILES.map((p) => ({ ...p }))
      }
      return
    }
    if (!supabase) return
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: true })
    if (!error && data) {
      allProfiles.value = data as UserProfile[]
    }
  }

  async function initialize() {
    if (initialized.value) return
    loading.value = true
    try {
      if (!isSupabaseConfigured || !supabase) {
        enterDemoMode()
        return
      }

      // Supabase가 설정된 상태에서는 이전 데모 모드 플래그를 자동 해제하고 실서버 세션을 우선 확인
      localStorage.removeItem(DEMO_MODE_STORAGE_KEY)
      demoMode.value = false

      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (session?.user) {
        demoMode.value = false
        const profile = await fetchProfile(session.user.id)
        if (profile) {
          user.value = profile
          await fetchAllProfiles()
        }
      }

      supabase.auth.onAuthStateChange(async (_event, session) => {
        if (demoMode.value) return
        if (session?.user) {
          const profile = await fetchProfile(session.user.id)
          user.value = profile
          if (profile) await fetchAllProfiles()
        } else {
          user.value = null
          allProfiles.value = []
        }
      })
    } finally {
      loading.value = false
      initialized.value = true
    }
  }

  async function signIn(email: string, password: string) {
    if (!supabase) {
      throw new Error('Supabase 환경변수가 설정되지 않았습니다.')
    }
    loading.value = true
    try {
      demoMode.value = false
      localStorage.removeItem(DEMO_MODE_STORAGE_KEY)
      const { data, error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error
      if (data.user) {
        const profile = await fetchProfile(data.user.id)
        if (!profile) throw new Error('직원 프로필을 찾을 수 없습니다. 관리자에게 문의하세요.')
        if (!profile.is_active) {
          await supabase.auth.signOut()
          throw new Error('비활성화된 계정입니다. 관리자에게 문의하세요.')
        }
        user.value = profile
        await fetchAllProfiles()
      }
    } finally {
      loading.value = false
    }
  }

  async function signUp(email: string, password: string, fullName: string) {
    if (!supabase) {
      throw new Error('Supabase 환경변수가 설정되지 않았습니다.')
    }
    loading.value = true
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName },
          emailRedirectTo: `${window.location.origin}${import.meta.env.BASE_URL}`,
        },
      })
      if (error) throw error
      if (data.session && data.user) {
        demoMode.value = false
        localStorage.removeItem(DEMO_MODE_STORAGE_KEY)
        const profile = await fetchProfile(data.user.id)
        if (profile) {
          user.value = profile
          await fetchAllProfiles()
        }
        return { needsEmailConfirmation: false }
      }
      return { needsEmailConfirmation: true }
    } finally {
      loading.value = false
    }
  }

  async function signOut() {
    if (demoMode.value) {
      localStorage.removeItem(DEMO_MODE_STORAGE_KEY)
      user.value = null
      if (isSupabaseConfigured) {
        demoMode.value = false
      }
      return
    }
    if (supabase) {
      await supabase.auth.signOut()
    }
    user.value = null
    allProfiles.value = []
  }

  async function updateUserRole(profileId: string, newRole: UserRole) {
    if (!canManageUsers.value) {
      throw new Error('관리자 권한이 필요합니다.')
    }
    if (demoMode.value) {
      allProfiles.value = allProfiles.value.map((p) =>
        p.id === profileId ? { ...p, role: newRole } : p,
      )
      if (user.value?.id === profileId) {
        user.value = { ...user.value, role: newRole }
      }
      return
    }
    if (!supabase) return
    const { error } = await supabase
      .from('profiles')
      .update({ role: newRole })
      .eq('id', profileId)
    if (error) throw error
    await fetchAllProfiles()
    if (user.value?.id === profileId) {
      user.value = { ...user.value, role: newRole }
    }
  }

  async function toggleUserActive(profileId: string, isActive: boolean) {
    if (!canManageUsers.value) {
      throw new Error('관리자 권한이 필요합니다.')
    }
    if (demoMode.value) {
      allProfiles.value = allProfiles.value.map((p) =>
        p.id === profileId ? { ...p, is_active: isActive } : p,
      )
      return
    }
    if (!supabase) return
    const { error } = await supabase
      .from('profiles')
      .update({ is_active: isActive })
      .eq('id', profileId)
    if (error) throw error
    await fetchAllProfiles()
  }

  return {
    user,
    allProfiles,
    initialized,
    loading,
    demoMode,
    isSupabaseConfigured,
    isAuthenticated,
    role,
    isAdmin,
    isDesk,
    isStaff,
    canCheckStatus,
    canManageNotices,
    canManageUsers,
    canImportData,
    initialize,
    enterDemoMode,
    switchDemoRole,
    fetchAllProfiles,
    signIn,
    signUp,
    signOut,
    updateUserRole,
    toggleUserActive,
  }
})
