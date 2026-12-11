import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { isSupabaseConfigured, setRememberMePreference, supabase } from '@/lib/supabase'
import type { Hospital, HospitalMonthlyStat, SuperDbOverview, UserProfile, UserRole } from '@/types'

export const useAuthStore = defineStore('auth', () => {
  const user = ref<UserProfile | null>(null)
  const currentHospital = ref<Hospital | null>(null)
  const hospitals = ref<Hospital[]>([])
  const allProfiles = ref<UserProfile[]>([])
  const initialized = ref(false)
  const loading = ref(false)

  const isAuthenticated = computed(() => Boolean(user.value))
  const role = computed<UserRole>(() => user.value?.role ?? 'staff')
  const isSuperAdmin = computed(() => role.value === 'super_admin')
  const isAdmin = computed(() => role.value === 'admin' || role.value === 'super_admin')
  const isDesk = computed(() => role.value === 'desk')
  const isStaff = computed(() => role.value === 'staff')

  // 시트 규칙 3번: 예약확정 및 시술여부란은 원무과(desk), 병원 관리자(admin), 최고 관리자만 체크 가능
  const canCheckStatus = computed(
    () => role.value === 'super_admin' || role.value === 'admin' || role.value === 'desk',
  )
  const canManageNotices = computed(
    () => role.value === 'super_admin' || role.value === 'admin' || role.value === 'desk',
  )
  const canManageUsers = computed(() => role.value === 'admin' || role.value === 'super_admin')
  const canImportData = computed(
    () => role.value === 'super_admin' || role.value === 'admin' || role.value === 'desk',
  )
  // 결제금액 · 소모품 사용 및 재고 관리는 일반직원(staff) 접근 불가
  const canAccessOperations = computed(
    () => role.value === 'super_admin' || role.value === 'admin' || role.value === 'desk',
  )

  const activeHospitalId = computed(() => currentHospital.value?.id ?? user.value?.hospital_id ?? null)

  async function fetchProfile(userId: string): Promise<UserProfile | null> {
    if (!supabase) return null
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single()
    if (error || !data) return null
    return data as UserProfile
  }

  async function fetchHospitalById(hospitalId: string): Promise<Hospital | null> {
    if (!supabase) return null
    const { data, error } = await supabase
      .from('hospitals')
      .select('*')
      .eq('id', hospitalId)
      .single()
    if (error || !data) return null
    return data as Hospital
  }

  async function fetchHospitalBySlug(slug: string): Promise<Hospital | null> {
    if (!supabase) return null
    const cleanSlug = slug.trim().toLowerCase()
    const { data, error } = await supabase
      .from('hospitals')
      .select('*')
      .eq('slug', cleanSlug)
      .single()
    if (error || !data) return null
    return data as Hospital
  }

  async function setActiveHospitalBySlug(slug: string): Promise<Hospital | null> {
    const found = await fetchHospitalBySlug(slug)
    if (found) {
      currentHospital.value = found
    }
    return found
  }

  async function fetchAllHospitals() {
    if (!supabase) return
    const { data, error } = await supabase
      .from('hospitals')
      .select('*')
      .order('created_at', { ascending: true })
    if (!error && data) {
      hospitals.value = data as Hospital[]
    }
  }

  async function fetchAllProfiles() {
    if (!supabase || !user.value) return
    let query = supabase.from('profiles').select('*').order('created_at', { ascending: true })
    if (user.value.role !== 'super_admin' && activeHospitalId.value) {
      query = query.eq('hospital_id', activeHospitalId.value)
    }
    const { data, error } = await query
    if (!error && data) {
      allProfiles.value = data as UserProfile[]
    }
  }

  async function hydrateSessionUser(userId: string) {
    const profile = await fetchProfile(userId)
    if (!profile || !profile.is_active) {
      user.value = null
      currentHospital.value = null
      allProfiles.value = []
      return null
    }
    user.value = profile
    if (profile.hospital_id) {
      currentHospital.value = await fetchHospitalById(profile.hospital_id)
    } else if (profile.role === 'super_admin') {
      await fetchAllHospitals()
    }
    await fetchAllProfiles()
    return profile
  }

  async function initialize() {
    if (initialized.value) return
    loading.value = true
    try {
      if (!isSupabaseConfigured || !supabase) return

      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (session?.user) {
        await hydrateSessionUser(session.user.id)
      }

      supabase.auth.onAuthStateChange(async (event, session) => {
        if (event === 'SIGNED_OUT') {
          user.value = null
          currentHospital.value = null
          allProfiles.value = []
        } else if (session?.user && (!user.value || user.value.id !== session.user.id)) {
          await hydrateSessionUser(session.user.id)
        }
      })
    } finally {
      loading.value = false
      initialized.value = true
    }
  }

  async function signIn(loginIdOrEmail: string, password: string, rememberMe = true): Promise<UserProfile> {
    if (!supabase) {
      throw new Error('Supabase가 설정되지 않았습니다. .env 파일을 확인해주세요.')
    }
    setRememberMePreference(rememberMe)
    loading.value = true
    try {
      const trimmed = loginIdOrEmail.trim()
      if (!trimmed || !password) {
        throw new Error('아이디와 비밀번호를 입력해주세요.')
      }

      // 1. 아이디 또는 이메일을 실제 auth.users 이메일로 변환
      const { data: resolvedEmail, error: rpcError } = await supabase.rpc('resolve_login_email', {
        p_login_id: trimmed,
      })

      if (rpcError) {
        throw new Error(rpcError.message)
      }

      const authEmail = (resolvedEmail as string | null) || (trimmed.includes('@') ? trimmed : '')
      if (!authEmail) {
        throw new Error('존재하지 않거나 비활성화된 아이디입니다.')
      }

      // 2. Supabase 로그인
      const { data, error } = await supabase.auth.signInWithPassword({
        email: authEmail,
        password,
      })
      if (error) {
        throw new Error('아이디 또는 비밀번호가 올바르지 않습니다.')
      }
      if (!data.user) {
        throw new Error('로그인 정보를 확인할 수 없습니다.')
      }

      const profile = await hydrateSessionUser(data.user.id)
      if (!profile) {
        await supabase.auth.signOut()
        throw new Error('비활성화되었거나 등록되지 않은 계정입니다.')
      }

      if (profile.role !== 'super_admin' && currentHospital.value && !currentHospital.value.is_active) {
        await supabase.auth.signOut()
        user.value = null
        currentHospital.value = null
        throw new Error('현재 중지된 병원 계정입니다. 시스템 관리자에게 문의하세요.')
      }

      return profile
    } finally {
      loading.value = false
    }
  }

  async function signOut() {
    if (supabase) {
      await supabase.auth.signOut()
    }
    user.value = null
    currentHospital.value = null
    allProfiles.value = []
  }

  // ============================================================================
  // 최고 관리자(super_admin) 전용 기능
  // ============================================================================

  async function createHospitalWithAdmin(payload: {
    name: string
    slug: string
    logo_url: string
    admin_login_id: string
    admin_password: string
    admin_name: string
  }) {
    if (!supabase || !isSuperAdmin.value) {
      throw new Error('최고 관리자 권한이 필요합니다.')
    }
    const cleanId = payload.admin_login_id.trim().toLowerCase()
    const internalEmail = cleanId.includes('@') ? cleanId : `${cleanId}@youngcell.local`
    const { data, error } = await supabase.rpc('admin_create_hospital_with_admin', {
      p_name: payload.name,
      p_slug: payload.slug,
      p_logo_url: payload.logo_url,
      p_admin_login_id: cleanId,
      p_admin_email: internalEmail,
      p_admin_password: payload.admin_password,
      p_admin_name: payload.admin_name,
    })
    if (error) throw new Error(error.message)
    await Promise.all([fetchAllHospitals(), fetchAllProfiles()])
    return data as string
  }

  async function updateHospital(payload: {
    id: string
    name: string
    slug: string
    logo_url: string
    is_active: boolean
    admin_id?: string | null
    admin_name?: string
    admin_login_id?: string
    admin_password?: string
  }) {
    if (!supabase || !isSuperAdmin.value) {
      throw new Error('최고 관리자 권한이 필요합니다.')
    }
    const { error } = await supabase.rpc('admin_update_hospital', {
      p_hospital_id: payload.id,
      p_name: payload.name,
      p_slug: payload.slug,
      p_logo_url: payload.logo_url,
      p_is_active: payload.is_active,
      p_admin_id: payload.admin_id || null,
      p_admin_name: payload.admin_name || null,
      p_admin_login_id: payload.admin_login_id || null,
      p_admin_password: payload.admin_password || null,
    })
    if (error) throw new Error(error.message)
    await Promise.all([fetchAllHospitals(), fetchAllProfiles()])
  }

  async function fetchMonthlyHospitalStats(month: string): Promise<HospitalMonthlyStat[]> {
    if (!supabase || !isSuperAdmin.value) return []
    const { data, error } = await supabase.rpc('super_admin_monthly_stats', {
      p_month: month,
    })
    if (error) throw new Error(error.message)
    return (data || []) as HospitalMonthlyStat[]
  }

  async function fetchSuperDbOverview(): Promise<SuperDbOverview | null> {
    if (!supabase || !isSuperAdmin.value) return null
    const { data, error } = await supabase.rpc('super_admin_db_overview')
    if (error) throw new Error(error.message)
    const rows = (data || []) as SuperDbOverview[]
    return rows[0] || null
  }

  async function hasGithubDeployToken(): Promise<boolean> {
    if (!supabase || !isSuperAdmin.value) return false
    const { data, error } = await supabase.rpc('has_github_deploy_token')
    if (error) return false
    return Boolean(data)
  }

  async function saveGithubDeployToken(token: string) {
    if (!supabase || !isSuperAdmin.value) {
      throw new Error('최고 관리자 권한이 필요합니다.')
    }
    const { error } = await supabase.rpc('save_github_deploy_token', { p_token: token })
    if (error) throw new Error(error.message)
  }

  async function triggerGithubPagesDeploy(): Promise<boolean> {
    if (!supabase || !isSuperAdmin.value) return false
    const { data, error } = await supabase.rpc('trigger_github_pages_deploy')
    if (error) throw new Error(error.message)
    return Boolean(data)
  }

  // ============================================================================
  // 병원 관리자(admin) 멤버 및 본인 계정 관리 기능
  // ============================================================================

  async function createMember(payload: {
    full_name: string
    login_id: string
    password: string
    role: 'desk' | 'staff'
  }) {
    if (!supabase || !canManageUsers.value || !activeHospitalId.value) {
      throw new Error('병원 관리자 권한이 필요합니다.')
    }
    const { error } = await supabase.rpc('admin_create_member', {
      p_hospital_id: activeHospitalId.value,
      p_full_name: payload.full_name,
      p_login_id: payload.login_id,
      p_password: payload.password,
      p_role: payload.role,
    })
    if (error) throw new Error(error.message)
    await fetchAllProfiles()
  }

  async function updateMember(payload: {
    id: string
    full_name: string
    login_id: string
    role: 'desk' | 'staff' | 'admin'
    is_active: boolean
    new_password?: string
  }) {
    if (!supabase || !canManageUsers.value) {
      throw new Error('병원 관리자 권한이 필요합니다.')
    }
    const { error } = await supabase.rpc('admin_update_member', {
      p_member_id: payload.id,
      p_full_name: payload.full_name,
      p_login_id: payload.login_id,
      p_role: payload.role,
      p_is_active: payload.is_active,
      p_new_password: payload.new_password || null,
    })
    if (error) throw new Error(error.message)
    await fetchAllProfiles()
  }

  async function updateMyCredentials(payload: {
    login_id: string
    full_name: string
    new_password?: string
  }) {
    if (!supabase || !user.value) {
      throw new Error('로그인이 필요합니다.')
    }
    const { error } = await supabase.rpc('update_my_credentials', {
      p_login_id: payload.login_id,
      p_full_name: payload.full_name,
      p_new_password: payload.new_password || null,
    })
    if (error) throw new Error(error.message)
    const refreshed = await fetchProfile(user.value.id)
    if (refreshed) {
      user.value = refreshed
    }
    await fetchAllProfiles()
  }

  return {
    user,
    currentHospital,
    hospitals,
    allProfiles,
    initialized,
    loading,
    isSupabaseConfigured,
    isAuthenticated,
    role,
    isSuperAdmin,
    isAdmin,
    isDesk,
    isStaff,
    canCheckStatus,
    canManageNotices,
    canManageUsers,
    canImportData,
    canAccessOperations,
    activeHospitalId,
    initialize,
    signIn,
    signOut,
    fetchHospitalBySlug,
    setActiveHospitalBySlug,
    fetchAllHospitals,
    fetchAllProfiles,
    createHospitalWithAdmin,
    updateHospital,
    fetchMonthlyHospitalStats,
    fetchSuperDbOverview,
    hasGithubDeployToken,
    saveGithubDeployToken,
    triggerGithubPagesDeploy,
    createMember,
    updateMember,
    updateMyCredentials,
  }
})
