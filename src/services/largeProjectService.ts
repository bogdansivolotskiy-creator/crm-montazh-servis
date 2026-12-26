import { supabase } from '../lib/supabase'

export type TaskStatus = 'new' | 'in_progress' | 'review' | 'blocked' | 'done'
export type TaskPriority = 'low' | 'normal' | 'high' | 'urgent'
export type MessageType = 'comment' | 'task_created' | 'status_change' | 'system'

export interface ChecklistItem {
  id: string
  text: string
  done: boolean
}

export interface ClientOption {
  id: string
  name: string
  phone?: string | null
  address?: string | null
}

export interface LargeProjectRow {
  id: string
  company_id?: string | null
  title: string
  client_id?: string | null
  client_name?: string | null
  client_phone?: string | null
  address?: string | null
  geolocation?: string | null
  description?: string | null
  is_completed?: boolean
  warranty_until?: string | null
  maintenance_interval?: string | null
  handover_notes?: string | null
  created_at: string
}

export interface ProjectSubmoduleRow {
  id: string
  project_id: string
  title: string
  color: string
  sort_order: number
  created_at: string
}

export interface ProjectTaskRow {
  id: string
  project_id: string
  submodule_id: string | null
  title: string
  description: string | null
  status: TaskStatus
  priority: TaskPriority
  assignee_id: string | null
  assignee_name: string | null
  due_date: string | null
  due_time?: string | null
  blocked_reason: string | null
  checklist: ChecklistItem[]
  created_by: string | null
  created_by_name: string | null
  created_at: string
  updated_at: string
}

export interface ProjectMessageRow {
  id: string
  project_id: string
  submodule_id: string | null
  task_id: string | null
  msg_type: MessageType
  body: string
  author_id: string | null
  author_name: string | null
  created_at: string
}

export const TASK_STATUS_META: Record<
  TaskStatus,
  { label: string; badge: string; dot: string }
> = {
  new: {
    label: 'Нова',
    badge: 'bg-slate-100 text-slate-700 border-slate-200',
    dot: 'bg-slate-400',
  },
  in_progress: {
    label: 'В роботі',
    badge: 'bg-blue-100 text-blue-800 border-blue-200',
    dot: 'bg-blue-500',
  },
  review: {
    label: 'На перевірці',
    badge: 'bg-amber-100 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
  },
  blocked: {
    label: 'Заблоковано / Очікування',
    badge: 'bg-red-100 text-red-800 border-red-200',
    dot: 'bg-red-500',
  },
  done: {
    label: 'Виконано',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-500',
  },
}

export const TASK_PRIORITY_META: Record<TaskPriority, { label: string; badge: string }> = {
  low: { label: 'Низький', badge: 'text-slate-500' },
  normal: { label: 'Звичайний', badge: 'text-slate-700' },
  high: { label: 'Високий', badge: 'text-orange-700 font-semibold' },
  urgent: { label: 'Терміново', badge: 'text-red-700 font-bold' },
}

export async function syncTaskToCalendarEvent(input: {
  taskId: string
  projectId: string
  companyId?: string | null
  title: string
  description?: string | null
  dueDate?: string | null
  dueTime?: string | null
  assigneeId?: string | null
  assigneeName?: string | null
  status: TaskStatus
}): Promise<void> {
  if (!input.dueDate) {
    const { error: delErr } = await supabase
      .from('calendar_events')
      .delete()
      .eq('source_task_id', input.taskId)
    if (delErr) {
      throw new Error(delErr.message || 'Не вдалося видалити подію з календаря')
    }
    return
  }

  const { data: proj, error: projErr } = await supabase
    .from('projects')
    .select('company_id, title, client_name, client_phone, address, geolocation')
    .eq('id', input.projectId)
    .maybeSingle()

  if (projErr) {
    throw new Error(projErr.message || 'Не вдалося отримати дані об’єкта для календаря')
  }

  const geo = String(proj?.geolocation || proj?.address || '').trim() || null
  const calStatus = input.status === 'done' ? 'done' : 'scheduled'
  const notesParts = [
    proj?.title ? `Об’єкт: ${proj.title}` : '',
    input.description ? String(input.description).trim() : '',
  ].filter(Boolean)

  const payload = {
    company_id: input.companyId ?? proj?.company_id ?? null,
    source_task_id: input.taskId,
    title: input.title.trim(),
    event_type: 'other',
    event_date: input.dueDate,
    event_time: (input.dueTime || '09:00').slice(0, 5),
    client_name: proj?.client_name || null,
    client_phone: proj?.client_phone || null,
    geolocation: geo,
    assigned_user_id: input.assigneeId || null,
    assigned_user_name: input.assigneeName || null,
    notes: notesParts.join(' · ') || null,
    status: calStatus,
  }

  const { error } = await supabase
    .from('calendar_events')
    .upsert(payload, { onConflict: 'source_task_id' })

  if (error) {
    throw new Error(error.message || 'Не вдалося синхронізувати задачу в календар')
  }
}

