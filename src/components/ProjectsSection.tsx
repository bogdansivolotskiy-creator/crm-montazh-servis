import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BOILER_EQUIPMENT_OPTIONS,
  BOILER_HEAT_SOURCES,
  REFRIGERATION_SYSTEMS,
  REFRIGERATION_WORK_MODES,
  WORK_SPHERES,
  getSphereLabel,
} from '../constants/crm'
import {
  createProjectItem,
  deleteProjectItem,
  fetchProjectsByKind,
  fetchTeamMembers,
  getClientPhone,
  getProjectNotes,
  getProjectTitle,
  updateProjectNotes,
  updateProjectOverview,
  updateProjectStage,
} from '../services/projectsService'
import type { ProjectKind, ProjectRow, TeamMember } from '../types/crm'
import PhotoReportBlock from './PhotoReportBlock'

interface ProjectsSectionProps {
  kind: ProjectKind
  currentUserId?: string
  isAdmin?: boolean
  onDataChanged?: () => void
}

export default function ProjectsSection({
  kind,
  currentUserId,
  isAdmin = false,
  onDataChanged,
}: ProjectsSectionProps) {
  const isLarge = kind === 'large_project'

  const [projects, setProjects] = useState<ProjectRow[]>([])
  const [team, setTeam] = useState<TeamMember[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards')
  const [search, setSearch] = useState('')
  const [stageFilter, setStageFilter] = useState<'all' | 'active' | 'completed'>('all')
  const [sphereFilter, setSphereFilter] = useState<string>('all')

  // Створення нового запису
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [title, setTitle] = useState('')
  const [clientName, setClientName] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [geolocation, setGeolocation] = useState('')
  const [googleMapsUrl, setGoogleMapsUrl] = useState('')
  const [notes, setNotes] = useState('')
  const [selectedSpheres, setSelectedSpheres] = useState<string[]>(['hvac'])
  const [assignedIds, setAssignedIds] = useState<string[]>([])

  // Параметри котельні та теплогенераторів (мультивибір)
  const [heatSources, setHeatSources] = useState<string[]>(['gas_boiler'])
  const [boilerPowerKw, setBoilerPowerKw] = useState<string>('')
  const [boilerEquipment, setBoilerEquipment] = useState<string[]>([
    'buffer_tank',
    'pump_groups',
  ])

  // Структура промхолоду (монтажі та сервіс)
  const [coldModes, setColdModes] = useState<string[]>(['cold_service'])
  const [coldSystems, setColdSystems] = useState<string[]>(['cold_chambers'])
  const [coldTempRegime, setColdTempRegime] = useState<string>('')
  const [coldRefrigerant, setColdRefrigerant] = useState<string>('')

  // Картка обраного проєкту / заявки
  const [selectedProject, setSelectedProject] = useState<ProjectRow | null>(null)
  const [editAddress, setEditAddress] = useState('')
  const [editGeolocation, setEditGeolocation] = useState('')
  const [editMapsUrl, setEditMapsUrl] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [editStage, setEditStage] = useState<'active' | 'completed'>('active')
  const [editNextServiceDate, setEditNextServiceDate] = useState('')
  const [editRemindMonths, setEditRemindMonths] = useState<number>(3)
  const [editAssignedIds, setEditAssignedIds] = useState<string[]>([])
  const [savingEdit, setSavingEdit] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [quickNoteDraft, setQuickNoteDraft] = useState('')

  const loadData = useCallback(async () => {
    setLoading(true)
    setErrorMsg(null)
    try {
      const [rows, members] = await Promise.all([
        fetchProjectsByKind(kind, currentUserId, isAdmin),
        fetchTeamMembers(),
      ])
      setProjects(rows)
      setTeam(members)
      onDataChanged?.()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка завантаження даних')
    } finally {
      setLoading(false)
    }
  }, [kind, currentUserId, isAdmin, onDataChanged])

  useEffect(() => {
    loadData()
  }, [loadData])

  function openProjectModal(item: ProjectRow) {
    setSelectedProject(item)
    setEditAddress(item.address || '')
    setEditGeolocation(item.geolocation || '')
    setEditMapsUrl(item.google_maps_url || '')
    setEditNotes(getProjectNotes(item))
    setEditStage(item.stage === 'completed' ? 'completed' : 'active')
    setEditNextServiceDate(item.next_service_date ? item.next_service_date.slice(0, 10) : '')
    setEditRemindMonths(item.remind_months_before || 3)
    setEditAssignedIds(Array.isArray(item.assigned_user_ids) ? item.assigned_user_ids : [])
    setQuickNoteDraft(getProjectNotes(item))
  }

  function toggleSphere(sphereId: string) {
    setSelectedSpheres((prev) =>
      prev.includes(sphereId)
        ? prev.length > 1
          ? prev.filter((id) => id !== sphereId)
          : prev
        : [...prev, sphereId]
    )
  }

  function toggleAssigned(userId: string, target: 'create' | 'edit') {
    const setter = target === 'create' ? setAssignedIds : setEditAssignedIds
    setter((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    )
  }

  function toggleHeatSource(sourceId: string) {
    setHeatSources((prev) =>
      prev.includes(sourceId) ? prev.filter((id) => id !== sourceId) : [...prev, sourceId]
    )
  }

  function toggleBoilerEquipment(eqId: string) {
    setBoilerEquipment((prev) =>
      prev.includes(eqId) ? prev.filter((id) => id !== eqId) : [...prev, eqId]
    )
  }

  function toggleColdMode(modeId: string) {
    setColdModes((prev) =>
      prev.includes(modeId) ? prev.filter((id) => id !== modeId) : [...prev, modeId]
    )
  }

  function toggleColdSystem(sysId: string) {
    setColdSystems((prev) =>
      prev.includes(sysId) ? prev.filter((id) => id !== sysId) : [...prev, sysId]
    )
  }

  function buildFinalNotes(): string {
    const lines: string[] = []

    const hasBoilerOrHeatPump =
      selectedSpheres.includes('boiler_room') || selectedSpheres.includes('heat_pump')
    if (hasBoilerOrHeatPump) {
      const sourceLabels = heatSources
        .map((id) => BOILER_HEAT_SOURCES.find((s) => s.id === id)?.label || id)
        .filter(Boolean)
      const eqLabels = boilerEquipment
        .map((id) => BOILER_EQUIPMENT_OPTIONS.find((o) => o.id === id)?.label || id)
        .filter(Boolean)

      if (sourceLabels.length > 0) {
        lines.push(`Джерела тепла: ${sourceLabels.join(', ')}`)
      }
      if (boilerPowerKw.trim()) {
        lines.push(`Потужність: ${boilerPowerKw.trim()} кВт`)
      }
      if (eqLabels.length > 0) {
        lines.push(`Вузли та обладнання котельні: ${eqLabels.join(', ')}`)
      }
    }

    if (selectedSpheres.includes('refrigeration')) {
      const modeLabels = coldModes
        .map((id) => REFRIGERATION_WORK_MODES.find((m) => m.id === id)?.label || id)
        .filter(Boolean)
      const sysLabels = coldSystems
        .map((id) => REFRIGERATION_SYSTEMS.find((s) => s.id === id)?.label || id)
        .filter(Boolean)

      if (modeLabels.length > 0) {
        lines.push(`Промхолод — роботи: ${modeLabels.join(', ')}`)
      }
      if (sysLabels.length > 0) {
        lines.push(`Обладнання промхолоду: ${sysLabels.join(', ')}`)
      }
      if (coldTempRegime.trim()) {
        lines.push(`Температурний режим: ${coldTempRegime.trim()}`)
      }
      if (coldRefrigerant.trim()) {
        lines.push(`Холодоагент: ${coldRefrigerant.trim()}`)
      }
    }

    if (notes.trim()) {
      lines.push(notes.trim())
    }

    return lines.join('\n')
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErrorMsg(null)
    setStatusMsg(null)
    setCreating(true)
    try {
      await createProjectItem({
        kind,
        title,
        clientName,
        phone,
        address,
        geolocation,
        googleMapsUrl,
        notes: buildFinalNotes(),
        spheres: selectedSpheres,
        assignedUserIds: assignedIds,
        currentUserId,
      })
      setTitle('')
      setClientName('')
      setPhone('')
      setAddress('')
      setGeolocation('')
      setGoogleMapsUrl('')
      setNotes('')
      setBoilerPowerKw('')
      setColdTempRegime('')
      setColdRefrigerant('')
      setAssignedIds([])
      setIsCreateOpen(false)
      setStatusMsg(isLarge ? 'Об’єкт створено' : 'Заявку створено')
      await loadData()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не вдалося створити запис')
    } finally {
      setCreating(false)
    }
  }

  async function handleDeleteItem(item: ProjectRow) {
    const label = getProjectTitle(item)
    const confirmed = window.confirm(
      `Видалити "${label}"? Цю дію не можна буде скасувати.`
    )
    if (!confirmed) return

    setDeletingId(item.id)
    setErrorMsg(null)
    setStatusMsg(null)
    try {
      await deleteProjectItem(item.id)
      if (selectedProject?.id === item.id) {
        setSelectedProject(null)
      }
      setStatusMsg(isLarge ? 'Об’єкт видалено' : 'Заявку видалено')
      await loadData()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не вдалося видалити запис')
    } finally {
      setDeletingId(null)
    }
  }

  async function handleSaveOverview(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedProject) return
    setSavingEdit(true)
    setErrorMsg(null)
    try {
      await updateProjectOverview(selectedProject.id, {
        address: editAddress,
        geolocation: editGeolocation,
        googleMapsUrl: editMapsUrl,
        notes: editNotes,
        stage: editStage,
        nextServiceDate: editNextServiceDate || undefined,
        remindMonthsBefore: editRemindMonths,
        assignedUserIds: editAssignedIds,
        includeAccessFields: isAdmin,
        viewerIds: selectedProject.viewer_ids || [],
        editorIds: selectedProject.editor_ids || [],
      })
      setStatusMsg('Зміни збережено')
      setSelectedProject(null)
      await loadData()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка збереження')
    } finally {
      setSavingEdit(false)
    }
  }

  async function handleToggleStage(item: ProjectRow) {
    const nextStage = item.stage === 'completed' ? 'active' : 'completed'
    setErrorMsg(null)
    try {
      await updateProjectStage(item.id, nextStage)
      setStatusMsg(nextStage === 'completed' ? 'Переведено в завершені' : 'Повернено в роботу')
      await loadData()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не вдалося оновити статус')
    }
  }

  async function handleQuickNoteSave(itemId: string) {
    setErrorMsg(null)
    try {
      await updateProjectNotes(itemId, quickNoteDraft)
      setStatusMsg('Нотатку оновлено')
      await loadData()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не вдалося оновити нотатку')
    }
  }

  const stats = useMemo(() => {
    const total = projects.length
    const active = projects.filter((p) => p.stage !== 'completed').length
    const completed = projects.filter((p) => p.stage === 'completed').length
    return { total, active, completed }
  }, [projects])

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase()
    return projects.filter((item) => {
      const currentStage = item.stage === 'completed' ? 'completed' : 'active'
      if (stageFilter !== 'all' && currentStage !== stageFilter) return false

      const itemSpheres =
        Array.isArray(item.work_types) && item.work_types.length > 0
          ? item.work_types
          : item.vertical
          ? [item.vertical]
          : []
      if (sphereFilter !== 'all' && !itemSpheres.includes(sphereFilter)) return false

      if (!q) return true
      const haystack = [
        getProjectTitle(item),
        item.client_name || '',
        getClientPhone(item),
        item.address || '',
        getProjectNotes(item),
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [projects, search, stageFilter, sphereFilter])

  const teamMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const member of team) {
      map.set(member.id, member.full_name || member.email || 'Учасник')
    }
    return map
  }, [team])

  return (
    <div className="space-y-5">
      {/* Заголовок та кнопка створення */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {isLarge ? 'Великі монтажі' : 'Швидкі заявки'}
          </h2>
          <p className="text-xs text-slate-500">
            {isLarge
              ? 'Проєкти та об’єкти з напрямками робіт, адресами та відповідальною командою'
              : 'Оперативні виїзди, сервіс, діагностика та швидкі монтажі'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreateOpen((v) => !v)}
          className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-medium transition cursor-pointer"
        >
          {isCreateOpen
            ? 'Закрити форму'
            : isLarge
            ? '+ Новий об’єкт'
            : '+ Створити швидку заявку'}
        </button>
      </div>

      {/* 4 картки-лічильники */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setStageFilter('all')}
          className={`text-left rounded-xl p-3.5 border transition cursor-pointer ${
            stageFilter === 'all'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-slate-50/80 hover:bg-slate-100 text-slate-900 border-slate-200'
          }`}
        >
          <div className="text-2xl font-bold">{stats.total}</div>
          <div className={`text-xs mt-0.5 ${stageFilter === 'all' ? 'text-slate-300' : 'text-slate-500'}`}>
            {isLarge ? 'Усі об’єкти' : 'Усі заявки'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStageFilter('active')}
          className={`text-left rounded-xl p-3.5 border transition cursor-pointer ${
            stageFilter === 'active'
              ? 'bg-amber-500 text-white border-amber-500'
              : 'bg-slate-50/80 hover:bg-slate-100 text-slate-900 border-slate-200'
          }`}
        >
          <div className="text-2xl font-bold">{stats.active}</div>
          <div className={`text-xs mt-0.5 ${stageFilter === 'active' ? 'text-amber-50' : 'text-slate-500'}`}>
            В роботі
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStageFilter('completed')}
          className={`text-left rounded-xl p-3.5 border transition cursor-pointer ${
            stageFilter === 'completed'
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-slate-50/80 hover:bg-slate-100 text-slate-900 border-slate-200'
          }`}
        >
          <div className="text-2xl font-bold">{stats.completed}</div>
          <div className={`text-xs mt-0.5 ${stageFilter === 'completed' ? 'text-emerald-50' : 'text-slate-500'}`}>
            Завершені
          </div>
        </button>

        <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200 text-slate-900">
          <div className="text-2xl font-bold">{filteredProjects.length}</div>
          <div className="text-xs text-slate-500 mt-0.5">Показано за фільтром</div>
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

      {/* Форма створення */}
      {isCreateOpen && (
        <form
          onSubmit={handleCreateSubmit}
          className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4"
        >
          <div className="font-semibold text-sm text-slate-900">
            {isLarge ? 'Новий об’єкт монтажу' : 'Нова швидка заявка'}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">
                {isLarge ? 'Назва об’єкта *' : 'Суть заявки *'}
              </span>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={isLarge ? 'Напр., Будинок №15 / ЖК Сонячний' : 'Напр., Чищення кондиціонера'}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Клієнт</span>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Ім’я або компанія"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Телефон</span>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+380..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Адреса</span>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Місто, вулиця, будинок"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Геолокація</span>
              <input
                type="text"
                value={geolocation}
                onChange={(e) => setGeolocation(e.target.value)}
                placeholder="Координати або орієнтир"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Google Maps посилання</span>
              <input
                type="text"
                value={googleMapsUrl}
                onChange={(e) => setGoogleMapsUrl(e.target.value)}
                placeholder="https://maps.google.com/..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-medium text-slate-700 block">
              Напрямки робіт (можна обрати кілька)
            </span>
            <div className="flex flex-wrap gap-2">
              {WORK_SPHERES.map((sphere) => {
                const active = selectedSpheres.includes(sphere.id)
                return (
                  <button
                    key={sphere.id}
                    type="button"
                    onClick={() => toggleSphere(sphere.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {sphere.label}
                  </button>
                )
              })}
            </div>
          </div>

          {(selectedSpheres.includes('boiler_room') ||
            selectedSpheres.includes('heat_pump')) && (
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800">
                  Параметри котельні та теплогенерації
                </span>
                <input
                  type="text"
                  value={boilerPowerKw}
                  onChange={(e) => setBoilerPowerKw(e.target.value)}
                  placeholder="Потужність, кВт (напр., 24)"
                  className="w-full sm:w-52 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-600">
                    Тип котла / теплового джерела (можна обрати кілька)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setHeatSources(
                        heatSources.length === BOILER_HEAT_SOURCES.length
                          ? []
                          : BOILER_HEAT_SOURCES.map((s) => s.id)
                      )
                    }
                    className="text-[11px] text-slate-500 hover:text-slate-900 underline cursor-pointer"
                  >
                    {heatSources.length === BOILER_HEAT_SOURCES.length
                      ? 'Зняти всі'
                      : 'Обрати всі'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {BOILER_HEAT_SOURCES.map((src) => {
                    const active = heatSources.includes(src.id)
                    return (
                      <button
                        key={src.id}
                        type="button"
                        onClick={() => toggleHeatSource(src.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                          active
                            ? 'bg-amber-600 text-white border-amber-600'
                            : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {src.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-600">
                    Вузли та обладнання котельні
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setBoilerEquipment(
                        boilerEquipment.length === BOILER_EQUIPMENT_OPTIONS.length
                          ? []
                          : BOILER_EQUIPMENT_OPTIONS.map((o) => o.id)
                      )
                    }
                    className="text-[11px] text-slate-500 hover:text-slate-900 underline cursor-pointer"
                  >
                    {boilerEquipment.length === BOILER_EQUIPMENT_OPTIONS.length
                      ? 'Зняти всі'
                      : 'Обрати всі'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {BOILER_EQUIPMENT_OPTIONS.map((eq) => {
                    const active = boilerEquipment.includes(eq.id)
                    return (
                      <button
                        key={eq.id}
                        type="button"
                        onClick={() => toggleBoilerEquipment(eq.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                          active
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {eq.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Окрема структура для промхолоду: монтажі та сервіс */}
          {selectedSpheres.includes('refrigeration') && (
            <div className="bg-cyan-50/50 border border-cyan-200 rounded-xl p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-slate-900">
                    Промхолод — монтажі та сервіс
                  </span>
                  <span className="text-[11px] text-slate-600 ml-2">
                    ({isLarge ? 'Монтажні об’єкти та системи' : 'Сервісні виїзди, ТО та ремонти'})
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 w-full sm:w-auto">
                  <input
                    type="text"
                    value={coldTempRegime}
                    onChange={(e) => setColdTempRegime(e.target.value)}
                    placeholder="Режим, напр. -18°C або +2..+6°C"
                    className="w-full sm:w-48 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  />
                  <input
                    type="text"
                    value={coldRefrigerant}
                    onChange={(e) => setColdRefrigerant(e.target.value)}
                    placeholder="Фреон / холодоагент (R404A, R449A...)"
                    className="w-full sm:w-52 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] font-medium text-slate-700 block">
                  Тип робіт по промхолоду (можна обрати кілька)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {REFRIGERATION_WORK_MODES.map((m) => {
                    const active = coldModes.includes(m.id)
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleColdMode(m.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                          active
                            ? 'bg-cyan-700 text-white border-cyan-700'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {m.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] font-medium text-slate-700 block">
                  Системи та обладнання промхолоду
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {REFRIGERATION_SYSTEMS.map((sys) => {
                    const active = coldSystems.includes(sys.id)
                    return (
                      <button
                        key={sys.id}
                        type="button"
                        onClick={() => toggleColdSystem(sys.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {sys.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {team.length > 0 && (
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-slate-700 block">Відповідальні</span>
              <div className="flex flex-wrap gap-2">
                {team.map((member) => {
                  const active = assignedIds.includes(member.id)
                  return (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => toggleAssigned(member.id, 'create')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {member.full_name || member.email || member.id}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Нотатки / Опис робіт</span>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Деталі доступу, обладнання, задачі..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsCreateOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-700 cursor-pointer"
            >
              Скасувати
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs sm:text-sm font-medium cursor-pointer"
            >
              {creating ? 'Збереження...' : 'Зберегти'}
            </button>
          </div>
        </form>
      )}

      {/* Пошук, фільтри та перемикач вигляду */}
      <div className="flex flex-col md:flex-row gap-2.5">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Пошук за назвою, клієнтом, телефоном або адресою..."
          className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
        />

        <select
          value={sphereFilter}
          onChange={(e) => setSphereFilter(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
        >
          <option value="all">Усі напрямки</option>
          {WORK_SPHERES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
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

      {/* Список або таблиця */}
      {loading ? (
        <div className="py-10 text-center text-sm text-slate-500">Завантаження записів...</div>
      ) : filteredProjects.length === 0 ? (
        <div className="py-10 text-center border border-dashed border-slate-300 rounded-2xl text-sm text-slate-500">
          Записів ще немає або вони не підходять під поточні фільтри.
        </div>
      ) : viewMode === 'table' ? (
        <div className="overflow-x-auto border border-slate-200 rounded-2xl">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-3.5 font-semibold">Назва</th>
                <th className="py-2.5 px-3.5 font-semibold">Клієнт</th>
                <th className="py-2.5 px-3.5 font-semibold">Адреса</th>
                <th className="py-2.5 px-3.5 font-semibold">Статус</th>
                <th className="py-2.5 px-3.5 font-semibold text-right">Дії</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredProjects.map((item) => {
                const isCompleted = item.stage === 'completed'
                const isDeleting = deletingId === item.id
                return (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3.5 font-semibold text-slate-900">
                      <button
                        type="button"
                        onClick={() => openProjectModal(item)}
                        className="text-left hover:underline cursor-pointer"
                      >
                        {getProjectTitle(item)}
                      </button>
                    </td>
                    <td className="py-3 px-3.5 text-slate-600">
                      {item.client_name || getClientPhone(item) || '—'}
                    </td>
                    <td className="py-3 px-3.5 text-slate-600">{item.address || '—'}</td>
                    <td className="py-3 px-3.5">
                      <span
                        className={`inline-block text-xs px-2.5 py-0.5 rounded-full font-medium ${
                          isCompleted
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {isCompleted ? 'Завершено' : 'В роботі'}
                      </span>
                    </td>
                    <td className="py-3 px-3.5 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openProjectModal(item)}
                        className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Картка
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleStage(item)}
                        className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        {isCompleted ? 'В роботу' : 'Завершити'}
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => handleDeleteItem(item)}
                        className="px-2.5 py-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 disabled:opacity-50 text-xs font-medium text-red-700 cursor-pointer"
                      >
                        {isDeleting ? '...' : 'Видалити'}
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredProjects.map((item) => {
            const spheres =
              Array.isArray(item.work_types) && item.work_types.length > 0
                ? item.work_types
                : item.vertical
                ? [item.vertical]
                : []
            const assignedNames = (item.assigned_user_ids || [])
              .map((id) => teamMap.get(id))
              .filter(Boolean)
            const isCompleted = item.stage === 'completed'
            const isDeleting = deletingId === item.id

            return (
              <div
                key={item.id}
                className="border border-slate-200 rounded-2xl p-4 bg-white hover:border-slate-300 transition flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openProjectModal(item)}
                      className="text-left font-bold text-sm sm:text-base text-slate-900 hover:underline cursor-pointer"
                    >
                      {getProjectTitle(item)}
                    </button>
                    <span
                      className={`shrink-0 text-xs px-2.5 py-0.5 rounded-full font-medium ${
                        isCompleted
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {isCompleted ? 'Завершено' : 'В роботі'}
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 space-y-0.5">
                    {(item.client_name || getClientPhone(item)) && (
                      <div>
                        Клієнт: {item.client_name || '—'}{' '}
                        {getClientPhone(item) ? `· ${getClientPhone(item)}` : ''}
                      </div>
                    )}
                    {item.address && <div>Адреса: {item.address}</div>}
                  </div>

                  {getProjectNotes(item) && (
                    <p className="text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded-xl p-2.5 line-clamp-3 whitespace-pre-line">
                      {getProjectNotes(item)}
                    </p>
                  )}
                </div>

                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap gap-1.5">
                    {spheres.map((sp) => (
                      <span
                        key={sp}
                        className="text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium"
                      >
                        {getSphereLabel(sp)}
                      </span>
                    ))}
                    <span className="text-xs px-2 py-0.5 rounded-md bg-slate-50 text-slate-500">
                      {assignedNames.length > 0
                        ? `Команда: ${assignedNames.join(', ')}`
                        : 'Без виконавців'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => openProjectModal(item)}
                      className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Відкрити картку
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleStage(item)}
                      className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-medium text-white cursor-pointer"
                    >
                      {isCompleted ? 'Повернути в роботу' : 'Завершити'}
                    </button>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => handleDeleteItem(item)}
                      className="px-3 py-1.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 disabled:opacity-50 text-xs font-medium text-red-700 cursor-pointer"
                    >
                      {isDeleting ? 'Видалення...' : 'Видалити'}
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Картка об'єкта / заявки з фотозвітом */}
      {selectedProject && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {isLarge ? 'Картка об’єкта' : 'Картка заявки'}
                </div>
                <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                  {getProjectTitle(selectedProject)}
                </h3>
                <div className="text-xs text-slate-500 mt-0.5">
                  Статус: {selectedProject.stage === 'completed' ? 'Завершено' : 'В роботі'}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={deletingId === selectedProject.id}
                  onClick={() => handleDeleteItem(selectedProject)}
                  className="text-xs px-3 py-1.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-medium cursor-pointer"
                >
                  {deletingId === selectedProject.id ? 'Видалення...' : 'Видалити'}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedProject(null)}
                  className="text-xs px-3 py-1.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Закрити
                </button>
              </div>
            </div>

            {/* 4 міні-плитки розділів картки */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="text-xs font-bold text-slate-900">Клієнт</div>
                <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                  {selectedProject.client_name || 'Не вказано'}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {getClientPhone(selectedProject) || 'Без телефону'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="text-xs font-bold text-slate-900">Проєкт / Напрям</div>
                <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                  {getSphereLabel(
                    (Array.isArray(selectedProject.work_types) && selectedProject.work_types[0]) ||
                      selectedProject.vertical ||
                      'general'
                  )}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {isLarge ? 'Великий монтаж' : 'Швидка заявка'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="text-xs font-bold text-slate-900">Планування / ТО</div>
                <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                  {editNextServiceDate || 'Дата не задана'}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  Нагадування: за {editRemindMonths} міс.
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="text-xs font-bold text-slate-900">Команда</div>
                <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                  {editAssignedIds.length > 0 ? `${editAssignedIds.length} осіб` : 'Не призначено'}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  Оперативне керування
                </div>
              </div>
            </div>

            {/* Швидка нотатка */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
              <span className="text-xs font-semibold text-slate-700 block">Швидка нотатка</span>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={quickNoteDraft}
                  onChange={(e) => setQuickNoteDraft(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => handleQuickNoteSave(selectedProject.id)}
                  className="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-medium cursor-pointer"
                >
                  Оновити нотатку
                </button>
              </div>
            </div>

            {/* Фотозвіт робіт на об'єкті / заявці */}
            <PhotoReportBlock
              projectId={selectedProject.id}
              clientName={selectedProject.client_name || ''}
              clientPhone={getClientPhone(selectedProject)}
              sourceKind={isLarge ? 'large_project' : 'quick_request'}
              sourceTitle={getProjectTitle(selectedProject)}
            />

            <form onSubmit={handleSaveOverview} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Стадія</span>
                  <select
                    value={editStage}
                    onChange={(e) => setEditStage(e.target.value as 'active' | 'completed')}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="active">В роботі</option>
                    <option value="completed">Завершено</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Адреса</span>
                  <input
                    type="text"
                    value={editAddress}
                    onChange={(e) => setEditAddress(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Геолокація</span>
                  <input
                    type="text"
                    value={editGeolocation}
                    onChange={(e) => setEditGeolocation(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Google Maps URL</span>
                  <input
                    type="text"
                    value={editMapsUrl}
                    onChange={(e) => setEditMapsUrl(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Наступне ТО</span>
                  <input
                    type="date"
                    value={editNextServiceDate}
                    onChange={(e) => setEditNextServiceDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Нагадати за (місяців)</span>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={editRemindMonths}
                    onChange={(e) => setEditRemindMonths(Number(e.target.value) || 3)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </label>
              </div>

              {team.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-slate-700 block">Призначені виконавці</span>
                  <div className="flex flex-wrap gap-2">
                    {team.map((member) => {
                      const active = editAssignedIds.includes(member.id)
                      return (
                        <button
                          key={member.id}
                          type="button"
                          onClick={() => toggleAssigned(member.id, 'edit')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                            active
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {member.full_name || member.email || member.id}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Нотатки</span>
                <textarea
                  rows={3}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedProject(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-700 cursor-pointer"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs sm:text-sm font-medium cursor-pointer"
                >
                  {savingEdit ? 'Збереження...' : 'Зберегти зміни'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}