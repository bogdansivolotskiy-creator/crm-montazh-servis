import { useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import Login from './components/Login'
import ProjectsSection from './components/ProjectsSection'
import LargeProjectsSection from './components/LargeProjectsSection'
import ClientsSection from './components/ClientsSection'
import CalendarSection from './components/CalendarSection'
import TeamSection from './components/TeamSection'
import PhotosSection from './components/PhotosSection'
import VehiclesSection from './components/VehiclesSection'
import WarehouseSection from './components/WarehouseSection'
import FinanceSection from './components/FinanceSection'
import DocumentsSection from './components/DocumentsSection'
import { StaffManagement } from './components/StaffManagement'
import {
  DEFAULT_ROLE_PERMISSIONS,
  ROLE_LABELS,
  type CrmModuleKey,
  type RolePermissions,
  type SystemRole,
} from './constants/roles'
import {
  computeEffectivePermissions,
  type PermissionOverrides,
} from './utils/effectivePermissions'

interface UserProfile {
  id: string
  full_name: string
  role: SystemRole | string
  additional_roles?: SystemRole[] | null
  permission_overrides?: PermissionOverrides | null
  company_id?: string | null
  is_active?: boolean | null
  language?: string | null
  currency?: string | null
}

type ActiveModule = CrmModuleKey

const SHARED_MODULES: {
  id: Exclude<ActiveModule, 'large_projects' | 'quick_requests'>
  title: string
  subtitle: string
}[] = [
  { id: 'clients', title: 'Клієнти', subtitle: 'База замовників та історія' },
  { id: 'calendar', title: 'Календар', subtitle: 'Графік робіт та виїздів' },
  { id: 'team', title: 'Команда', subtitle: 'Працівники, ставки та табель' },
  { id: 'vehicles', title: 'Транспорт', subtitle: 'Авто, пробіг, заправки та ТО' },
  { id: 'warehouse', title: 'Склад', subtitle: 'Матеріали та обладнання' },
  { id: 'finances', title: 'Фінанси', subtitle: 'Кошториси, оплати, витрати' },
  { id: 'documents', title: 'Документи', subtitle: 'Акти, договори, звіти' },
  { id: 'photos', title: 'Фото', subtitle: 'Фіксація з об’єктів' },
  { id: 'staff', title: 'Персонал', subtitle: 'Акаунти, ролі та блокування' },
]

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [permissionsMatrix, setPermissionsMatrix] = useState<
    Partial<Record<SystemRole, RolePermissions>>
  >({ ...DEFAULT_ROLE_PERMISSIONS })
  const [authLoading, setAuthLoading] = useState(true)
  const [blockedMessage, setBlockedMessage] = useState<string | null>(null)
  const [activeModule, setActiveModule] = useState<ActiveModule>('large_projects')
  const [showWorkspace, setShowWorkspace] = useState(true)

  const [largeCount, setLargeCount] = useState<number>(0)
  const [quickCount, setQuickCount] = useState<number>(0)

  async function loadRolePermissionsMatrix() {
    const map: Partial<Record<SystemRole, RolePermissions>> = {
      ...DEFAULT_ROLE_PERMISSIONS,
    }
    try {
      const { data, error } = await supabase.from('role_permissions').select('*')
      if (!error && Array.isArray(data)) {
        for (const row of data as RolePermissions[]) {
          if (row?.role) {
            map[row.role] = {
              ...(DEFAULT_ROLE_PERMISSIONS[row.role] ?? {}),
              ...row,
            }
          }
        }
      }
    } catch {
      // Використовуємо DEFAULT_ROLE_PERMISSIONS, якщо таблиці немає
    }
    setPermissionsMatrix(map)
  }

  async function loadProfile(userId: string): Promise<UserProfile | null> {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle()

    if (error || !data) {
      setProfile(null)
      return null
    }

    const loadedProfile = data as UserProfile

    if (loadedProfile.is_active === false) {
      await supabase.auth.signOut()
      setSession(null)
      setProfile(null)
      setBlockedMessage('Ваш обліковий запис вимкнено власником CRM.')
      return null
    }

    setBlockedMessage(null)
    setProfile(loadedProfile)
    return loadedProfile
  }

  async function loadCounts(companyId?: string | null) {
    let query = supabase.from('projects').select('kind').is('deleted_at', null)
    if (companyId) {
      query = query.eq('company_id', companyId)
    }
    const { data, error } = await query

    if (!error && Array.isArray(data)) {
      setLargeCount(data.filter((r) => r.kind === 'large_project').length)
      setQuickCount(data.filter((r) => r.kind === 'quick_request').length)
    }
  }

  useEffect(() => {
    let mounted = true

    const initSession = async (currentSession: Session | null) => {
      if (!mounted) return
      if (currentSession?.user?.id) {
        await loadRolePermissionsMatrix()
        const loaded = await loadProfile(currentSession.user.id)
        if (!mounted) return
        if (loaded) {
          setSession(currentSession)
          await loadCounts(loaded.company_id)
        } else {
          setSession(null)
        }
      } else {
        setSession(null)
        setProfile(null)
      }
      if (mounted) setAuthLoading(false)
    }

    void supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
      void initSession(currentSession)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      void initSession(nextSession)
    })

    const handleRefreshOnFocus = async () => {
      if (!mounted) return
      const {
        data: { session: activeSession },
      } = await supabase.auth.getSession()
      if (activeSession?.user?.id) {
        const loaded = await loadProfile(activeSession.user.id)
        if (loaded) {
          await loadCounts(loaded.company_id)
        }
      }
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void handleRefreshOnFocus()
      }
    }

    window.addEventListener('focus', handleRefreshOnFocus)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      mounted = false
      listener.subscription.unsubscribe()
      window.removeEventListener('focus', handleRefreshOnFocus)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  const primaryRole = (profile?.role || 'technician') as SystemRole
  const additionalRoles = useMemo(
    () => (Array.isArray(profile?.additional_roles) ? profile.additional_roles : []),
    [profile?.additional_roles]
  )
  const allRoles = useMemo(
    () => Array.from(new Set<SystemRole>([primaryRole, ...additionalRoles])),
    [primaryRole, additionalRoles]
  )
  const overrides = useMemo(
    () =>
      profile?.permission_overrides && typeof profile.permission_overrides === 'object'
        ? profile.permission_overrides
        : {},
    [profile?.permission_overrides]
  )

  const effectivePermissions = useMemo(() => {
    if (!profile) return null
    return computeEffectivePermissions(
      primaryRole,
      additionalRoles,
      permissionsMatrix,
      overrides
    )
  }, [profile, primaryRole, additionalRoles, permissionsMatrix, overrides])

  const isExecutive = useMemo(
    () => allRoles.some((r) => r === 'owner' || r === 'director'),
    [allRoles]
  )

  const canManageStaff =
    isExecutive ||
    effectivePermissions?.staff === 'full' ||
    effectivePermissions?.staff === 'own' ||
    effectivePermissions?.staff === 'read'

  const canSeeLargeProjects =
    isExecutive || (effectivePermissions?.large_projects ?? 'none') !== 'none'
  const canSeeQuickRequests =
    isExecutive || (effectivePermissions?.quick_requests ?? 'none') !== 'none'

  const visibleSharedModules = useMemo(() => {
    return SHARED_MODULES.filter((mod) => {
      if (mod.id === 'staff') return canManageStaff
      if (isExecutive) return true
      const level = effectivePermissions?.[mod.id]
      if (!level) return false
      return level !== 'none'
    })
  }, [canManageStaff, effectivePermissions, isExecutive])

  useEffect(() => {
    if (!profile) return

    const isCurrentAllowed =
      (activeModule === 'large_projects' && canSeeLargeProjects) ||
      (activeModule === 'quick_requests' && canSeeQuickRequests) ||
      visibleSharedModules.some((m) => m.id === activeModule)

    if (!isCurrentAllowed) {
      if (canSeeLargeProjects) {
        setActiveModule('large_projects')
      } else if (canSeeQuickRequests) {
        setActiveModule('quick_requests')
      } else if (visibleSharedModules.length > 0) {
        setActiveModule(visibleSharedModules[0].id)
      }
    }
  }, [
    profile,
    activeModule,
    canSeeLargeProjects,
    canSeeQuickRequests,
    visibleSharedModules,
  ])

  const roleBadgeText = useMemo(() => {
    return allRoles.map((r) => ROLE_LABELS[r] || r).join(' + ')
  }, [allRoles])

  const hasElevatedAccess = isExecutive || effectivePermissions?.can_view_finances === true

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-600 flex items-center justify-center text-sm">
        Завантаження робочого простору...
      </div>
    )
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col justify-center">
        {blockedMessage && (
          <div className="max-w-md w-full mx-auto mb-3 px-4 py-3 rounded-xl border border-red-300 bg-red-50 text-red-700 text-xs sm:text-sm font-medium">
            {blockedMessage}
          </div>
        )}
        <Login
          onSuccess={() => {
            setBlockedMessage(null)
            void supabase.auth.getSession().then(async ({ data }) => {
              if (data.session?.user?.id) {
                await loadRolePermissionsMatrix()
                const loaded = await loadProfile(data.session.user.id)
                if (loaded) {
                  setSession(data.session)
                  await loadCounts(loaded.company_id)
                }
              }
            })
          }}
        />
      </div>
    )
  }

  const userName = profile?.full_name || session.user.email || 'Користувач'
  const companyId = profile?.company_id || null

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-bold text-sm sm:text-base tracking-tight text-slate-900 truncate">
              CRM · Монтаж та Сервіс
            </span>
            {roleBadgeText && (
              <span className="text-xs px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-medium truncate max-w-[260px]">
                {roleBadgeText}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden sm:inline text-xs text-slate-500 truncate max-w-[220px]">
              {userName}
            </span>
            <button
              type="button"
              onClick={() => void supabase.auth.signOut()}
              className="text-xs font-medium px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
            >
              Вийти
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-base sm:text-lg font-bold text-slate-900">Єдина база CRM</h1>
              <p className="text-xs text-slate-500">
                {session.user.email} · {roleBadgeText} ·{' '}
                {hasElevatedAccess ? 'Розширений доступ' : 'Доступ за роллю'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowWorkspace((prev) => !prev)}
              className="text-xs font-medium px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
            >
              {showWorkspace ? 'Сховати робочу область' : 'Показати робочу область'}
            </button>
          </div>

          {(canSeeLargeProjects || canSeeQuickRequests) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {canSeeLargeProjects && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveModule('large_projects')
                    setShowWorkspace(true)
                  }}
                  className={`text-left rounded-xl p-4 border transition cursor-pointer ${
                    activeModule === 'large_projects'
                      ? 'bg-emerald-50/70 border-emerald-400 ring-1 ring-emerald-400'
                      : 'bg-emerald-50/40 border-emerald-200 hover:border-emerald-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm sm:text-base text-slate-900">
                      Великі монтажі
                    </span>
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-white border border-emerald-200 text-emerald-800">
                      {largeCount} об’єктів
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Проєкти 2+ тижні: підмодулі, чат-хроніка, задачі та статуси
                  </p>
                </button>
              )}

              {canSeeQuickRequests && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveModule('quick_requests')
                    setShowWorkspace(true)
                  }}
                  className={`text-left rounded-xl p-4 border transition cursor-pointer ${
                    activeModule === 'quick_requests'
                      ? 'bg-blue-50/80 border-blue-400 ring-1 ring-blue-400'
                      : 'bg-blue-50/40 border-blue-200 hover:border-blue-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm sm:text-base text-slate-900">
                      Швидкі заявки
                    </span>
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-white border border-blue-200 text-blue-800">
                      {quickCount} заявок
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Сервіс, ремонт, діагностика, монтажі та термінові виїзди
                  </p>
                </button>
              )}
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Спільні модулі
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-9 gap-2.5">
              {visibleSharedModules.map((mod) => {
                const isSelected = activeModule === mod.id
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => {
                      setActiveModule(mod.id)
                      setShowWorkspace(true)
                    }}
                    className={`text-left rounded-xl p-3 border transition cursor-pointer ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50/70 hover:bg-slate-100 text-slate-900 border-slate-200'
                    }`}
                  >
                    <div className="font-semibold text-xs sm:text-sm truncate">{mod.title}</div>
                    <div
                      className={`text-[11px] mt-0.5 line-clamp-2 ${
                        isSelected ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {mod.subtitle}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        {showWorkspace && (
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-2xs">
            {activeModule === 'large_projects' && canSeeLargeProjects && (
              <LargeProjectsSection
                currentUserId={session.user.id}
                userRole={primaryRole}
                userRoles={allRoles}
                userName={userName}
                effectivePermissions={effectivePermissions}
              />
            )}

            {activeModule === 'quick_requests' && canSeeQuickRequests && (
              <ProjectsSection
                kind="quick_request"
                currentUserId={session.user.id}
                isAdmin={hasElevatedAccess}
                onDataChanged={() => void loadCounts(companyId)}
              />
            )}

            {activeModule === 'clients' && (
              <ClientsSection onDataChanged={() => void loadCounts(companyId)} />
            )}

            {activeModule === 'calendar' && (
              <CalendarSection
                currentUserId={session.user.id}
                onDataChanged={() => void loadCounts(companyId)}
              />
            )}

            {activeModule === 'team' && (
              <TeamSection
                currentUserId={session.user.id}
                isAdmin={hasElevatedAccess}
                onDataChanged={() => void loadCounts(companyId)}
              />
            )}

            {activeModule === 'vehicles' && (
              <VehiclesSection currentUserId={session.user.id} isAdmin={hasElevatedAccess} />
            )}

            {activeModule === 'warehouse' && (
              <WarehouseSection
                currentUserId={session.user.id}
                userRole={primaryRole}
                userName={userName}
                companyId={companyId}
              />
            )}

            {activeModule === 'finances' && (
              <FinanceSection
                currentUserId={session.user.id}
                userRole={primaryRole}
                userRoles={allRoles}
                userName={userName}
                companyId={companyId}
                effectivePermissions={effectivePermissions}
              />
            )}

            {activeModule === 'documents' && (
              <DocumentsSection
                currentUserId={session.user.id}
                userRole={primaryRole}
                userName={userName}
                companyId={companyId}
                effectivePermissions={effectivePermissions}
              />
            )}

            {activeModule === 'photos' && <PhotosSection />}

            {activeModule === 'staff' && canManageStaff && (
              <StaffManagement
                currentUserRole={primaryRole}
                currentUserId={session.user.id}
                companyId={profile?.company_id || undefined}
              />
            )}
          </section>
        )}
      </main>
    </div>
  )
}
