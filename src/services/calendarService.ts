import { supabase } from '../lib/supabase'

export type CalendarEventType = 'mount' | 'service' | 'maintenance' | 'survey' | 'other'

export interface CalendarEventItem {
  id: string
  title: string
  eventType: CalendarEventType
  date: string
  time: string
  clientName: string
  clientPhone: string
  geolocation: string
  address: string
  assignee: string
  assigned_user_id: string | null
  assigned_user_name: string
  notes: string
  completed: boolean
  status: 'scheduled' | 'done' | 'canceled'
  source: 'table' | 'projects'
  projectKind?: string
}

const EVENT_TYPE_LABELS: Record<CalendarEventType, string> = {
  mount: 'Монтаж',
  service: 'Сервіс / Ремонт',
  maintenance: 'Планове ТО',
  survey: 'Замір / Огляд',
  other: 'Інше',
}

export function getEventTypeLabel(type: CalendarEventType | string): string {
  return EVENT_TYPE_LABELS[type as CalendarEventType] || 'Виїзд'
}

function normalizePhone(phone: string): string {
  return (phone || '').replace(/\D/g, '')
}

function normalizeDateIso(raw: unknown): string {
  if (!raw) return ''
  const str = String(raw).trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10)
  const parsed = new Date(str)
  if (Number.isNaN(parsed.getTime())) return ''
  const y = parsed.getFullYear()
  const m = String(parsed.getMonth() + 1).padStart(2, '0')
  const d = String(parsed.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function normalizeTimeHm(raw: unknown): string {
  if (!raw) return '09:00'
  const str = String(raw).trim()
  const match = str.match(/^(\d{1,2}:\d{2})/)
  if (!match) return '09:00'
  return match[1].padStart(5, '0')
}

async function ensureClientByPhone(input: {
  clientName: string
  clientPhone: string
  geolocation: string
}): Promise<void> {
  const cleanPhone = normalizePhone(input.clientPhone)
  const cleanName = input.clientName.trim()
  if (cleanPhone.length < 6 && !cleanName) return

  const { data: existingRows, error } = await supabase
    .from('clients')
    .select('id, name, phone, address')
    .is('deleted_at', null)

  if (error || !Array.isArray(existingRows)) return

  const matched = existingRows.find((row) => {
    const rowPhone = normalizePhone(row.phone || '')
    if (cleanPhone.length >= 6 && rowPhone && rowPhone === cleanPhone) return true
    if (cleanName && (row.name || '').trim().toLowerCase() === cleanName.toLowerCase()) {
      return true
    }
    return false
  })

  if (matched) {
    const updates: Record<string, string> = {}
    if (!matched.phone && input.clientPhone.trim()) {
      updates.phone = input.clientPhone.trim()
    }
    if (!matched.address && input.geolocation.trim()) {
      updates.address = input.geolocation.trim()
    }
    if (Object.keys(updates).length > 0) {
      await supabase.from('clients').update(updates).eq('id', matched.id)
    }
    return
  }

  if (cleanName) {
    await supabase.from('clients').insert({
      name: cleanName,
      phone: input.clientPhone.trim() || null,
      address: input.geolocation.trim() || null,
      notes: 'Створено автоматично з планування в календарі',
    })
  }
}

export async function fetchCalendarEvents(): Promise<CalendarEventItem[]> {
  const { data, error } = await supabase
    .from('calendar_events')
    .select('*')
    .order('event_date', { ascending: true })
    .order('event_time', { ascending: true })

  if (error) {
    throw new Error(error.message || 'Не вдалося завантажити події календаря')
  }

  const items: CalendarEventItem[] = []

  for (const row of data || []) {
    const date = normalizeDateIso(row.event_date)
    if (!date) continue

    const status =
      row.status === 'done' || row.status === 'canceled' ? row.status : 'scheduled'
    const geo = String(row.geolocation || row.address || '')
    const workerName = String(row.assigned_user_name || row.assigned_to || '')
    const rawType = String(row.event_type || 'service')
    const eventType: CalendarEventType =
      rawType === 'mount' ||
      rawType === 'service' ||
      rawType === 'maintenance' ||
      rawType === 'survey' ||
      rawType === 'other'
        ? rawType
        : 'service'

    items.push({
      id: String(row.id),
      title: String(row.title || ''),
      eventType,
      date,
      time: normalizeTimeHm(row.event_time),
      clientName: String(row.client_name || ''),
      clientPhone: String(row.client_phone || ''),
      geolocation: geo,
      address: geo,
      assignee: workerName,
      assigned_user_id: row.assigned_user_id ? String(row.assigned_user_id) : null,
      assigned_user_name: workerName,
      notes: String(row.notes || ''),
      completed: status === 'done',
      status,
      source: 'table',
    })
  }

  return items
}

export async function createCalendarEvent(input: {
  title: string
  eventType: CalendarEventType
  date: string
  time: string
  clientName: string
  clientPhone: string
  geolocation: string
  address?: string
  assignee: string
  assignedUserId?: string | null
  assignedUserName?: string
  notes: string
}): Promise<void> {
  const workerName = (input.assignedUserName || input.assignee || '').trim()
  const geo = (input.geolocation || input.address || '').trim()

  const payload = {
    title: input.title.trim(),
    event_type: input.eventType,
    event_date: input.date,
    event_time: normalizeTimeHm(input.time),
    client_name: input.clientName.trim() || null,
    client_phone: input.clientPhone.trim() || null,
    geolocation: geo || null,
    assigned_user_id: input.assignedUserId || null,
    assigned_user_name: workerName || null,
    notes: input.notes.trim() || null,
    status: 'scheduled',
  }

  const { error } = await supabase.from('calendar_events').insert(payload)
  if (error) {
    throw new Error(error.message || 'Не вдалося створити подію в календарі')
  }

  await ensureClientByPhone({
    clientName: input.clientName,
    clientPhone: input.clientPhone,
    geolocation: geo,
  })
}

export async function toggleCalendarEventCompleted(
  id: string,
  completed: boolean
): Promise<void> {
  const { error } = await supabase
    .from('calendar_events')
    .update({ status: completed ? 'done' : 'scheduled' })
    .eq('id', id)

  if (error) {
    throw new Error(error.message || 'Не вдалося оновити статус події')
  }
}

export async function deleteCalendarEvent(id: string): Promise<void> {
  const { error } = await supabase.from('calendar_events').delete().eq('id', id)
  if (error) {
    throw new Error(error.message || 'Не вдалося видалити подію')
  }
}