export async function fetchLargeProjectsList(companyId?: string | null): Promise<{
  projects: LargeProjectRow[]
  teamMembers: Array<{ id: string; full_name: string; role: string }>
  clients: ClientOption[]
}> {
  let projQuery = supabase
    .from('projects')
    .select('*')
    .eq('kind', 'large_project')
    .is('deleted_at', null)
    .order('created_at', { ascending: false })

  let profQuery = supabase
    .from('profiles')
    .select('id, full_name, role')
    .order('full_name', { ascending: true })

  let cliQuery = supabase
    .from('clients')
    .select('id, name, phone, address')
    .order('created_at', { ascending: false })

  if (companyId) {
    projQuery = projQuery.eq('company_id', companyId)
    profQuery = profQuery.eq('company_id', companyId)
    cliQuery = cliQuery.eq('company_id', companyId)
  }

  const [projRes, profRes, cliRes] = await Promise.all([projQuery, profQuery, cliQuery])

  if (projRes.error) throw new Error(projRes.error.message)
  if (profRes.error) throw new Error(profRes.error.message)
  if (cliRes.error) throw new Error(cliRes.error.message)

  const clients: ClientOption[] = (cliRes.data || []).map((c: Record<string, unknown>) => ({
    id: String(c.id),
    name: String(c.name || 'Клієнт'),
    phone: (c.phone as string | null) ?? null,
    address: (c.address as string | null) ?? null,
  }))

  return {
    projects: (projRes.data || []) as LargeProjectRow[],
    teamMembers: (profRes.data || []).map((p) => ({
      id: String(p.id),
      full_name: String(p.full_name || 'Працівник'),
      role: p.role === 'worker' ? 'technician' : String(p.role || 'technician'),
    })),
    clients,
  }
}

export async function createLargeProject(input: {
  company_id?: string | null
  title: string
  client_id?: string | null
  client_name?: string
  client_phone?: string
  address?: string
  geolocation?: string
  description?: string
  created_by?: string | null
  author_name?: string
}): Promise<LargeProjectRow> {
  let resolvedClientId = input.client_id || null
  const cleanClientName = input.client_name?.trim() || null
  const cleanPhone = input.client_phone?.trim() || null
  const cleanAddress = input.address?.trim() || null

  if (!resolvedClientId && cleanClientName) {
    const { data: createdClient, error: cliErr } = await supabase
      .from('clients')
      .insert({
        company_id: input.company_id ?? null,
        name: cleanClientName,
        phone: cleanPhone,
        address: cleanAddress,
      })
      .select('id')
      .single()

    if (cliErr) {
      throw new Error(cliErr.message || 'Не вдалося створити клієнта для об’єкта')
    }
    if (createdClient?.id) {
      resolvedClientId = String(createdClient.id)
    }
  }

  const payload: Record<string, unknown> = {
    company_id: input.company_id ?? null,
    kind: 'large_project',
    title: input.title.trim(),
    client_id: resolvedClientId,
    client_name: cleanClientName,
    client_phone: cleanPhone,
    address: cleanAddress,
    geolocation: input.geolocation?.trim() || null,
    description: input.description?.trim() || null,
    created_by: input.created_by || null,
  }

  const { data, error } = await supabase
    .from('projects')
    .insert(payload)
    .select('*')
    .single()

  if (error) throw new Error(error.message)

  const created = data as LargeProjectRow

  await postProjectMessage({
    project_id: created.id,
    msg_type: 'system',
    body: `Створено об’єкт «${created.title}»${cleanClientName ? ` · Замовник: ${cleanClientName}` : ''}${cleanPhone ? ` (${cleanPhone})` : ''}${cleanAddress ? ` · ${cleanAddress}` : ''}`,
    author_id: input.created_by,
    author_name: input.author_name,
  })

  return created
}

