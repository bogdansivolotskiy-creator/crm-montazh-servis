import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import {
  TASK_PRIORITY_META,
  TASK_STATUS_META,
  toggleTaskChecklistItem,
  updateTaskStatus,
  type ProjectTaskRow,
  type TaskStatus,
} from '../services/largeProjectService'
import {
  TEAM_ROLE_LABELS,
  fetchTeamMembersDetailed,
  updateTeamMember,
  type TeamMemberProfile,
  type TeamRole,
} from '../services/teamService'
import { updateWorkerDailyRate } from '../services/timesheetService'
import GrantWorkerAccessModal from './GrantWorkerAccessModal'
import TimesheetBlock from './TimesheetBlock'

interface TeamSectionProps {
  currentUserId?: string
  isAdmin?: boolean
  onDataChanged?: () => void
}

interface WorkerAssignedTask extends ProjectTaskRow {
  project_title?: string
  project_address?: string | null
  project_geolocation?: string | null
}

function getMemberDailyRate(member: TeamMemberProfile | null): number {
  if (!member || typeof member !== 'object') return 0
  const record = member as TeamMemberProfile & { daily_rate?: unknown }
  const numeric = Number(record.daily_rate)
  return Number.isFinite(numeric) ? numeric : 0
}

function getRoleBadgeStyle(role: TeamRole): string {
  switch (role) {
    case 'owner':
      return 'bg-slate-900 text-white'
    case 'admin':
      return 'bg-purple-100 text-purple-800'
    case 'manager':
      return 'bg-blue-100 text-blue-800'
    case 'master':
      return 'bg-amber-100 text-amber-800'
    default:
      return 'bg-slate-100 text-slate-700'
  }
}

