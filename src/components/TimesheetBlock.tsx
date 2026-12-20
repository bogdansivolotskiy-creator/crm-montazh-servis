import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  calcHoursFromTimes,
  createWorkLog,
  deleteWorkLog,
  fetchTimesheetLookups,
  fetchWorkLogsByMonth,
  updateDayRateForUserDate,
  updateWorkerDailyRate,
  type TimesheetProjectOption,
  type TimesheetWorkerOption,
  type WorkLogEntry,
} from '../services/timesheetService'

interface TimesheetBlockProps {
  currentUserId?: string
  isAdmin?: boolean
  defaultProjectId?: string | null
  defaultProjectTitle?: string
  onChanged?: () => void
}

function currentMonthKey(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function todayIso(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`
}

export default function TimesheetBlock({
  currentUserId,
  isAdmin = false,
  defaultProjectId = null,
  defaultProjectTitle = '',
  onChanged,
}: TimesheetBlockProps) {
  const today = useMemo(() => todayIso(), [])
  const [month, setMonth] = useState(currentMonthKey)
  const [logs, setLogs] = useState<WorkLogEntry[]>([])
  const [workers, setWorkers] = useState<TimesheetWorkerOption[]>([])
  const [projects, setProjects] = useState<TimesheetProjectOption[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  // Форма щоденного заповнення
  const [userId, setUserId] = useState(currentUserId || '')
  const [projectId, setProjectId] = useState<string>(defaultProjectId || '')
  const [workDate, setWorkDate] = useState(today)
  const [startTime, setStartTime] = useState('09:00')
  const [endTime, setEndTime] = useState('17:00')
  const [manualHours, setManualHours] = useState('8')
  const [dailyRate, setDailyRate] = useState('0')
  const [notes, setNotes] = useState('')

  // Фільтри звіту
  const [filterWorkerId, setFilterWorkerId] = useState<string>(
    !isAdmin && currentUserId ? currentUserId : 'all'
  )
  const [filterProjectId, setFilterProjectId] = useState<string>(defaultProjectId || 'all')

  const loadAll = useCallback(async () => {
    setLoading(true)
    setErrorMsg(null)
    try {
      const [lookups, monthLogs] = await Promise.all([
        fetchTimesheetLookups(),
        fetchWorkLogsByMonth(month),
      ])
      setWorkers(lookups.workers)
      setProjects(lookups.projects)
      setLogs(monthLogs)

      const targetId = !isAdmin && currentUserId ? currentUserId : userId || currentUserId
      const found =
        lookups.workers.find((w) => w.id === targetId) || lookups.workers[0]
      if (found) {
        setUserId(found.id)
        setDailyRate(String(found.daily_rate || 0))
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка завантаження табелю')
    } finally {
      setLoading(false)
    }
  }, [month, isAdmin, currentUserId, userId])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  function handleWorkerChange(nextUserId: string) {
    setUserId(nextUserId)
    const found = workers.find((w) => w.id === nextUserId)
    if (found) {
      setDailyRate(String(found.daily_rate || 0))
    }
  }

  const calculatedHours = useMemo(() => {
    const fromRange = calcHoursFromTimes(startTime, endTime)
    if (fromRange !== null) return fromRange
    const parsed = Number(manualHours)
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
  }, [startTime, endTime, manualHours])

  // Перевірка, чи заповнений сьогоднішній день для поточного користувача
  const isTodayFilledForCurrentUser = useMemo(() => {
    if (!currentUserId) return true
    return logs.some((l) => l.user_id === currentUserId && l.work_date === today)
  }, [logs, currentUserId, today])

  const filteredLogs = useMemo(() => {
    return logs.filter((item) => {
      if (!isAdmin && currentUserId && item.user_id !== currentUserId) return false
      if (filterWorkerId !== 'all' && item.user_id !== filterWorkerId) return false
      if (filterProjectId !== 'all') {
        if (filterProjectId === 'none' && item.project_id !== null) return false
        if (filterProjectId !== 'none' && item.project_id !== filterProjectId) return false
      }
      return true
    })
  }, [logs, isAdmin, currentUserId, filterWorkerId, filterProjectId])

  // Місячний звіт по працівниках: кожен унікальний день має 1 денну ставку, незалежно від кількості годин
  const summaryByWorker = useMemo(() => {
    const workerMap = new Map<
      string,
      {
        user_id: string
        user_name: string
        dayRates: Map<string, number>
        totalHours: number
      }
    >()

    for (const row of filteredLogs) {
      const cur = workerMap.get(row.user_id) || {
        user_id: row.user_id,
        user_name: row.user_name,
        dayRates: new Map<string, number>(),
        totalHours: 0,
      }
      cur.dayRates.set(row.work_date, row.daily_rate)
      cur.totalHours += row.hours
      workerMap.set(row.user_id, cur)
    }

    return Array.from(workerMap.values()).map((w) => {
      let salaryTotal = 0
      for (const rate of w.dayRates.values()) {
        salaryTotal += rate
      }
      return {
        user_id: w.user_id,
        user_name: w.user_name,
        workedDays: w.dayRates.size,
        totalHours: Math.round(w.totalHours * 100) / 100,
        salaryTotal: Math.round(salaryTotal * 100) / 100,
      }
    })
  }, [filteredLogs])

  // Фінансова та погодинна витрата по кожному об'єкту (частка денної ставки пропорційно годинам)
  const summaryByProject = useMemo(() => {
    const map = new Map<
      string,
      { key: string; project_title: string; hours: number; allocatedCost: number }
    >()
    for (const row of filteredLogs) {
      const key = row.project_id || 'none'
      const title = row.project_title || defaultProjectTitle || 'Без об’єкта'
      const cur = map.get(key) || {
        key,
        project_title: title,
        hours: 0,
        allocatedCost: 0,
      }
      cur.hours += row.hours
      cur.allocatedCost += row.allocated_amount
      map.set(key, cur)
    }
    return Array.from(map.values())
      .map((v) => ({
        ...v,
        hours: Math.round(v.hours * 100) / 100,
        allocatedCost: Math.round(v.allocatedCost * 100) / 100,
      }))
      .sort((a, b) => b.allocatedCost - a.allocatedCost)
  }, [filteredLogs, defaultProjectTitle])

  const totals = useMemo(() => {
    const totalHours = filteredLogs.reduce((acc, r) => acc + r.hours, 0)
    const totalAllocated = filteredLogs.reduce((acc, r) => acc + r.allocated_amount, 0)
    const uniqueWorkerDays = new Set(filteredLogs.map((r) => `${r.user_id}_${r.work_date}`)).size
    return {
      totalHours: Math.round(totalHours * 100) / 100,
      totalAllocated: Math.round(totalAllocated * 100) / 100,
      uniqueWorkerDays,
    }
  }, [filteredLogs])

  async function handleSaveDefaultRate() {
    if (!userId) return
    setSaving(true)
    setErrorMsg(null)
    setStatusMsg(null)
    try {
      const rateNum = Number(dailyRate) || 0
      await updateWorkerDailyRate(userId, rateNum)
      await updateDayRateForUserDate(userId, workDate, rateNum)
      setStatusMsg('Денну ставку оновлено в профілі та перераховано за обрану дату')
      await loadAll()
      onChanged?.()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не вдалося оновити ставку')
    } finally {
      setSaving(false)
    }
  }

  async function handleAddEntry(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setErrorMsg(null)
    setStatusMsg(null)
    try {
      const targetUserId = !isAdmin && currentUserId ? currentUserId : userId
      const worker = workers.find((w) => w.id === targetUserId)
      const proj = projects.find((p) => p.id === projectId)

      await createWorkLog({
        user_id: targetUserId,
        user_name: worker?.full_name || 'Працівник',
        project_id: projectId || null,
        project_title: proj?.title || defaultProjectTitle || 'Без об’єкта',
        work_date: workDate,
        start_time: startTime,
        end_time: endTime,
        hours: calculatedHours,
        daily_rate: Number(dailyRate) || 0,
        notes,
      })

      setNotes('')
      setStatusMsg('Запис збережено. Вартість дня пропорційно розподілена по об’єктах.')
      await loadAll()
      onChanged?.()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка збереження запису')
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteEntry(row: WorkLogEntry) {
    try {
      await deleteWorkLog({
        id: row.id,
        user_id: row.user_id,
        work_date: row.work_date,
      })
      setStatusMsg('Запис видалено, розподіл денної ставки перераховано')
      await loadAll()
      onChanged?.()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не вдалося видалити запис')
    }
  }

  function exportCsv() {
    const headers = [
      'Дата',
      'Початок',
      'Кінець',
      'Працівник',
      'Обєкт',
      'Години',
      'Денна ставка',
      'Списано на обєкт',
      'Коментар',
    ]
    const rows = filteredLogs.map((r) => [
      r.work_date,
      r.start_time,
      r.end_time,
      `"${r.user_name.replace(/"/g, '""')}"`,
      `"${r.project_title.replace(/"/g, '""')}"`,
      r.hours,
      r.daily_rate,
      r.allocated_amount,
      `"${r.notes.replace(/"/g, '""')}"`,
    ])
    const csvContent = [headers.join(';'), ...rows.map((row) => row.join(';'))].join('\n')
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `tabel-days-${month}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Щоденний табель працівника та розподіл денної ставки по об’єктах
          </h3>
          <p className="text-xs text-slate-500">
            Зарплата працівника рахується за відпрацьовані дні (денна ставка), а в об’єкти списується пропорційно годинам
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value || currentMonthKey())}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-900"
          />
          <button
            type="button"
            onClick={exportCsv}
            disabled={filteredLogs.length === 0}
            className="px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs sm:text-sm font-medium text-slate-800 cursor-pointer"
          >
            Експорт CSV
          </button>
        </div>
      </div>

      {/* Статус заповнення сьогоднішнього дня в акаунті працівника */}
      {currentUserId && month === currentMonthKey() && (
        <div
          className={`p-3 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-2 ${
            isTodayFilledForCurrentUser
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <span>
            {isTodayFilledForCurrentUser
              ? `Сьогодні (${today}) ваш робочий день уже заповнено в табелі.`
              : `Увага: сьогодні (${today}) ви ще не заповнили свій робочий день у табелі.`}
          </span>
          {!isTodayFilledForCurrentUser && (
            <button
              type="button"
              onClick={() => setWorkDate(today)}
              className="shrink-0 px-3 py-1 rounded-lg bg-amber-900 text-white text-xs font-medium cursor-pointer"
            >
              Заповнити сьогодні
            </button>
          )}
        </div>
      )}

      {/* Підсумкові показники */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200">
          <div className="text-xl sm:text-2xl font-bold text-slate-900">
            {totals.uniqueWorkerDays}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Людино-днів за місяць</div>
        </div>
        <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200">
          <div className="text-xl sm:text-2xl font-bold text-slate-900">{totals.totalHours} год</div>
          <div className="text-xs text-slate-500 mt-0.5">Усього годин по об’єктах</div>
        </div>
        <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200">
          <div className="text-xl sm:text-2xl font-bold text-slate-900">
            {totals.totalAllocated.toLocaleString('uk-UA')}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Нараховано за дні / в об’єкти</div>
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

      {/* Форма щоденного заповнення */}
      <form
        onSubmit={handleAddEntry}
        className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3.5"
      >
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Заповнення робочого дня (можна додати кілька об’єктів за один день)
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Працівник *</span>
            <select
              value={userId}
              disabled={!isAdmin && Boolean(currentUserId)}
              onChange={(e) => handleWorkerChange(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white disabled:bg-slate-100 px-3 py-2 text-sm text-slate-900"
            >
              {workers.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.full_name}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Об’єкт / Проєкт</span>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="">— Загальні роботи (без об’єкта) —</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} {p.client_name ? `(${p.client_name})` : ''}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Дата *</span>
            <input
              type="date"
              required
              value={workDate}
              onChange={(e) => setWorkDate(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">З</span>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">До</span>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">
              Годин на об’єкті (для розподілу)
            </span>
            <input
              type="number"
              step="0.25"
              min="0.25"
              value={calcHoursFromTimes(startTime, endTime) ?? manualHours}
              readOnly={calcHoursFromTimes(startTime, endTime) !== null}
              onChange={(e) => setManualHours(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">
              Денна ставка працівника
            </span>
            <div className="flex gap-1.5">
              <input
                type="number"
                step="1"
                min="0"
                disabled={!isAdmin}
                value={dailyRate}
                onChange={(e) => setDailyRate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white disabled:bg-slate-100 px-3 py-2 text-sm text-slate-900"
              />
              {isAdmin && (
                <button
                  type="button"
                  onClick={handleSaveDefaultRate}
                  title="Зберегти ставку в профіль та перерахувати день"
                  className="shrink-0 px-2.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer"
                >
                  Оновити
                </button>
              )}
            </div>
          </label>

          <label className="block space-y-1 lg:col-span-2">
            <span className="text-xs font-medium text-slate-700">Що зроблено за цей час</span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Опис виконаних робіт на об’єкті..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="text-xs text-slate-600">
            Години в записі: <b>{calculatedHours} год</b> (не змінюють денну ставку{' '}
            <b>{Number(dailyRate) || 0}</b>, лише визначають частку витрат на об’єкт)
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs sm:text-sm font-medium cursor-pointer"
          >
            {saving ? 'Збереження...' : '+ Записати в мій день'}
          </button>
        </div>
      </form>

      {/* Фільтри звіту (для керівника) */}
      {isAdmin && (
        <div className="flex flex-wrap gap-2.5">
          <select
            value={filterWorkerId}
            onChange={(e) => setFilterWorkerId(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm text-slate-800"
          >
            <option value="all">Усі працівники</option>
            {workers.map((w) => (
              <option key={w.id} value={w.id}>
                {w.full_name}
              </option>
            ))}
          </select>

          <select
            value={filterProjectId}
            onChange={(e) => setFilterProjectId(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm text-slate-800"
          >
            <option value="all">Усі об’єкти</option>
            <option value="none">Без об’єкта</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </div>
      )}

      {loading ? (
        <div className="py-8 text-center text-sm text-slate-500">Завантаження табелю...</div>
      ) : (
        <>
          {/* Місячний звіт по працівниках і по об'єктах */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="border border-slate-200 rounded-2xl p-4 bg-white space-y-2.5">
              <div className="font-bold text-sm text-slate-900">
                Табель працівників за місяць ({month}) — оплата за дні
              </div>
              {summaryByWorker.length === 0 ? (
                <div className="text-xs text-slate-500 py-4">Немає записів за місяць.</div>
              ) : (
                <div className="space-y-2">
                  {summaryByWorker.map((w) => (
                    <div
                      key={w.user_id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-slate-900">{w.user_name}</span>
                        <span className="ml-2 text-slate-500">
                          {w.workedDays} роб. дн. · {w.totalHours} год
                        </span>
                      </div>
                      <div className="font-bold text-slate-900">
                        {w.salaryTotal.toLocaleString('uk-UA')}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border border-slate-200 rounded-2xl p-4 bg-white space-y-2.5">
              <div className="font-bold text-sm text-slate-900">
                Витрати на роботу команди по об’єктах ({month})
              </div>
              {summaryByProject.length === 0 ? (
                <div className="text-xs text-slate-500 py-4">Немає витрат по об’єктах.</div>
              ) : (
                <div className="space-y-2">
                  {summaryByProject.map((p) => (
                    <div
                      key={p.key}
                      className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div className="font-medium text-slate-900 truncate">{p.project_title}</div>
                      <div className="shrink-0 text-right">
                        <span className="text-slate-600">{p.hours} год</span>
                        <span className="mx-1.5 text-slate-400">·</span>
                        <span className="font-bold text-slate-900">
                          {p.allocatedCost.toLocaleString('uk-UA')}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Детальна таблиця записів */}
          <div className="overflow-x-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-3 font-semibold">Дата / Час</th>
                  <th className="py-2.5 px-3 font-semibold">Працівник</th>
                  <th className="py-2.5 px-3 font-semibold">Об’єкт</th>
                  <th className="py-2.5 px-3 font-semibold">Години</th>
                  <th className="py-2.5 px-3 font-semibold">Денна ставка</th>
                  <th className="py-2.5 px-3 font-semibold">В об’єкт</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Дія</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-500">
                      Записів за обраний місяць ще немає.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-medium text-slate-900">{row.work_date}</div>
                        {(row.start_time || row.end_time) && (
                          <div className="text-xs text-slate-500">
                            {row.start_time || '—'} – {row.end_time || '—'}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900">{row.user_name}</td>
                      <td className="py-2.5 px-3">
                        <div className="text-slate-800">{row.project_title}</div>
                        {row.notes && (
                          <div className="text-xs text-slate-500 truncate max-w-[240px]">
                            {row.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-slate-800">
                        {row.hours} год
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">
                        {row.daily_rate.toLocaleString('uk-UA')}/день
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-bold text-slate-900">
                        {row.allocated_amount.toLocaleString('uk-UA')}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteEntry(row)}
                          className="px-2.5 py-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-medium text-red-700 cursor-pointer"
                        >
                          Видалити
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}