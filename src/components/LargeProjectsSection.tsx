import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RolePermissions, SystemRole } from '../constants/roles'
import {
  TASK_PRIORITY_META,
  TASK_STATUS_META,
  createLargeProject,
  createProjectTask,
  createSubmodule,
  deleteSubmodule,
  fetchLargeProjectsList,
  fetchProjectWorkspace,
  postProjectMessage,
  renameSubmodule,
  toggleTaskChecklistItem,
  updateTaskStatus,
  type ChecklistItem,
  type LargeProjectRow,
  type ProjectMessageRow,
  type ProjectSubmoduleRow,
  type ProjectTaskRow,
  type TaskPriority,
  type TaskStatus,
} from '../services/largeProjectService'

interface LargeProjectsSectionProps {
  currentUserId?: string
  userRole?: SystemRole | string
  userRoles?: SystemRole[]
  userName?: string
  companyId?: string | null
  effectivePermissions?: RolePermissions | null
  onDataChanged?: () => void
}

function normalizeRole(role?: string): string {
  if (!role || role === 'worker') return 'technician'
  return role
}

export default function LargeProjectsSection({
  currentUserId,
  userRole = 'technician',
  userRoles,
  userName = 'Користувач',
  companyId = null,
  effectivePermissions,
  onDataChanged,
}: LargeProjectsSectionProps) {
  const rolesSet = useMemo(() => {
    const list =
      userRoles && userRoles.length > 0
        ? userRoles.map((r) => normalizeRole(String(r)))
        : [normalizeRole(String(userRole))]
    return new Set(list)
  }, [userRoles, userRole])

  const isOwner = rolesSet.has('owner')
  const isDirector = rolesSet.has('director')
  const isManager = rolesSet.has('manager')

   const permissionsRecord = (effectivePermissions ?? {}) as Record<string, unknown>

  const canManageProjects =
    isOwner ||
    isDirector ||
    isManager ||
    permissionsRecord.can_manage_projects === true ||
    permissionsRecord.projects === 'full' ||
    permissionsRecord.can_view_projects === true

  const canDeleteSubmodules =
    isOwner ||
    (canManageProjects && (effectivePermissions?.can_delete_records ?? !isDirector))

  const [projects, setProjects] = useState<LargeProjectRow[]>([])
  const [teamMembers, setTeamMembers] = useState<
    Array<{ id: string; full_name: string; role: string }>
  >([])
  const [selectedProjectId, setSelectedProjectId] = useState<string>('')

  const [submodules, setSubmodules] = useState<ProjectSubmoduleRow[]>([])
  const [tasks, setTasks] = useState<ProjectTaskRow[]>([])
  const [messages, setMessages] = useState<ProjectMessageRow[]>([])

  const [activeSubmoduleId, setActiveSubmoduleId] = useState<string>('all')
  const [taskStatusFilter, setTaskStatusFilter] = useState<'active' | 'all' | TaskStatus>('active')

  const [loadingList, setLoadingList] = useState(true)
  const [loadingWorkspace, setLoadingWorkspace] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const workspaceReqSeqRef = useRef(0)
  const renameInFlightRef = useRef<string | null>(null)

  // Створення нового великого монтажу
  const [showNewProjectForm, setShowNewProjectForm] = useState(false)
  const [newProjTitle, setNewProjTitle] = useState('')
  const [newProjAddress, setNewProjAddress] = useState('')
  const [newProjDesc, setNewProjDesc] = useState('')
  const [creatingProj, setCreatingProj] = useState(false)

  // Створення / перейменування підмодуля
  const [showAddSubmodule, setShowAddSubmodule] = useState(false)
  const [newSubmoduleTitle, setNewSubmoduleTitle] = useState('')
  const [renamingSubId, setRenamingSubId] = useState<string | null>(null)
  const [renamingSubTitle, setRenamingSubTitle] = useState('')

  // Створення задачі
  const [showNewTaskModal, setShowNewTaskModal] = useState(false)
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDesc, setTaskDesc] = useState('')
  const [taskSubmoduleId, setTaskSubmoduleId] = useState('')
  const [taskAssigneeId, setTaskAssigneeId] = useState('')
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('normal')
  const [taskDueDate, setTaskDueDate] = useState('')
  const [taskChecklistRaw, setTaskChecklistRaw] = useState('')
  const [savingTask, setSavingTask] = useState(false)

  // Чат об'єкта
  const [chatInput, setChatInput] = useState('')
  const [sendingMsg, setSendingMsg] = useState(false)
  const chatBottomRef = useRef<HTMLDivElement | null>(null)

  const loadProjects = useCallback(async () => {
    setLoadingList(true)
    setErrorMsg(null)
    try {
      const res = await (fetchLargeProjectsList as (
        companyId?: string | null
      ) => ReturnType<typeof fetchLargeProjectsList>)(companyId)
      setProjects(res.projects)
      setTeamMembers(res.teamMembers)
      if (res.projects.length > 0) {
        setSelectedProjectId((prev) =>
          prev && res.projects.some((p) => p.id === prev) ? prev : res.projects[0].id
        )
      } else {
        setSelectedProjectId('')
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка завантаження проєктів')
    } finally {
      setLoadingList(false)
    }
  }, [companyId])

  const loadWorkspace = useCallback(async (pid: string) => {
    if (!pid) return
    const reqId = ++workspaceReqSeqRef.current
    setLoadingWorkspace(true)
    setErrorMsg(null)
    try {
      const ws = await fetchProjectWorkspace(pid)
      if (reqId !== workspaceReqSeqRef.current) return
      setSubmodules(ws.submodules)
      setTasks(ws.tasks)
      setMessages(ws.messages)
    } catch (err) {
      if (reqId !== workspaceReqSeqRef.current) return
      setErrorMsg(err instanceof Error ? err.message : 'Помилка завантаження робочого простору')
    } finally {
      if (reqId === workspaceReqSeqRef.current) {
        setLoadingWorkspace(false)
      }
    }
  }, [])

  useEffect(() => {
    void loadProjects()
  }, [loadProjects])

  useEffect(() => {
    if (selectedProjectId) {
      setActiveSubmoduleId('all')
      void loadWorkspace(selectedProjectId)
    } else {
      setSubmodules([])
      setTasks([])
      setMessages([])
    }
  }, [selectedProjectId, loadWorkspace])

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, activeSubmoduleId])

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || null,
    [projects, selectedProjectId]
  )

  const submoduleMap = useMemo(() => {
    const m = new Map<string, ProjectSubmoduleRow>()
    for (const s of submodules) m.set(s.id, s)
    return m
  }, [submodules])

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (activeSubmoduleId !== 'all' && t.submodule_id !== activeSubmoduleId) return false
      if (taskStatusFilter === 'active') return t.status !== 'done'
      if (taskStatusFilter !== 'all') return t.status === taskStatusFilter
      return true
    })
  }, [tasks, activeSubmoduleId, taskStatusFilter])

  const filteredMessages = useMemo(() => {
    if (activeSubmoduleId === 'all') return messages
    return messages.filter((m) => m.submodule_id === activeSubmoduleId)
  }, [messages, activeSubmoduleId])

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault()
    if (!canManageProjects || !newProjTitle.trim()) return
    setCreatingProj(true)
    setErrorMsg(null)
    setStatusMsg(null)
    try {
      const payload = {
        title: newProjTitle.trim(),
        address: newProjAddress.trim(),
        description: newProjDesc.trim(),
        created_by: currentUserId || null,
        ...(companyId ? { company_id: companyId } : {}),
      }
      const created = await createLargeProject(payload as Parameters<typeof createLargeProject>[0])
      setNewProjTitle('')
      setNewProjAddress('')
      setNewProjDesc('')
      setShowNewProjectForm(false)
      await loadProjects()
      setSelectedProjectId(created.id)
      setStatusMsg('Великий монтаж створено')
      onDataChanged?.()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка створення об’єкта')
    } finally {
      setCreatingProj(false)
    }
  }

  async function handleAddSubmodule(e: React.FormEvent) {
    e.preventDefault()
    if (!canManageProjects || !selectedProjectId || !newSubmoduleTitle.trim()) return
    setErrorMsg(null)
    try {
      const created = await createSubmodule({
        project_id: selectedProjectId,
        title: newSubmoduleTitle.trim(),
        created_by: currentUserId,
        author_name: userName,
      })
      setNewSubmoduleTitle('')
      setShowAddSubmodule(false)
      setActiveSubmoduleId(created.id)
      await loadWorkspace(selectedProjectId)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка створення підмодуля')
    }
  }

  async function handleRenameSubmodule(subId: string) {
    if (!canManageProjects || renameInFlightRef.current === subId) return
    const nextTitle = renamingSubTitle.trim()
    setRenamingSubId(null)
    if (!nextTitle) return
    renameInFlightRef.current = subId
    setErrorMsg(null)
    try {
      await renameSubmodule(subId, nextTitle)
      await loadWorkspace(selectedProjectId)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка перейменування підмодуля')
    } finally {
      renameInFlightRef.current = null
    }
  }

  async function handleDeleteSubmodule(sub: ProjectSubmoduleRow) {
    if (!canDeleteSubmodules) return
    const ok = window.confirm(`Видалити підмодуль «${sub.title}»?`)
    if (!ok) return
    setErrorMsg(null)
    try {
      await deleteSubmodule(sub.id)
      if (activeSubmoduleId === sub.id) setActiveSubmoduleId('all')
      await loadWorkspace(selectedProjectId)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка видалення підмодуля')
    }
  }

  function openNewTaskWithPrefill(prefillTitle = '') {
    setTaskTitle(prefillTitle)
    setTaskDesc('')
    setTaskSubmoduleId(activeSubmoduleId !== 'all' ? activeSubmoduleId : '')
    setTaskAssigneeId('')
    setTaskPriority('normal')
    setTaskDueDate('')
    setTaskChecklistRaw('')
    setShowNewTaskModal(true)
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedProjectId || !taskTitle.trim()) return
    setSavingTask(true)
    setErrorMsg(null)
    try {
      const member = teamMembers.find((m) => m.id === taskAssigneeId)
      const checklist: ChecklistItem[] = taskChecklistRaw
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((text, i) => ({
          id: `${Date.now()}_${i}`,
          text,
          done: false,
        }))

      await createProjectTask({
        project_id: selectedProjectId,
        submodule_id: taskSubmoduleId || null,
        title: taskTitle.trim(),
        description: taskDesc.trim(),
        priority: taskPriority,
        assignee_id: taskAssigneeId || null,
        assignee_name: member?.full_name || null,
        due_date: taskDueDate || null,
        checklist,
        created_by: currentUserId || null,
        created_by_name: userName,
      })

      setShowNewTaskModal(false)
      await loadWorkspace(selectedProjectId)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка постановки задачі')
    } finally {
      setSavingTask(false)
    }
  }

  async function handleTaskStatusChange(task: ProjectTaskRow, nextStatus: TaskStatus) {
    if (nextStatus === 'done' && !canManageProjects) return
    let blockedReason: string | undefined
    if (nextStatus === 'blocked') {
      const reason = window.prompt(
        'Вкажіть причину блокування (напр., очікуємо чилер, немає доступу в щитову):',
        task.blocked_reason || ''
      )
      if (reason === null) return
      blockedReason = reason.trim()
    }
    setErrorMsg(null)
    try {
      await updateTaskStatus({
        task,
        nextStatus,
        blockedReason,
        actorId: currentUserId,
        actorName: userName,
      })
      await loadWorkspace(selectedProjectId)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка оновлення статусу задачі')
    }
  }

  async function handleChecklistToggle(task: ProjectTaskRow, itemId: string) {
    setErrorMsg(null)
    try {
      const nextChecklist = await toggleTaskChecklistItem(task, itemId)
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, checklist: nextChecklist } : t))
      )
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка оновлення чекліста')
    }
  }

  async function handleSendChatMessage(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedProjectId || !chatInput.trim()) return
    setSendingMsg(true)
    setErrorMsg(null)
    try {
      await postProjectMessage({
        project_id: selectedProjectId,
        submodule_id: activeSubmoduleId !== 'all' ? activeSubmoduleId : null,
        msg_type: 'comment',
        body: chatInput.trim(),
        author_id: currentUserId || null,
        author_name: userName,
      })
      setChatInput('')
      await loadWorkspace(selectedProjectId)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка відправки повідомлення')
    } finally {
      setSendingMsg(false)
    }
  }

  return (
    <div className="space-y-5">
      {/* ВЕРХНЯ ПАНЕЛЬ ВЕЛИКИХ МОНТАЖІВ */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Великі монтажі · Робочий простір (Planfix-формат)
          </h2>
          <p className="text-xs text-slate-500">
            Довготривалі об’єкти (2+ тижні): кастомні підмодулі, чат-хроніка та постановка задач зі статусами
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {projects.length > 0 && (
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 max-w-xs"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          )}

          {canManageProjects && (
            <button
              type="button"
              onClick={() => setShowNewProjectForm((v) => !v)}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              + Новий великий монтаж
            </button>
          )}
        </div>
      </div>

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

      {/* ФОРМА СТВОРЕННЯ НОВОГО ВЕЛИКОГО МОНТАЖУ */}
      {showNewProjectForm && canManageProjects && (
        <form
          onSubmit={handleCreateProject}
          className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3"
        >
          <div className="text-xs font-bold uppercase tracking-wider text-emerald-900">
            Створити довготривалий об’єкт
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={newProjTitle}
              onChange={(e) => setNewProjTitle(e.target.value)}
              placeholder="Назва об’єкта (напр., Готель Fenals · Монтаж VRF)"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={newProjAddress}
              onChange={(e) => setNewProjAddress(e.target.value)}
              placeholder="Адреса об’єкта"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>
          <input
            type="text"
            value={newProjDesc}
            onChange={(e) => setNewProjDesc(e.target.value)}
            placeholder="Короткий опис обсягу робіт та орієнтовний термін"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={() => setShowNewProjectForm(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs cursor-pointer"
            >
              Скасувати
            </button>
            <button
              type="submit"
              disabled={creatingProj}
              className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {creatingProj ? 'Створення...' : 'Створити об’єкт'}
            </button>
          </div>
        </form>
      )}

      {loadingList ? (
        <div className="py-10 text-center text-sm text-slate-500">Завантаження об’єктів...</div>
      ) : !selectedProject ? (
        <div className="py-10 text-center text-sm text-slate-500">
          Великих монтажів ще немає. Створіть перший проєкт кнопкою вище.
        </div>
      ) : (
        <div className="space-y-4">
          {/* КАРТКА ОБ'ЄКТА + КАСТОМНІ ПІДМОДУЛІ */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">{selectedProject.title}</h3>
                {selectedProject.address && (
                  <div className="text-xs text-slate-600">{selectedProject.address}</div>
                )}
                {selectedProject.description && (
                  <div className="text-xs text-slate-500 mt-0.5">{selectedProject.description}</div>
                )}
              </div>

              <button
                type="button"
                onClick={() => openNewTaskWithPrefill('')}
                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                + Поставити задачу
              </button>
            </div>

            {/* ПАНЕЛЬ ПІДМОДУЛІВ З МОЖЛИВІСТЮ НАЗИВАТИ ТА ПЕРЕЙМЕНОВУВАТИ */}
            <div className="pt-2 border-t border-slate-200/80 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Підмодулі об’єкта (напрямки / етапи)
                </span>
                {canManageProjects && (
                  <button
                    type="button"
                    onClick={() => setShowAddSubmodule((v) => !v)}
                    className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                  >
                    + Додати підмодуль
                  </button>
                )}
              </div>

              {showAddSubmodule && canManageProjects && (
                <form onSubmit={handleAddSubmodule} className="flex gap-2 max-w-md">
                  <input
                    type="text"
                    required
                    value={newSubmoduleTitle}
                    onChange={(e) => setNewSubmoduleTitle(e.target.value)}
                    placeholder="Назва підмодуля (напр., Вентиляція, Електрика...)"
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    Додати
                  </button>
                </form>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setActiveSubmoduleId('all')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                    activeSubmoduleId === 'all'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Увесь об’єкт ({tasks.length})
                </button>

                {submodules.map((sub) => {
                  const subTasks = tasks.filter((t) => t.submodule_id === sub.id)
                  const doneCount = subTasks.filter((t) => t.status === 'done').length
                  const isActive = activeSubmoduleId === sub.id

                  return (
                    <div
                      key={sub.id}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs transition ${
                        isActive
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {renamingSubId === sub.id ? (
                        <input
                          type="text"
                          autoFocus
                          value={renamingSubTitle}
                          onChange={(e) => setRenamingSubTitle(e.target.value)}
                          onBlur={() => void handleRenameSubmodule(sub.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              void handleRenameSubmodule(sub.id)
                            }
                            if (e.key === 'Escape') setRenamingSubId(null)
                          }}
                          className="rounded px-1.5 py-0.5 text-xs text-slate-900 bg-white w-32"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setActiveSubmoduleId(sub.id)}
                          className="font-semibold cursor-pointer"
                        >
                          {sub.title}{' '}
                          <span className={isActive ? 'text-slate-300' : 'text-slate-400'}>
                            ({doneCount}/{subTasks.length})
                          </span>
                        </button>
                      )}

                      {canManageProjects && renamingSubId !== sub.id && (
                        <>
                          <button
                            type="button"
                            title="Перейменувати підмодуль"
                            onClick={() => {
                              setRenamingSubId(sub.id)
                              setRenamingSubTitle(sub.title)
                            }}
                            className={`text-[11px] opacity-70 hover:opacity-100 cursor-pointer ${
                              isActive ? 'text-slate-200' : 'text-slate-500'
                            }`}
                          >
                            ✎
                          </button>
                          {canDeleteSubmodules && (
                            <button
                              type="button"
                              title="Видалити підмодуль"
                              onClick={() => void handleDeleteSubmodule(sub)}
                              className="text-[11px] text-red-400 hover:text-red-500 cursor-pointer"
                            >
                              ×
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

          {/* ДВОКОЛОНКОВИЙ РОБОЧИЙ ПРОСТІР PLANFIX: ЧАТ-ХРОНІКА + ЗАДАЧІ */}
          {loadingWorkspace ? (
            <div className="py-8 text-center text-sm text-slate-500">
              Завантаження чату та задач...
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* ЛІВА КОЛОНКА (7/12): ЧАТ ПРОЄКТУ ТА ХРОНІКА ПОДІЙ */}
              <div className="lg:col-span-7 flex flex-col rounded-2xl border border-slate-200 bg-white overflow-hidden h-[560px]">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Чат та хроніка об’єкта
                    {activeSubmoduleId !== 'all' &&
                      ` · ${submoduleMap.get(activeSubmoduleId)?.title || ''}`}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {filteredMessages.length} повідомлень
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/30">
                  {filteredMessages.length === 0 ? (
                    <div className="text-center text-xs text-slate-400 py-12">
                      У цій стрічці ще немає повідомлень. Напишіть оновлення по об’єкту або поставте задачу.
                    </div>
                  ) : (
                    filteredMessages.map((msg) => {
                      const subTitle = msg.submodule_id
                        ? submoduleMap.get(msg.submodule_id)?.title
                        : null
                      const isSystem =
                        msg.msg_type === 'status_change' ||
                        msg.msg_type === 'system' ||
                        msg.msg_type === 'task_created'

                      if (isSystem) {
                        return (
                          <div
                            key={msg.id}
                            className="rounded-xl border border-slate-200 bg-slate-100/80 px-3 py-2 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div>
                              <span className="font-semibold text-slate-900">
                                {msg.author_name || 'Система'}:
                              </span>{' '}
                              {msg.body}
                              {subTitle && (
                                <span className="ml-2 px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold">
                                  {subTitle}
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] text-slate-400">
                              {new Date(msg.created_at).toLocaleString('uk-UA', {
                                day: '2-digit',
                                month: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        )
                      }

                      return (
                        <div
                          key={msg.id}
                          className="rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-slate-900">
                                {msg.author_name || 'Учасник'}
                              </span>
                              {subTitle && (
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-semibold">
                                  {subTitle}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openNewTaskWithPrefill(msg.body)}
                                className="text-[11px] font-medium text-blue-600 hover:underline cursor-pointer"
                              >
                                → Зробити задачею
                              </button>
                              <span className="text-[10px] text-slate-400">
                                {new Date(msg.created_at).toLocaleString('uk-UA', {
                                  day: '2-digit',
                                  month: '2-digit',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                          </div>
                          <p className="text-xs sm:text-sm text-slate-800 whitespace-pre-wrap">
                            {msg.body}
                          </p>
                        </div>
                      )
                    })
                  )}
                  <div ref={chatBottomRef} />
                </div>

                <form
                  onSubmit={handleSendChatMessage}
                  className="p-3 bg-white border-t border-slate-200 flex gap-2"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={
                      activeSubmoduleId !== 'all'
                        ? `Написати в підмодуль «${
                            submoduleMap.get(activeSubmoduleId)?.title || ''
                          }»...`
                        : 'Написати повідомлення в чат об’єкта...'
                    }
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm"
                  />
                  <button
                    type="submit"
                    disabled={sendingMsg || !chatInput.trim()}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs sm:text-sm font-semibold cursor-pointer"
                  >
                    Надіслати
                  </button>
                </form>
              </div>

              {/* ПРАВА КОЛОНКА (5/12): ЗАДАЧІ ТА СТАТУСИ */}
              <div className="lg:col-span-5 flex flex-col rounded-2xl border border-slate-200 bg-white overflow-hidden h-[560px]">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Задачі ({filteredTasks.length})
                  </span>
                  <select
                    value={taskStatusFilter}
                    onChange={(e) =>
                      setTaskStatusFilter(e.target.value as 'active' | 'all' | TaskStatus)
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                  >
                    <option value="active">Активні (не закриті)</option>
                    <option value="all">Усі задачі</option>
                    {(Object.keys(TASK_STATUS_META) as TaskStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {TASK_STATUS_META[st].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-slate-50/30">
                  {filteredTasks.length === 0 ? (
                    <div className="text-center text-xs text-slate-400 py-12">
                      Задач за вибраним фільтром немає.
                    </div>
                  ) : (
                    filteredTasks.map((task) => {
                      const sub = task.submodule_id
                        ? submoduleMap.get(task.submodule_id)
                        : undefined
                      const stMeta = TASK_STATUS_META[task.status]
                      const prMeta = TASK_PRIORITY_META[task.priority]

                      return (
                        <div
                          key={task.id}
                          className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 shadow-2xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-0.5">
                              {sub && (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                                  {sub.title}
                                </span>
                              )}
                              <div
                                className={`text-xs sm:text-sm font-bold ${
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
                                void handleTaskStatusChange(task, e.target.value as TaskStatus)
                              }
                              className={`rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer ${stMeta.badge}`}
                            >
                              {(Object.keys(TASK_STATUS_META) as TaskStatus[]).map((st) => (
                                <option
                                  key={st}
                                  value={st}
                                  disabled={st === 'done' && !canManageProjects}
                                >
                                  {TASK_STATUS_META[st].label}
                                </option>
                              ))}
                            </select>
                          </div>

                          {task.description && (
                            <p className="text-xs text-slate-600">{task.description}</p>
                          )}

                          {task.status === 'blocked' && task.blocked_reason && (
                            <div className="rounded-lg bg-red-50 border border-red-200 px-2.5 py-1 text-[11px] text-red-800">
                              Причина блокування: {task.blocked_reason}
                            </div>
                          )}

                          {Array.isArray(task.checklist) && task.checklist.length > 0 && (
                            <div className="space-y-1 pt-1 border-t border-slate-100">
                              {task.checklist.map((item) => (
                                <label
                                  key={item.id}
                                  className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    checked={item.done}
                                    onChange={() => void handleChecklistToggle(task, item.id)}
                                    className="rounded border-slate-300"
                                  />
                                  <span className={item.done ? 'line-through text-slate-400' : ''}>
                                    {item.text}
                                  </span>
                                </label>
                              ))}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1">
                            <span className={`px-1.5 py-0.5 rounded font-medium ${prMeta.badge}`}>
                              {prMeta.label}
                            </span>
                            <span>
                              {task.assignee_name || 'Без виконавця'}
                              {task.due_date ? ` · до ${task.due_date}` : ''}
                            </span>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* МОДАЛКА СТВОРЕННЯ ЗАДАЧІ */}
      {showNewTaskModal && selectedProject && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateTask}
            className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 p-5 space-y-3 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Нова задача · {selectedProject.title}</h3>
              <button
                type="button"
                onClick={() => setShowNewTaskModal(false)}
                className="text-slate-400 hover:text-slate-700 text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <input
              type="text"
              required
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Назва задачі"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />

            <textarea
              rows={2}
              value={taskDesc}
              onChange={(e) => setTaskDesc(e.target.value)}
              placeholder="Опис / технічні деталі"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={taskSubmoduleId}
                onChange={(e) => setTaskSubmoduleId(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">Загальний об’єкт</option>
                {submodules.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>

              <select
                value={taskAssigneeId}
                onChange={(e) => setTaskAssigneeId(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">Виконавець не призначений</option>
                {teamMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name}
                  </option>
                ))}
              </select>

              <select
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              >
                {(Object.keys(TASK_PRIORITY_META) as TaskPriority[]).map((pr) => (
                  <option key={pr} value={pr}>
                    {TASK_PRIORITY_META[pr].label}
                  </option>
                ))}
              </select>

              <input
                type="date"
                value={taskDueDate}
                onChange={(e) => setTaskDueDate(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <textarea
              rows={3}
              value={taskChecklistRaw}
              onChange={(e) => setTaskChecklistRaw(e.target.value)}
              placeholder="Чекліст (кожен пункт з нового рядка)"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowNewTaskModal(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs cursor-pointer"
              >
                Скасувати
              </button>
              <button
                type="submit"
                disabled={savingTask}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {savingTask ? 'Збереження...' : 'Поставити задачу'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