export async function completeLargeProjectHandover(input: {
  project: LargeProjectRow
  warranty_until?: string
  maintenance_interval?: string
  handover_notes?: string
  actorId?: string | null
  actorName?: string
}): Promise<LargeProjectRow> {
  const patch: Record<string, unknown> = {
    is_completed: true,
    warranty_until: input.warranty_until?.trim() || null,
    maintenance_interval: input.maintenance_interval?.trim() || null,
    handover_notes: input.handover_notes?.trim() || null,
  }

  const { data, error } = await supabase
    .from('projects')
    .update(patch)
    .eq('id', input.project.id)
    .select('*')
    .single()

  if (error) throw new Error(error.message)

  await postProjectMessage({
    project_id: input.project.id,
    msg_type: 'system',
    body: `Об’єкт завершено та передано в сервіс/ТО${input.warranty_until ? ` · Гарантія до: ${input.warranty_until}` : ''}${input.maintenance_interval ? ` · Регламент ТО: ${input.maintenance_interval}` : ''}`,
    author_id: input.actorId,
    author_name: input.actorName,
  })

  return data as LargeProjectRow
}

export async function fetchProjectWorkspace(projectId: string): Promise<{
  submodules: ProjectSubmoduleRow[]
  tasks: ProjectTaskRow[]
  messages: ProjectMessageRow[]
}> {
  const [subRes, taskRes, msgRes] = await Promise.all([
    supabase
      .from('project_submodules')
      .select('*')
      .eq('project_id', projectId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    supabase
      .from('project_tasks')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false }),
    supabase
      .from('project_messages')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: true }),
  ])

  if (subRes.error) throw new Error(subRes.error.message)
  if (taskRes.error) throw new Error(taskRes.error.message)
  if (msgRes.error) throw new Error(msgRes.error.message)

  return {
    submodules: (subRes.data || []) as ProjectSubmoduleRow[],
    tasks: (taskRes.data || []) as ProjectTaskRow[],
    messages: (msgRes.data || []) as ProjectMessageRow[],
  }
}

export async function createSubmodule(input: {
  project_id: string
  title: string
  color?: string
  created_by?: string | null
  author_name?: string
}): Promise<ProjectSubmoduleRow> {
  const { data, error } = await supabase
    .from('project_submodules')
    .insert({
      project_id: input.project_id,
      title: input.title.trim(),
      color: input.color || 'slate',
      created_by: input.created_by || null,
    })
    .select('*')
    .single()

  if (error) throw new Error(error.message)

  await postProjectMessage({
    project_id: input.project_id,
    submodule_id: data.id,
    msg_type: 'system',
    body: `Створено підмодуль «${data.title}»`,
    author_id: input.created_by,
    author_name: input.author_name,
  })

  return data as ProjectSubmoduleRow
}

export async function renameSubmodule(
  submoduleId: string,
  newTitle: string
): Promise<void> {
  const { error } = await supabase
    .from('project_submodules')
    .update({ title: newTitle.trim() })
    .eq('id', submoduleId)
  if (error) throw new Error(error.message)
}

export async function deleteSubmodule(submoduleId: string): Promise<void> {
  const { error } = await supabase
    .from('project_submodules')
    .delete()
    .eq('id', submoduleId)
  if (error) throw new Error(error.message)
}

