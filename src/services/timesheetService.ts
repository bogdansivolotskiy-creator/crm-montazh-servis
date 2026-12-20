import { supabase } from '../lib/supabase'

export interface WorkLogEntry {
  id: string
  user_id: string
  user_name: string
  project_id: string | null
  project_title: string
  work_date: string
  start_time: string
  end_time: string
  hours: number
  daily_rate: number
  allocated_amount: number
  notes: string
}

export interface TimesheetProjectOption {
  id: string
  title: string
  client_name: string
}

export interface TimesheetWorkerOption {
  id: string
  full_name: string
  daily_rate: number
}

export function calcHoursFromTimes(startTime?: string, endTime?: string): number | null {
  if (!startTime || !endTime) return null
  const [sh, sm] = startTime.split(':').map(Number)
  const [eh, em] = endTime.split(':').map(Number)
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return null
  const diffMinutes = eh * 60 + em - (sh * 60 + sm)
  if (diffMinutes <= 0) return null
  return Math.round((diffMinutes / 60) * 100) / 100
}

export async function fetchTimesheetLookups(): Promise<{
  workers: TimesheetWorkerOption[]
  projects: TimesheetProjectOption[]
}> {
  const [{ data: profiles }, { data: projects }] = await Promise.all([
    supabase.from('profiles').select('id, full_name, email, daily_rate').order('full_name'),
    supabase
      .from('projects')
      .select('id, title, client_name')
      .is('deleted_at', null)
      .order('created_at', { ascending: false }),
  ])

  const workers: TimesheetWorkerOption[] = (profiles || []).map((p) => ({
    id: String(p.id),
    full_name: String(p.full_name || p.email || 'Працівник'),
    daily_rate: Number(p.daily_rate) || 0,
  }))

  const projectOptions: TimesheetProjectOption[] = (projects || []).map((pr) => ({
    id: String(pr.id),
    title: String(pr.title || 'Без назви'),
    client_name: String(pr.client_name || ''),
  }))

  return { workers, projects: projectOptions }
}

export async function updateWorkerDailyRate(
  userId: string,
  dailyRate: number
): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({ daily_rate: Math.max(0, Number(dailyRate) || 0) })
    .eq('id', userId)

  if (error) {
    throw new Error(error.message || 'Не вдалося оновити денну ставку')
  }
}

/**
 * Пропорційно розподіляє одну денну ставку працівника між усіма об'єктами за обрану дату:
 * allocated_amount = (hours / totalHoursInDay) * dailyRate
 */
async function rebalanceUserDayAmounts(
  userId: string,
  workDate: string,
  overrideDailyRate?: number
): Promise<void> {
  const { data: dayRows, error } = await supabase
    .from('work_logs')
    .select('id, hours, daily_rate')
    .eq('user_id', userId)
    .eq('work_date', workDate)

  if (error || !dayRows || dayRows.length === 0) return

  const totalHours = dayRows.reduce((sum, r) => sum + (Number(r.hours) || 0), 0)
  if (totalHours <= 0) return

  const effectiveDailyRate =
    overrideDailyRate !== undefined
      ? Math.max(0, Number(overrideDailyRate) || 0)
      : Number(dayRows[0].daily_rate) || 0

  for (const row of dayRows) {
    const share = (Number(row.hours) || 0) / totalHours
    const allocated = Math.round(effectiveDailyRate * share * 100) / 100
    await supabase
      .from('work_logs')
      .update({
        daily_rate: effectiveDailyRate,
        allocated_amount: allocated,
      })
      .eq('id', row.id)
  }
}

export async function fetchWorkLogsByMonth(monthKey: string): Promise<WorkLogEntry[]> {
  const [yearStr, monthStr] = monthKey.split('-')
  const year = Number(yearStr)
  const month = Number(monthStr)
  const startDate = `${yearStr}-${monthStr}-01`
  const lastDay = new Date(year, month, 0).getDate()
  const endDate = `${yearStr}-${monthStr}-${String(lastDay).padStart(2, '0')}`

  const { data, error } = await supabase
    .from('work_logs')
    .select('*')
    .gte('work_date', startDate)
    .lte('work_date', endDate)
    .order('work_date', { ascending: false })
    .order('start_time', { ascending: true })

  if (error) {
    throw new Error(error.message || 'Не вдалося завантажити табель за місяць')
  }

  return (data || []).map((row) => ({
    id: String(row.id),
    user_id: String(row.user_id),
    user_name: String(row.user_name || ''),
    project_id: row.project_id ? String(row.project_id) : null,
    project_title: String(row.project_title || 'Без об’єкта'),
    work_date: String(row.work_date || '').slice(0, 10),
    start_time: row.start_time ? String(row.start_time).slice(0, 5) : '',
    end_time: row.end_time ? String(row.end_time).slice(0, 5) : '',
    hours: Number(row.hours) || 0,
    daily_rate: Number(row.daily_rate) || 0,
    allocated_amount: Number(row.allocated_amount) || 0,
    notes: String(row.notes || ''),
  }))
}

export async function createWorkLog(input: {
  user_id: string
  user_name: string
  project_id: string | null
  project_title: string
  work_date: string
  start_time: string
  end_time: string
  hours: number
  daily_rate: number
  notes: string
}): Promise<void> {
  const computedHours = calcHoursFromTimes(input.start_time, input.end_time)
  const finalHours = computedHours ?? input.hours

  if (!input.user_id) {
    throw new Error('Оберіть працівника')
  }
  if (!finalHours || finalHours <= 0) {
    throw new Error('Вкажіть коректний час або кількість годин (> 0)')
  }

  const rate = Math.max(0, Number(input.daily_rate) || 0)

  const { error } = await supabase.from('work_logs').insert({
    user_id: input.user_id,
    user_name: input.user_name.trim(),
    project_id: input.project_id || null,
    project_title: input.project_title.trim() || null,
    work_date: input.work_date,
    start_time: input.start_time || null,
    end_time: input.end_time || null,
    hours: finalHours,
    daily_rate: rate,
    allocated_amount: rate,
    notes: input.notes.trim() || null,
  })

  if (error) {
    throw new Error(error.message || 'Не вдалося зберегти запис у табель')
  }

  await rebalanceUserDayAmounts(input.user_id, input.work_date, rate)
}

export async function updateDayRateForUserDate(
  userId: string,
  workDate: string,
  newDailyRate: number
): Promise<void> {
  await rebalanceUserDayAmounts(userId, workDate, newDailyRate)
}

export async function deleteWorkLog(entry: {
  id: string
  user_id: string
  work_date: string
}): Promise<void> {
  const { error } = await supabase.from('work_logs').delete().eq('id', entry.id)
  if (error) {
    throw new Error(error.message || 'Не вдалося видалити запис табелю')
  }
  await rebalanceUserDayAmounts(entry.user_id, entry.work_date)
}