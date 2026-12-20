import { supabase } from '../lib/supabase'
import type { ProjectKind, ProjectRow, TeamMember } from '../types/crm'

export interface CreateProjectInput {
  kind: ProjectKind
  title: string
  clientName?: string
  phone?: string
  address?: string
  geolocation?: string
  googleMapsUrl?: string
  notes?: string
  spheres: string[]
  assignedUserIds: string[]
  currentUserId?: string
}

export interface UpdateProjectOverviewInput {
  address?: string
  geolocation?: string
  googleMapsUrl?: string
  notes?: string
  stage: 'active' | 'completed'
  nextServiceDate?: string
  remindMonthsBefore?: number
  assignedUserIds: string[]
  viewerIds?: string[]
  editorIds?: string[]
  includeAccessFields?: boolean
}

export function getProjectTitle(project: ProjectRow): string {
  return (project.title || project.name || 'Без назви').trim()
}

export function getClientPhone(project: ProjectRow): string {
  return (project.client_phone || project.phone || '').trim()
}

export function getProjectNotes(project: ProjectRow): string {
  return String(project.notes || project.description || '').trim()
}

export function canUserViewProject(
  project: ProjectRow,
  currentUserId?: string,
  isAdmin = false
): boolean {
  if (isAdmin || !currentUserId) return true
  const viewers = Array.isArray(project.viewer_ids) ? project.viewer_ids : []
  const editors = Array.isArray(project.editor_ids) ? project.editor_ids : []
  const assigned = Array.isArray(project.assigned_user_ids)
    ? project.assigned_user_ids
    : []

  if (viewers.length === 0 && editors.length === 0 && assigned.length === 0) {
    return true
  }

  return (
    viewers.includes(currentUserId) ||
    editors.includes(currentUserId) ||
    assigned.includes(currentUserId)
  )
}

export async function fetchProjectsByKind(
  kind: ProjectKind,
  currentUserId?: string,
  isAdmin = false
): Promise<ProjectRow[]> {
  const { data, error } = await supabase
    .from('projects')
    .select('*')
    .eq('kind', kind)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })

  if (error) {
    throw new Error(error.message)
  }

  return ((data || []) as ProjectRow[]).filter((item) =>
    canUserViewProject(item, currentUserId, isAdmin)
  )
}

export async function fetchTeamMembers(): Promise<TeamMember[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, role, position')
    .order('full_name', { ascending: true })

  if (error) {
    throw new Error(error.message)
  }

  return (data || []) as TeamMember[]
}

async function resolveClientId(
  clientName?: string,
  phone?: string,
  address?: string
): Promise<string | null> {
  const cleanName = (clientName || '').trim()
  const cleanPhone = (phone || '').trim() || null
  const cleanAddress = (address || '').trim() || null

  if (!cleanName && !cleanPhone) return null

  if (cleanPhone) {
    const { data: existing } = await supabase
      .from('clients')
      .select('id')
      .eq('phone', cleanPhone)
      .limit(1)

    if (existing && existing.length > 0) {
      return existing[0].id as string
    }
  }

  const { data: created, error } = await supabase
    .from('clients')
    .insert({
      name: cleanName || cleanPhone || 'Замовник',
      phone: cleanPhone,
      address: cleanAddress,
    })
    .select('id')
    .single()

  if (error) return null
  return (created?.id as string) || null
}

export async function createProjectItem(input: CreateProjectInput): Promise<void> {
  const cleanTitle = input.title.trim()
  if (!cleanTitle) {
    throw new Error('Вкажіть назву об’єкта або суть заявки')
  }

  const cleanPhone = (input.phone || '').trim() || null
  const cleanAddress = (input.address || '').trim() || null
  const cleanNotes = (input.notes || '').trim() || null
  const clientId = await resolveClientId(input.clientName, cleanPhone || undefined, cleanAddress || undefined)

  const spheres = input.spheres.length > 0 ? input.spheres : ['hvac']
  const viewers = Array.from(
    new Set([
      ...input.assignedUserIds,
      ...(input.currentUserId ? [input.currentUserId] : []),
    ])
  )

  const payload: Record<string, unknown> = {
    kind: input.kind,
    client_id: clientId,
    title: cleanTitle,
    name: cleanTitle,
    client_name: (input.clientName || '').trim() || null,
    client_phone: cleanPhone,
    address: cleanAddress,
    geolocation: (input.geolocation || '').trim() || null,
    google_maps_url: (input.googleMapsUrl || '').trim() || null,
    notes: cleanNotes,
    description: cleanNotes,
    vertical: spheres[0],
    work_types: spheres,
    assigned_user_ids: input.assignedUserIds,
    viewer_ids: viewers,
    editor_ids: input.currentUserId ? [input.currentUserId] : [],
    stage: 'active',
  }

  const { error } = await supabase.from('projects').insert(payload)
  if (error) {
    throw new Error(error.message)
  }
}

export async function updateProjectStage(
  projectId: string,
  nextStage: 'active' | 'completed'
): Promise<void> {
  const { data, error } = await supabase
    .from('projects')
    .update({ stage: nextStage })
    .eq('id', projectId)
    .select('id')

  if (error) {
    throw new Error(error.message)
  }

  if (!data || data.length === 0) {
    throw new Error('Статус не оновлено в базі (перевірте права UPDATE / RLS)')
  }
}

export async function updateProjectNotes(
  projectId: string,
  notesText: string
): Promise<void> {
  const cleanNote = notesText.trim() || null
  const { data, error } = await supabase
    .from('projects')
    .update({ notes: cleanNote, description: cleanNote })
    .eq('id', projectId)
    .select('id')

  if (error) {
    throw new Error(error.message)
  }

  if (!data || data.length === 0) {
    throw new Error('Нотатку не збережено в базі (перевірте права UPDATE / RLS)')
  }
}

export async function updateProjectOverview(
  projectId: string,
  input: UpdateProjectOverviewInput
): Promise<void> {
  const cleanNote = (input.notes || '').trim() || null
  const months = Number(input.remindMonthsBefore)

  const payload: Record<string, unknown> = {
    address: (input.address || '').trim() || null,
    geolocation: (input.geolocation || '').trim() || null,
    google_maps_url: (input.googleMapsUrl || '').trim() || null,
    notes: cleanNote,
    description: cleanNote,
    stage: input.stage,
    next_service_date: input.nextServiceDate || null,
    remind_months_before: Number.isFinite(months) && months > 0 ? months : 3,
    service_reminder_dismissed: false,
    assigned_user_ids: input.assignedUserIds,
  }

  if (input.includeAccessFields) {
    payload.viewer_ids = input.viewerIds || []
    payload.editor_ids = input.editorIds || []
  }

  const { data, error } = await supabase
    .from('projects')
    .update(payload)
    .eq('id', projectId)
    .select('id')

  if (error) {
    throw new Error(error.message)
  }

  if (!data || data.length === 0) {
    throw new Error('Зміни не збережено в базі (перевірте права UPDATE / RLS)')
  }
}
export async function deleteProjectItem(id: string): Promise<void> {
  const softDelete = await supabase
    .from('projects')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id)

  if (!softDelete.error) {
    return
  }

  const hardDelete = await supabase.from('projects').delete().eq('id', id)
  if (hardDelete.error) {
    throw new Error(hardDelete.error.message || 'Не вдалося видалити запис')
  }
}