export default function TeamSection({
  currentUserId,
  isAdmin = false,
  onDataChanged,
}: TeamSectionProps) {
  const [subTab, setSubTab] = useState<'tasks' | 'timesheet' | 'members'>('tasks')
  const [members, setMembers] = useState<TeamMemberProfile[]>([])
  const [assignedTasks, setAssignedTasks] = useState<WorkerAssignedTask[]>([])
  const [selectedWorkerFilter, setSelectedWorkerFilter] = useState<string>(currentUserId || '')
  const [showDoneTasks, setShowDoneTasks] = useState(false)
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<'all' | TeamRole>('all')
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards')
  const [grantModalOpen, setGrantModalOpen] = useState(false)

  const [editingMember, setEditingMember] = useState<TeamMemberProfile | null>(null)
  const [editFullName, setEditFullName] = useState('')
  const [editPhone, setEditPhone] = useState('')
  const [editRole, setEditRole] = useState<TeamRole>('worker')
  const [editSpecialization, setEditSpecialization] = useState('')
  const [editDailyRate, setEditDailyRate] = useState('0')
  const [editActive, setEditActive] = useState(true)
  const [saving, setSaving] = useState(false)

  const loadTeamAndTasks = useCallback(async () => {
    setLoading(true)
    setErrorMsg(null)
    try {
      const [list, tasksRes, projectsRes] = await Promise.all([
        fetchTeamMembersDetailed(),
        supabase
          .from('project_tasks')
          .select('*')
          .order('due_date', { ascending: true, nullsFirst: false })
          .order('due_time', { ascending: true, nullsFirst: false }),
        supabase.from('projects').select('id, title, address, geolocation'),
      ])

      if (tasksRes.error) {
        throw new Error(tasksRes.error.message || 'Не вдалося завантажити задачі')
      }

      const projMap = new Map<
        string,
        { title: string; address: string | null; geolocation: string | null }
      >()
      for (const p of projectsRes.data || []) {
        projMap.set(String(p.id), {
          title: String(p.title || ''),
          address: p.address ? String(p.address) : null,
          geolocation: p.geolocation ? String(p.geolocation) : null,
        })
      }

      const enrichedTasks: WorkerAssignedTask[] = (tasksRes.data || []).map((row) => {
        const proj = projMap.get(String(row.project_id))
        return {
          ...(row as ProjectTaskRow),
          project_title: proj?.title || 'Об’єкт',
          project_address: proj?.address || null,
          project_geolocation: proj?.geolocation || null,
        }
      })

      setMembers(list)
      setAssignedTasks(enrichedTasks)
      setSelectedWorkerFilter((prev) => prev || currentUserId || list[0]?.id || '')
      onDataChanged?.()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка завантаження команди')
    } finally {
      setLoading(false)
    }
  }, [currentUserId, onDataChanged])

  useEffect(() => {
    loadTeamAndTasks()
  }, [loadTeamAndTasks])

  const currentMemberProfile = useMemo(
    () => members.find((m) => m.id === currentUserId) || null,
    [members, currentUserId]
  )

  const activeWorkerId = isAdmin ? selectedWorkerFilter : currentUserId || ''
  const activeWorkerProfile = useMemo(
    () => members.find((m) => m.id === activeWorkerId) || currentMemberProfile,
    [members, activeWorkerId, currentMemberProfile]
  )

  const workerTasks = useMemo(() => {
    const targetId = activeWorkerProfile?.id || currentUserId || ''
    const targetName = (activeWorkerProfile?.full_name || '').trim().toLowerCase()

    return assignedTasks.filter((t) => {
      if (!showDoneTasks && t.status === 'done') return false
      if (targetId && t.assignee_id === targetId) return true
      if (targetName && (t.assignee_name || '').trim().toLowerCase() === targetName) {
        return true
      }
      return false
    })
  }, [assignedTasks, activeWorkerProfile, currentUserId, showDoneTasks])

  async function handleWorkerTaskStatus(task: WorkerAssignedTask, nextStatus: TaskStatus) {
    setErrorMsg(null)
    setStatusMsg(null)

    let blockedReason: string | undefined
    if (nextStatus === 'blocked') {
      const reason = window.prompt(
        'Вкажіть причину блокування:',
        task.blocked_reason || ''
      )
      if (reason === null) return
      blockedReason = reason
    }

    try {
      await updateTaskStatus({
        task,
        nextStatus,
        blockedReason,
        actorId: currentUserId,
        actorName: currentMemberProfile?.full_name || 'Працівник',
      })
      setStatusMsg(`Статус задачі оновлено: «${TASK_STATUS_META[nextStatus].label}»`)
      await loadTeamAndTasks()
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Не вдалося оновити статус задачі'
      )
    }
  }

  async function handleWorkerChecklistToggle(task: WorkerAssignedTask, itemId: string) {
    setErrorMsg(null)
    try {
      const nextChecklist = await toggleTaskChecklistItem(task, itemId)
      setAssignedTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, checklist: nextChecklist } : t))
      )
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Не вдалося оновити чекліст задачі'
      )
    }
  }

  function openEditModal(member: TeamMemberProfile) {
    setEditingMember(member)
    setEditFullName(member.full_name)
    setEditPhone(member.phone)
    setEditRole(member.role)
    setEditSpecialization(member.specialization)
    setEditDailyRate(String(getMemberDailyRate(member)))
    setEditActive(member.is_active)
  }

  async function handleSaveMember(e: React.FormEvent) {
    e.preventDefault()
    if (!editingMember) return
    setSaving(true)
    setErrorMsg(null)
    setStatusMsg(null)
    try {
      await updateTeamMember(editingMember.id, {
        full_name: editFullName,
        phone: editPhone,
        role: editRole,
        specialization: editSpecialization,
        is_active: editActive,
      })
      if (isAdmin) {
        await updateWorkerDailyRate(editingMember.id, Number(editDailyRate) || 0)
      }
      setEditingMember(null)
      setStatusMsg('Дані учасника та денну ставку оновлено')
      await loadTeamAndTasks()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не вдалося зберегти зміни')
    } finally {
      setSaving(false)
    }
  }

  const stats = useMemo(() => {
    const total = members.length
    const active = members.filter((m) => m.is_active).length
    const fieldStaff = members.filter(
      (m) => m.role === 'master' || m.role === 'worker'
    ).length
    const busyCount = members.filter(
      (m) => m.activeProjectsCount > 0 || m.scheduledEventsCount > 0
    ).length
    return { total, active, fieldStaff, busyCount }
  }, [members])

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase()
    return members.filter((m) => {
      if (roleFilter !== 'all' && m.role !== roleFilter) return false
      if (!q) return true
      const hay = [m.full_name, m.email, m.phone, m.specialization, TEAM_ROLE_LABELS[m.role]]
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
  }, [members, search, roleFilter])

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Кабінет робітника, задачі та табель
          </h2>
          <p className="text-xs text-slate-500">
            Призначені задачі з датою і часом, щоденний табель, ставка та акаунти команди
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={() => setGrantModalOpen(true)}
              className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer"
            >
              + Надати доступ
            </button>
          )}

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setSubTab('tasks')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                subTab === 'tasks'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-700 hover:bg-white/60'
              }`}
            >
              Мої задачі
            </button>
            <button
              type="button"
              onClick={() => setSubTab('timesheet')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                subTab === 'timesheet'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-700 hover:bg-white/60'
              }`}
            >
              Табель і години
            </button>
            <button
              type="button"
              onClick={() => setSubTab('members')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                subTab === 'members'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-700 hover:bg-white/60'
              }`}
            >
              Список команди ({members.length})
            </button>
          </div>
        </div>
      </div>

      {currentMemberProfile && (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Мій акаунт
            </div>
            <div className="font-bold text-sm sm:text-base text-slate-900">
              {currentMemberProfile.full_name}{' '}
              <span className="ml-1.5 text-xs font-medium px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700">
                {TEAM_ROLE_LABELS[currentMemberProfile.role]}
              </span>
            </div>
            <div className="text-xs text-slate-600">
              Денна ставка:{' '}
              <b>{getMemberDailyRate(currentMemberProfile).toLocaleString('uk-UA')}/день</b>
              {currentMemberProfile.specialization
                ? ` · ${currentMemberProfile.specialization}`
                : ''}
            </div>
          </div>

          <button
            type="button"
            onClick={() => openEditModal(currentMemberProfile)}
            className="px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 cursor-pointer"
          >
            Налаштувати профіль
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm">
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs sm:text-sm">
          {statusMsg}
        </div>
      )}

      {subTab === 'tasks' ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Задачі виконавця:{' '}
                <span className="text-emerald-700">
                  {activeWorkerProfile?.full_name || 'Працівник'}
                </span>
              </h3>
              <p className="text-xs text-slate-500">
                Усі поставлені задачі з датою та часом автоматично дублюються в Календар
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isAdmin && members.length > 0 && (
                <select
                  value={selectedWorkerFilter}
                  onChange={(e) => setSelectedWorkerFilter(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={() => setShowDoneTasks((v) => !v)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer ${
                  showDoneTasks
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                {showDoneTasks ? 'Приховати виконані' : 'Показати виконані'}
              </button>
            </div>
          </div>

          {loading ? (
            <div className="py-8 text-center text-sm text-slate-500">
              Завантаження задач...
            </div>
          ) : workerTasks.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
              Наразі призначених задач немає.
            </div>
          ) : (
            <div className="space-y-2.5">
              {workerTasks.map((task) => {
                const stMeta = TASK_STATUS_META[task.status] || TASK_STATUS_META.new
                const prMeta = TASK_PRIORITY_META[task.priority] || TASK_PRIORITY_META.normal
                const loc = task.project_geolocation || task.project_address

                return (
                  <div
                    key={task.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {task.due_date && (
                            <span className="text-xs font-bold px-2.5 py-0.5 rounded-lg bg-slate-900 text-white">
                              {task.due_date}
                              {task.due_time ? ` · ${task.due_time}` : ''}
                            </span>
                          )}
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700">
                            {task.project_title}
                          </span>
                          <span className={`text-[11px] font-medium ${prMeta.badge}`}>
                            {prMeta.label}
                          </span>
                        </div>

                        <div
                          className={`text-sm font-bold ${
                            task.status === 'done'
                              ? 'line-through text-slate-400'
                              : 'text-slate-900'
                          }`}
                        >
                          {task.title}
                        </div>
                      </div>

                      <select
                        value={task.status}
                        onChange={(e) =>
                          handleWorkerTaskStatus(task, e.target.value as TaskStatus)
                        }
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer ${stMeta.badge}`}
                      >
                        {(Object.keys(TASK_STATUS_META) as TaskStatus[]).map((st) => (
                          <option key={st} value={st} disabled={st === 'done' && !isAdmin}>
                            {TASK_STATUS_META[st].label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {task.description && (
                      <p className="text-xs text-slate-600">{task.description}</p>
                    )}

                    {loc && (
                      <div className="text-xs text-slate-500">Геолокація / Адреса: {loc}</div>
                    )}

                    {Array.isArray(task.checklist) && task.checklist.length > 0 && (
                      <div className="space-y-1 pt-1.5 border-t border-slate-200/70">
                        {task.checklist.map((item) => (
                          <label
                            key={item.id}
                            className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={item.done}
                              onChange={() => handleWorkerChecklistToggle(task, item.id)}
                            />
                            <span className={item.done ? 'line-through text-slate-400' : ''}>
                              {item.text}
                            </span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      ) : subTab === 'timesheet' ? (
        <TimesheetBlock
          currentUserId={currentUserId}
          isAdmin={isAdmin}
          onChanged={loadTeamAndTasks}
        />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200 text-slate-900">
              <div className="text-2xl font-bold">{stats.total}</div>
              <div className="text-xs text-slate-500 mt-0.5">Усього в команді</div>
            </div>
            <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200 text-slate-900">
              <div className="text-2xl font-bold">{stats.active}</div>
              <div className="text-xs text-slate-500 mt-0.5">Активні акаунти</div>
            </div>
            <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200 text-slate-900">
              <div className="text-2xl font-bold">{stats.fieldStaff}</div>
              <div className="text-xs text-slate-500 mt-0.5">Майстри та працівники</div>
            </div>
            <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200 text-slate-900">
              <div className="text-2xl font-bold">{stats.busyCount}</div>
              <div className="text-xs text-slate-500 mt-0.5">Задіяні в роботах / виїздах</div>
            </div>
          </div>

          <div className="flex flex-col md:flex-row gap-2.5">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Пошук за ім’ям, email, телефоном або спеціалізацією..."
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
            />

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'all' | TeamRole)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
            >
              <option value="all">Усі ролі</option>
              {(Object.keys(TEAM_ROLE_LABELS) as TeamRole[]).map((r) => (
                <option key={r} value={r}>
                  {TEAM_ROLE_LABELS[r]}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 self-start md:self-auto">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                  viewMode === 'cards' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                Картки
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                  viewMode === 'table' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                Таблиця
              </button>
            </div>
          </div>

          {loading ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Завантаження команди...
            </div>
          ) : filteredMembers.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-slate-300 rounded-2xl text-sm text-slate-500">
              Учасників команди не знайдено.
            </div>
          ) : viewMode === 'table' ? (
            <div className="overflow-x-auto border border-slate-200 rounded-2xl">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-3.5 font-semibold">Працівник</th>
                    <th className="py-2.5 px-3.5 font-semibold">Роль</th>
                    <th className="py-2.5 px-3.5 font-semibold">Денна ставка</th>
                    <th className="py-2.5 px-3.5 font-semibold">Навантаження</th>
                    <th className="py-2.5 px-3.5 font-semibold text-right">Дії</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMembers.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3.5">
                        <div className="font-semibold text-slate-900">
                          {m.full_name}
                          {currentUserId === m.id && (
                            <span className="ml-1.5 text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                              Ви
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">
                          {m.email || m.phone || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-3.5">
                        <span
                          className={`inline-block text-xs px-2.5 py-0.5 rounded-full font-medium ${getRoleBadgeStyle(
                            m.role
                          )}`}
                        >
                          {TEAM_ROLE_LABELS[m.role]}
                        </span>
                      </td>
                      <td className="py-3 px-3.5 font-medium text-slate-800">
                        {getMemberDailyRate(m).toLocaleString('uk-UA')}/день
                      </td>
                      <td className="py-3 px-3.5 text-xs text-slate-700">
                        Об’єктів: <b>{m.activeProjectsCount}</b> · Виїздів:{' '}
                        <b>{m.scheduledEventsCount}</b>
                      </td>
                      <td className="py-3 px-3.5 text-right">
                        <button
                          type="button"
                          disabled={!isAdmin && currentUserId !== m.id}
                          onClick={() => openEditModal(m)}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        >
                          Редагувати
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredMembers.map((m) => (
                <div
                  key={m.id}
                  className="border border-slate-200 rounded-2xl p-4 bg-white hover:border-slate-300 transition flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm sm:text-base text-slate-900 flex items-center gap-2">
                          <span>{m.full_name}</span>
                          {currentUserId === m.id && (
                            <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium">
                              Ви
                            </span>
                          )}
                        </div>
                        {m.email && <div className="text-xs text-slate-500">{m.email}</div>}
                      </div>

                      <span
                        className={`shrink-0 text-xs px-2.5 py-0.5 rounded-full font-medium ${getRoleBadgeStyle(
                          m.role
                        )}`}
                      >
                        {TEAM_ROLE_LABELS[m.role]}
                      </span>
                    </div>

                    <div className="text-xs text-slate-600 space-y-0.5">
                      <div>
                        Денна ставка: <b>{getMemberDailyRate(m).toLocaleString('uk-UA')}/день</b>
                      </div>
                      {m.phone && <div>Телефон: {m.phone}</div>}
                      <div>Спеціалізація: {m.specialization || 'Не вказано'}</div>
                      <div>
                        Статус:{' '}
                        <span
                          className={
                            m.is_active
                              ? 'text-emerald-700 font-medium'
                              : 'text-red-700 font-medium'
                          }
                        >
                          {m.is_active ? 'Активний' : 'Неактивний'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
                    <div className="flex gap-1.5 text-[11px]">
                      <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-medium">
                        Об’єктів: {m.activeProjectsCount}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 font-medium">
                        Виїздів: {m.scheduledEventsCount}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={!isAdmin && currentUserId !== m.id}
                      onClick={() => openEditModal(m)}
                      className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      Редагувати
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <GrantWorkerAccessModal
        isOpen={grantModalOpen}
        onClose={() => setGrantModalOpen(false)}
        onCreated={async () => {
          setStatusMsg('Доступ працівника оновлено')
          await loadTeamAndTasks()
        }}
      />

      {editingMember && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Учасник команди
                </div>
                <h3 className="text-lg font-bold text-slate-900">{editingMember.full_name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="text-xs px-3 py-1.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Закрити
              </button>
            </div>

            <form onSubmit={handleSaveMember} className="space-y-3.5">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Ім’я та прізвище</span>
                <input
                  type="text"
                  required
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Телефон</span>
                <input
                  type="text"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="+380..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </label>

              {isAdmin && (
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Денна ставка</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={editDailyRate}
                    onChange={(e) => setEditDailyRate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </label>
              )}

              {isAdmin && (
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Роль у CRM</span>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as TeamRole)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {(Object.keys(TEAM_ROLE_LABELS) as TeamRole[]).map((r) => (
                      <option key={r} value={r}>
                        {TEAM_ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Спеціалізація</span>
                <input
                  type="text"
                  value={editSpecialization}
                  onChange={(e) => setEditSpecialization(e.target.value)}
                  placeholder="Напр., Промхолод та чиллери"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </label>

              {isAdmin && (
                <label className="flex items-center gap-2 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editActive}
                    onChange={(e) => setEditActive(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span className="text-xs font-medium text-slate-700">Активний працівник</span>
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-700 cursor-pointer"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs sm:text-sm font-medium cursor-pointer"
                >
                  {saving ? 'Збереження...' : 'Зберегти'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}