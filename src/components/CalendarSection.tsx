import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  createCalendarEvent,
  deleteCalendarEvent,
  fetchCalendarEvents,
  getEventTypeLabel,
  toggleCalendarEventCompleted,
  type CalendarEventItem,
  type CalendarEventType,
} from '../services/calendarService'
import { fetchTeamMembers } from '../services/projectsService'
import type { TeamMember } from '../types/crm'
import PhotoReportBlock from './PhotoReportBlock'

interface CalendarSectionProps {
  currentUserId?: string
  onDataChanged?: () => void
}

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд']
const MONTHS_UA = [
  'Січень',
  'Лютий',
  'Березень',
  'Квітень',
  'Травень',
  'Червень',
  'Липень',
  'Серпень',
  'Вересень',
  'Жовтень',
  'Листопад',
  'Грудень',
]

function toIsoDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function getTypeBadgeStyle(type: CalendarEventType): string {
  switch (type) {
    case 'mount':
      return 'bg-emerald-100 text-emerald-800'
    case 'service':
      return 'bg-blue-100 text-blue-800'
    case 'maintenance':
      return 'bg-amber-100 text-amber-800'
    case 'survey':
      return 'bg-purple-100 text-purple-800'
    default:
      return 'bg-slate-100 text-slate-700'
  }
}

