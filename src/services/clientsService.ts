import { supabase } from '../lib/supabase'
import { getClientPhone, getProjectTitle } from './projectsService'
import type { ProjectRow } from '../types/crm'

export interface ClientItem {
  id: string
  name: string
  phone: string
  email: string
  address: string
  notes: string
  source: 'table' | 'projects'
  projectsCount: number
  activeCount: number
  completedCount: number
  lastProjectTitle: string
  relatedProjects: {
    id: string
    title: string
    kind: string
    stage: string
    address: string
  }[]
}

function normalizePhone(raw: string): string {
  return raw.replace(/[^\d+]/g, '').trim()
}

function buildClientKey(name: string, phone: string): string {
  const cleanPhone = normalizePhone(phone)
  if (cleanPhone.length >= 6) return `phone:${cleanPhone}`
  return `name:${name.trim().toLowerCase()}`
}

export async function fetchClientsWithHistory(): Promise<ClientItem[]> {
  const [clientsRes, projectsRes] = await Promise.all([
    supabase
      .from('clients')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase
      .from('projects')
      .select('*')
      .order('created_at', { ascending: false }),
  ])

  const projectRows: ProjectRow[] = !projectsRes.error && Array.isArray(projectsRes.data)
    ? (projectsRes.data as ProjectRow[]).filter((p) => !p.deleted_at)
    : []

  const clientsMap = new Map<string, ClientItem>()

  // 1. Додаємо записи з таблиці clients (якщо таблиця існує і не повернула помилку)
  if (!clientsRes.error && Array.isArray(clientsRes.data)) {
    for (const row of clientsRes.data as Record<string, unknown>[]) {
      if (row.deleted_at) continue
      const id = String(row.id || '')
      const name = String(row.name || row.full_name || row.client_name || 'Без імені').trim()
      const phone = String(row.phone || row.client_phone || '').trim()
      const email = String(row.email || '').trim()
      const address = String(row.address || '').trim()
      const notes = String(row.notes || row.description || '').trim()

      const key = buildClientKey(name, phone) || `id:${id}`
      clientsMap.set(key, {
        id,
        name,
        phone,
        email,
        address,
        notes,
        source: 'table',
        projectsCount: 0,
        activeCount: 0,
        completedCount: 0,
        lastProjectTitle: '',
        relatedProjects: [],
      })
    }
  }

  // 2. Підв'язуємо об'єкти/заявки та додаємо клієнтів, яких ще немає в таблиці clients
  for (const proj of projectRows) {
    const rawName = (proj.client_name || '').trim()
    const rawPhone = getClientPhone(proj).trim()
    if (!rawName && !rawPhone) continue

    const displayName = rawName || rawPhone
    const key = buildClientKey(displayName, rawPhone)

    let existing = clientsMap.get(key)
    if (!existing) {
      existing = {
        id: `proj_${proj.id}`,
        name: displayName,
        phone: rawPhone,
        email: '',
        address: proj.address || '',
        notes: '',
        source: 'projects',
        projectsCount: 0,
        activeCount: 0,
        completedCount: 0,
        lastProjectTitle: '',
        relatedProjects: [],
      }
      clientsMap.set(key, existing)
    }

    if (!existing.phone && rawPhone) existing.phone = rawPhone
    if (!existing.address && proj.address) existing.address = proj.address

    const projTitle = getProjectTitle(proj)
    const isCompleted = proj.stage === 'completed'

    existing.projectsCount += 1
    if (isCompleted) {
      existing.completedCount += 1
    } else {
      existing.activeCount += 1
    }
    if (!existing.lastProjectTitle) {
      existing.lastProjectTitle = projTitle
    }

    existing.relatedProjects.push({
      id: proj.id,
      title: projTitle,
      kind: proj.kind === 'large_project' ? 'Великий монтаж' : 'Швидка заявка',
      stage: isCompleted ? 'Завершено' : 'В роботі',
      address: proj.address || '',
    })
  }

  return Array.from(clientsMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name, 'uk')
  )
}

export async function createClientItem(input: {
  name: string
  phone: string
  email: string
  address: string
  notes: string
}): Promise<void> {
  const payload = {
    name: input.name.trim(),
    phone: input.phone.trim() || null,
    email: input.email.trim() || null,
    address: input.address.trim() || null,
    notes: input.notes.trim() || null,
  }

  const { error } = await supabase.from('clients').insert(payload)
  if (error) {
    throw new Error(error.message || 'Не вдалося зберегти клієнта в таблицю clients')
  }
}

export async function updateClientItem(
  id: string,
  input: {
    name: string
    phone: string
    email: string
    address: string
    notes: string
  }
): Promise<void> {
  if (id.startsWith('proj_')) {
    await createClientItem(input)
    return
  }

  const { error } = await supabase
    .from('clients')
    .update({
      name: input.name.trim(),
      phone: input.phone.trim() || null,
      email: input.email.trim() || null,
      address: input.address.trim() || null,
      notes: input.notes.trim() || null,
    })
    .eq('id', id)

  if (error) {
    throw new Error(error.message || 'Не вдалося оновити дані клієнта')
  }
}

export async function deleteClientItem(id: string): Promise<void> {
  if (id.startsWith('proj_')) {
    throw new Error(
      'Цей запис сформовано автоматично з об’єкта/заявки. Видаліть або змініть клієнта у відповідній заявці.'
    )
  }

  const softDelete = await supabase
    .from('clients')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id)

  if (!softDelete.error) {
    return
  }

  const hardDelete = await supabase.from('clients').delete().eq('id', id)
  if (hardDelete.error) {
    throw new Error(hardDelete.error.message || 'Не вдалося видалити клієнта')
  }
}