export async function createProjectTask(input: {
  project_id: string
  submodule_id?: string | null
  title: string
  description?: string
  priority: TaskPriority
  assignee_id?: string | null
  assignee_name?: string | null
  due_date?: string | null
  due_time?: string | null
  checklist?: ChecklistItem[]
  created_by?: string | null
  created_by_name?: string | null
}): Promise<ProjectTaskRow> {
  const normalizedTime = input.due_date ? (input.due_time || '09:00').slice(0, 5) : null

  const { data, error } = await supabase
    .from('project_tasks')
    .insert({
      project_id: input.project_id,
      submodule_id: input.submodule_id || null,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      status: 'new',
      priority: input.priority,
      assignee_id: input.assignee_id || null,
      assignee_name: input.assignee_name || null,
      due_date: input.due_date || null,
      due_time: normalizedTime,
      checklist: input.checklist || [],
      created_by: input.created_by || null,
      created_by_name: input.created_by_name || null,
    })
    .select('*')
    .single()

  if (error) throw new Error(error.message)

  const created = data as ProjectTaskRow

  await syncTaskToCalendarEvent({
    taskId: created.id,
    projectId: input.project_id,
    title: created.title,
    description: created.description,
    dueDate: created.due_date,
    dueTime: created.due_time || normalizedTime,
    assigneeId: created.assignee_id,
    assigneeName: created.assignee_name,
    status: created.status,
  })

  const assigneeNote = input.assignee_name ? ` → Виконавець: ${input.assignee_name}` : ''
  const scheduleNote = created.due_date
    ? ` (${created.due_date}${created.due_time ? ` · ${created.due_time}` : ''})`
    : ''
  await postProjectMessage({
    project_id: input.project_id,
    submodule_id: input.submodule_id || null,
    task_id: created.id,
    msg_type: 'task_created',
    body: `Нова задача: «${created.title}»${scheduleNote}${assigneeNote}`,
    author_id: input.created_by,
    author_name: input.created_by_name || 'Користувач',
  })

  return created
}

export async function updateTaskStatus(input: {
  task: ProjectTaskRow
  nextStatus: TaskStatus
  blockedReason?: string
  actorId?: string | null
  actorName?: string
}): Promise<void> {
  const patch: Record<string, unknown> = {
    status: input.nextStatus,
    updated_at: new Date().toISOString(),
  }
  if (input.nextStatus === 'blocked') {
    patch.blocked_reason =
      input.blockedReason?.trim() || 'Очікування узгодження / матеріалів'
  } else {
    patch.blocked_reason = null
  }

  const { error } = await supabase
    .from('project_tasks')
    .update(patch)
    .eq('id', input.task.id)
  if (error) throw new Error(error.message)

  await syncTaskToCalendarEvent({
    taskId: input.task.id,
    projectId: input.task.project_id,
    title: input.task.title,
    description: input.task.description,
    dueDate: input.task.due_date,
    dueTime: input.task.due_time,
    assigneeId: input.task.assignee_id,
    assigneeName: input.task.assignee_name,
    status: input.nextStatus,
  })

  const statusLabel = TASK_STATUS_META[input.nextStatus].label
  const reasonSuffix =
    input.nextStatus === 'blocked' && patch.blocked_reason
      ? ` (${String(patch.blocked_reason)})`
      : ''

  await postProjectMessage({
    project_id: input.task.project_id,
    submodule_id: input.task.submodule_id,
    task_id: input.task.id,
    msg_type: 'status_change',
    body: `Задача «${input.task.title}» → статус: ${statusLabel}${reasonSuffix}`,
    author_id: input.actorId,
    author_name: input.actorName || 'Користувач',
  })
}

export async function deleteProjectTask(taskId: string): Promise<void> {
  const { error: calErr } = await supabase
    .from('calendar_events')
    .delete()
    .eq('source_task_id', taskId)
  if (calErr) {
    throw new Error(calErr.message || 'Не вдалося видалити пов’язану подію календаря')
  }

  const { error } = await supabase.from('project_tasks').delete().eq('id', taskId)
  if (error) throw new Error(error.message)
}

export async function toggleTaskChecklistItem(
  task: ProjectTaskRow,
  itemId: string
): Promise<ChecklistItem[]> {
  const updated = (task.checklist || []).map((c) =>
    c.id === itemId ? { ...c, done: !c.done } : c
  )
  const { error } = await supabase
    .from('project_tasks')
    .update({ checklist: updated, updated_at: new Date().toISOString() })
    .eq('id', task.id)
  if (error) throw new Error(error.message)
  return updated
}

export async function postProjectMessage(input: {
  project_id: string
  submodule_id?: string | null
  task_id?: string | null
  msg_type?: MessageType
  body: string
  author_id?: string | null
  author_name?: string | null
}): Promise<ProjectMessageRow> {
  const { data, error } = await supabase
    .from('project_messages')
    .insert({
      project_id: input.project_id,
      submodule_id: input.submodule_id || null,
      task_id: input.task_id || null,
      msg_type: input.msg_type || 'comment',
      body: input.body.trim(),
      author_id: input.author_id || null,
      author_name: input.author_name || 'Користувач',
    })
    .select('*')
    .single()

  if (error) throw new Error(error.message)
  return data as ProjectMessageRow
}