export default function CalendarSection({
  currentUserId,
  onDataChanged,
}: CalendarSectionProps) {
  const todayIso = useMemo(() => toIsoDate(new Date()), [])

  const [events, setEvents] = useState<CalendarEventItem[]>([])
  const [team, setTeam] = useState<TeamMember[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const [viewMode, setViewMode] = useState<'month' | 'agenda'>('month')
  const [typeFilter, setTypeFilter] = useState<'all' | CalendarEventType>('all')
  const [onlyMine, setOnlyMine] = useState(false)

  // Поточний місяць і вибраний день
  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })
  const [selectedDate, setSelectedDate] = useState<string>(todayIso)

  // Форма створення події
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [title, setTitle] = useState('')
  const [eventType, setEventType] = useState<CalendarEventType>('maintenance')
  const [eventDate, setEventDate] = useState(todayIso)
  const [eventTime, setEventTime] = useState('09:00')
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>('')
  const [assignee, setAssignee] = useState('')
  const [clientName, setClientName] = useState('')
  const [clientPhone, setClientPhone] = useState('')
  const [geolocation, setGeolocation] = useState('')
  const [address, setAddress] = useState('')
  const [notes, setNotes] = useState('')

  const [busyId, setBusyId] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setErrorMsg(null)
    try {
      const [list, members] = await Promise.all([
        fetchCalendarEvents(),
        fetchTeamMembers(),
      ])
      setEvents(list)
      setTeam(members)
      onDataChanged?.()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка завантаження календаря')
    } finally {
      setLoading(false)
    }
  }, [onDataChanged])

  useEffect(() => {
    loadData()
  }, [loadData])

  function handleSelectWorker(workerId: string) {
    setSelectedWorkerId(workerId)
    if (!workerId) {
      setAssignee('')
      return
    }
    const member = team.find((m) => m.id === workerId)
    if (member) {
      setAssignee(member.full_name || member.email || '')
    }
  }

  const filteredEvents = useMemo(() => {
    return events.filter((e) => {
      if (typeFilter !== 'all' && e.eventType !== typeFilter) return false
      if (onlyMine && currentUserId) {
        const raw = e as unknown as { assigned_user_id?: string | null }
        if (raw.assigned_user_id && raw.assigned_user_id !== currentUserId) {
          return false
        }
      }
      return true
    })
  }, [events, typeFilter, onlyMine, currentUserId])

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>()
    for (const ev of filteredEvents) {
      const list = map.get(ev.date) || []
      list.push(ev)
      map.set(ev.date, list)
    }
    return map
  }, [filteredEvents])

  const stats = useMemo(() => {
    const todayCount = events.filter((e) => e.date === todayIso && !e.completed).length
    const activeTotal = events.filter((e) => !e.completed).length
    const completedTotal = events.filter((e) => e.completed).length
    return { todayCount, activeTotal, completedTotal, total: events.length }
  }, [events, todayIso])

  const monthGridDays = useMemo(() => {
    const year = currentMonth.getFullYear()
    const month = currentMonth.getMonth()
    const firstDay = new Date(year, month, 1)
    const lastDay = new Date(year, month + 1, 0)

    const startOffset = (firstDay.getDay() + 6) % 7
    const cells: { dateIso: string; dayNumber: number; inMonth: boolean }[] = []

    for (let i = startOffset - 1; i >= 0; i--) {
      const d = new Date(year, month, -i)
      cells.push({ dateIso: toIsoDate(d), dayNumber: d.getDate(), inMonth: false })
    }

    for (let day = 1; day <= lastDay.getDate(); day++) {
      const d = new Date(year, month, day)
      cells.push({ dateIso: toIsoDate(d), dayNumber: day, inMonth: true })
    }

    while (cells.length % 7 !== 0) {
      const nextDayIndex = cells.length - startOffset - lastDay.getDate() + 1
      const d = new Date(year, month + 1, nextDayIndex)
      cells.push({ dateIso: toIsoDate(d), dayNumber: d.getDate(), inMonth: false })
    }

    return cells
  }, [currentMonth])

  const selectedDayEvents = useMemo(
    () => eventsByDate.get(selectedDate) || [],
    [eventsByDate, selectedDate]
  )

  function openCreateForDate(dateIso: string) {
    setEventDate(dateIso)
    setIsCreateOpen(true)
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault()
    setCreating(true)
    setErrorMsg(null)
    setStatusMsg(null)
    try {
      const workerName =
        assignee.trim() ||
        team.find((m) => m.id === selectedWorkerId)?.full_name ||
        team.find((m) => m.id === selectedWorkerId)?.email ||
        ''

      const combinedGeo = [geolocation.trim(), address.trim()].filter(Boolean).join(' · ')

      await createCalendarEvent({
        title,
        eventType,
        date: eventDate,
        time: eventTime,
        clientName,
        clientPhone,
        geolocation: combinedGeo,
        address: combinedGeo,
        assignee: workerName,
        assignedUserId: selectedWorkerId || null,
        assignedUserName: workerName,
        notes,
      } as Parameters<typeof createCalendarEvent>[0])

      setTitle('')
      setClientName('')
      setClientPhone('')
      setGeolocation('')
      setAddress('')
      setSelectedWorkerId('')
      setAssignee('')
      setNotes('')
      setIsCreateOpen(false)
      setSelectedDate(eventDate)
      setStatusMsg('Виїзд заплановано та прив’язано до клієнта й виконавця')
      await loadData()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка створення події')
    } finally {
      setCreating(false)
    }
  }

  async function handleToggleDone(ev: CalendarEventItem) {
    setBusyId(ev.id)
    setErrorMsg(null)
    try {
      await toggleCalendarEventCompleted(ev.id, !ev.completed)
      await loadData()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не вдалося оновити статус')
    } finally {
      setBusyId(null)
    }
  }

  async function handleDelete(ev: CalendarEventItem) {
    const ok = window.confirm(`Видалити подію "${ev.title}" (${ev.date})?`)
    if (!ok) return

    setBusyId(ev.id)
    setErrorMsg(null)
    setStatusMsg(null)
    try {
      await deleteCalendarEvent(ev.id)
      setStatusMsg('Подію видалено')
      await loadData()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не вдалося видалити подію')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-5">
      {/* Заголовок */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Календар робіт та виїздів</h2>
          <p className="text-xs text-slate-500">
            Планування монтажів, сервісних заявок, планового ТО та замірів з прив’язкою до клієнта і майстра
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEventDate(selectedDate || todayIso)
            setIsCreateOpen((v) => !v)
          }}
          className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-medium transition cursor-pointer"
        >
          {isCreateOpen ? 'Закрити форму' : '+ Запланувати виїзд'}
        </button>
      </div>

      {/* Лічильники */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => {
            setSelectedDate(todayIso)
            const now = new Date()
            setCurrentMonth(new Date(now.getFullYear(), now.getMonth(), 1))
          }}
          className="text-left rounded-xl p-3.5 border bg-slate-50/80 hover:bg-slate-100 border-slate-200 text-slate-900 transition cursor-pointer"
        >
          <div className="text-2xl font-bold">{stats.todayCount}</div>
          <div className="text-xs text-slate-500 mt-0.5">На сьогодні ({todayIso})</div>
        </button>

        <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200 text-slate-900">
          <div className="text-2xl font-bold">{stats.activeTotal}</div>
          <div className="text-xs text-slate-500 mt-0.5">Заплановано активних</div>
        </div>

        <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200 text-slate-900">
          <div className="text-2xl font-bold">{stats.completedTotal}</div>
          <div className="text-xs text-slate-500 mt-0.5">Виконано</div>
        </div>

        <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200 text-slate-900">
          <div className="text-2xl font-bold">{stats.total}</div>
          <div className="text-xs text-slate-500 mt-0.5">Усього в графіку</div>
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

      {/* Форма додавання події */}
      {isCreateOpen && (
        <form
          onSubmit={handleCreateSubmit}
          className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4"
        >
          <div className="font-semibold text-sm text-slate-900">Нова подія в календарі</div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-slate-700">Назва робіт / виїзду *</span>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Напр., ТО чиллера / Монтаж котельні"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Тип виїзду</span>
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value as CalendarEventType)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="mount">Монтаж</option>
                <option value="service">Сервіс / Ремонт</option>
                <option value="maintenance">Планове ТО</option>
                <option value="survey">Замір / Огляд</option>
                <option value="other">Інше</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Дата *</span>
              <input
                type="date"
                required
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Час</span>
              <input
                type="time"
                value={eventTime}
                onChange={(e) => setEventTime(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">
                Відповідальний працівник / бригада
              </span>
              {team.length > 0 ? (
                <select
                  value={selectedWorkerId}
                  onChange={(e) => handleSelectWorker(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">— Оберіть працівника зі списку —</option>
                  {team.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.full_name || member.email || member.id}
                      {member.role ? ` (${member.role})` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={assignee}
                  onChange={(e) => setAssignee(e.target.value)}
                  placeholder="Ім’я майстра або бригади"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              )}
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Клієнт</span>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Замовник або компанія"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">
                Телефон клієнта (прив’язка до картки)
              </span>
              <input
                type="tel"
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
                placeholder="+380..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">
                Геолокація / Координати або адреса
              </span>
              <input
                type="text"
                value={geolocation}
                onChange={(e) => setGeolocation(e.target.value)}
                placeholder="Координати, посилання або адреса"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Коментар до виїзду</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Що взяти з собою, деталі доступу, контакт на місці..."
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
              {creating ? 'Збереження...' : 'Зберегти в календар'}
            </button>
          </div>
        </form>
      )}

      {/* Панель фільтрів і перемикач вигляду */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', 'Усі'],
              ['mount', 'Монтаж'],
              ['service', 'Сервіс'],
              ['maintenance', 'ТО'],
              ['survey', 'Заміри'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTypeFilter(key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                typeFilter === key
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}

          {currentUserId && (
            <button
              type="button"
              onClick={() => setOnlyMine((v) => !v)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                onlyMine
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {onlyMine ? 'Лише мої виїзди' : 'Усі виїзди'}
            </button>
          )}
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
          <button
            type="button"
            onClick={() => setViewMode('month')}
            className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
              viewMode === 'month' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
            }`}
          >
            Сітка місяця
          </button>
          <button
            type="button"
            onClick={() => setViewMode('agenda')}
            className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
              viewMode === 'agenda' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
            }`}
          >
            Список графіка
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-10 text-center text-sm text-slate-500">Завантаження календаря...</div>
      ) : viewMode === 'agenda' ? (
        filteredEvents.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-slate-300 rounded-2xl text-sm text-slate-500">
            Подій у календарі ще немає.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredEvents.map((ev) => {
              const isBusy = busyId === ev.id
              const evPhone = (ev as unknown as { clientPhone?: string }).clientPhone || ''
              return (
                <div
                  key={ev.id}
                  className={`border rounded-2xl p-3.5 sm:p-4 space-y-3 ${
                    ev.completed
                      ? 'bg-slate-50/70 border-slate-200 opacity-75'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold px-2.5 py-0.5 rounded-lg bg-slate-900 text-white">
                          {ev.date} {ev.time ? `· ${ev.time}` : ''}
                        </span>
                        <span
                          className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${getTypeBadgeStyle(
                            ev.eventType
                          )}`}
                        >
                          {getEventTypeLabel(ev.eventType)}
                        </span>
                      </div>

                      <div
                        className={`font-bold text-sm sm:text-base ${
                          ev.completed ? 'line-through text-slate-500' : 'text-slate-900'
                        }`}
                      >
                        {ev.title}
                      </div>

                      <div className="text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                        {ev.clientName && <span>Клієнт: {ev.clientName}</span>}
                        {evPhone && <span>Тел.: {evPhone}</span>}
                        {ev.address && <span>Геолокація / Адреса: {ev.address}</span>}
                        {ev.assignee && <span>Виконавець: {ev.assignee}</span>}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleDone(ev)}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer ${
                          ev.completed
                            ? 'border-slate-300 bg-white text-slate-700'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        }`}
                      >
                        {ev.completed ? 'Повернути в роботу' : 'Виконано'}
                      </button>

                      {ev.source === 'table' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(ev)}
                          className="px-3 py-1.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-medium text-red-700 cursor-pointer"
                        >
                          Видалити
                        </button>
                      )}
                    </div>
                  </div>

                  <PhotoReportBlock
                    projectId={ev.id.startsWith('proj_') ? ev.id.replace(/^proj_/, '') : null}
                    calendarEventId={ev.source === 'table' ? ev.id : null}
                    clientName={ev.clientName}
                    clientPhone={evPhone}
                    sourceKind={ev.source === 'projects' ? 'quick_request' : 'calendar'}
                    sourceTitle={ev.title}
                  />
                </div>
              )
            })}
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 border border-slate-200 rounded-2xl p-3.5 sm:p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-sm sm:text-base text-slate-900">
                {MONTHS_UA[currentMonth.getMonth()]} {currentMonth.getFullYear()}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setCurrentMonth(
                      new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1)
                    )
                  }
                  className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  ←
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date()
                    setCurrentMonth(new Date(now.getFullYear(), now.getMonth(), 1))
                    setSelectedDate(todayIso)
                  }}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Сьогодні
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCurrentMonth(
                      new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1)
                    )
                  }
                  className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  →
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500">
              {WEEKDAYS.map((wd) => (
                <div key={wd} className="py-1">
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {monthGridDays.map((cell) => {
                const dayEvents = eventsByDate.get(cell.dateIso) || []
                const isSelected = cell.dateIso === selectedDate
                const isToday = cell.dateIso === todayIso

                return (
                  <button
                    key={cell.dateIso}
                    type="button"
                    onClick={() => setSelectedDate(cell.dateIso)}
                    className={`min-h-[66px] sm:min-h-[78px] rounded-xl p-1.5 border text-left flex flex-col justify-between transition cursor-pointer ${
                      isSelected
                        ? 'border-slate-900 bg-slate-900/5 ring-1 ring-slate-900'
                        : cell.inMonth
                        ? 'border-slate-200 bg-white hover:bg-slate-50'
                        : 'border-slate-100 bg-slate-50/50 text-slate-400'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`text-xs font-semibold w-5 h-5 rounded-full flex items-center justify-center ${
                          isToday ? 'bg-slate-900 text-white' : ''
                        }`}
                      >
                        {cell.dayNumber}
                      </span>
                      {dayEvents.length > 0 && (
                        <span className="text-[10px] font-bold px-1.5 rounded-full bg-slate-200 text-slate-800">
                          {dayEvents.length}
                        </span>
                      )}
                    </div>

                    <div className="space-y-0.5 w-full overflow-hidden">
                      {dayEvents.slice(0, 2).map((ev) => (
                        <div
                          key={ev.id}
                          className={`text-[10px] truncate px-1 py-0.5 rounded ${getTypeBadgeStyle(
                            ev.eventType
                          )}`}
                        >
                          {ev.time ? `${ev.time} ` : ''}
                          {ev.title}
                        </div>
                      ))}
                      {dayEvents.length > 2 && (
                        <div className="text-[10px] text-slate-500 pl-1">
                          +{dayEvents.length - 2} ще
                        </div>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="border border-slate-200 rounded-2xl p-4 bg-slate-50/60 space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs text-slate-500">Вибрана дата</div>
                  <div className="font-bold text-base text-slate-900">{selectedDate}</div>
                </div>
                <button
                  type="button"
                  onClick={() => openCreateForDate(selectedDate)}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer"
                >
                  + На цей день
                </button>
              </div>

              {selectedDayEvents.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-300 rounded-xl bg-white">
                  На {selectedDate} подій не заплановано.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[540px] overflow-y-auto">
                  {selectedDayEvents.map((ev) => {
                    const isBusy = busyId === ev.id
                    const evPhone = (ev as unknown as { clientPhone?: string }).clientPhone || ''
                    return (
                      <div
                        key={ev.id}
                        className="rounded-xl border border-slate-200 bg-white p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${getTypeBadgeStyle(
                              ev.eventType
                            )}`}
                          >
                            {getEventTypeLabel(ev.eventType)}
                          </span>
                          {ev.time && (
                            <span className="text-xs font-bold text-slate-700">{ev.time}</span>
                          )}
                        </div>

                        <div
                          className={`font-semibold text-sm ${
                            ev.completed ? 'line-through text-slate-400' : 'text-slate-900'
                          }`}
                        >
                          {ev.title}
                        </div>

                        {(ev.clientName || evPhone || ev.address || ev.assignee) && (
                          <div className="text-xs text-slate-600 space-y-0.5">
                            {ev.clientName && <div>Клієнт: {ev.clientName}</div>}
                            {evPhone && <div>Тел.: {evPhone}</div>}
                            {ev.address && <div>Геолокація / Адреса: {ev.address}</div>}
                            {ev.assignee && <div>Майстер: {ev.assignee}</div>}
                          </div>
                        )}

                        {ev.notes && (
                          <p className="text-xs text-slate-500 bg-slate-50 rounded-lg p-2">
                            {ev.notes}
                          </p>
                        )}

                        <PhotoReportBlock
                          projectId={
                            ev.id.startsWith('proj_') ? ev.id.replace(/^proj_/, '') : null
                          }
                          calendarEventId={ev.source === 'table' ? ev.id : null}
                          clientName={ev.clientName}
                          clientPhone={evPhone}
                          sourceKind={ev.source === 'projects' ? 'quick_request' : 'calendar'}
                          sourceTitle={ev.title}
                        />

                        <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-slate-100">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleDone(ev)}
                            className="px-2.5 py-1 rounded-lg border border-slate-300 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            {ev.completed ? 'Повернути' : 'Виконано'}
                          </button>

                          {ev.source === 'table' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDelete(ev)}
                              className="px-2.5 py-1 rounded-lg border border-red-200 bg-red-50 text-[11px] font-medium text-red-700 hover:bg-red-100 cursor-pointer"
                            >
                              Видалити
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}