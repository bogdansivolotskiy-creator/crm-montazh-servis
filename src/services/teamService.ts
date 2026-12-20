import { supabase } from '../lib/supabase'

export type TeamRole = 'owner' | 'admin' | 'manager' | 'master' | 'worker'

export interface TeamMemberProfile {
  id: string
  full_name: string
  email: string
  phone: string
  role: TeamRole
  is_active: boolean
  specialization: string
  daily_rate: number
  activeProjectsCount: number
  scheduledEventsCount: number
}

export const TEAM_ROLE_LABELS: Record<TeamRole, string> = {
  owner: 'Власник',
  admin: 'Адміністратор',
  manager: 'Менеджер',
  master: 'Майстер / Бригадир',
  worker: 'Працівник',
}

function normalizeRole(role?: string | null): TeamRole {
  if (
    role === 'owner' ||
    role === 'admin' ||
    role === 'manager' ||
    role === 'master' ||
    role === 'worker'
  ) {
    return role
  }
  return 'worker'
}

export async function fetchTeamMembersDetailed(): Promise<TeamMemberProfile[]> {
  const [{ data: profiles, error: profErr }, { data: projects }, { data: events }] =
    await Promise.all([
      supabase.from('profiles').select('*').order('full_name', { ascending: true }),
      supabase.from('projects').select('id, stage, assigned_user_ids').is('deleted_at', null),
      supabase.from('calendar_events').select('id, status, assigned_user_id'),
    ])

  if (profErr) {
    throw new Error(profErr.message || 'Не вдалося завантажити список команди')
  }

  const activeProjectsByUser = new Map<string, number>()
  for (const proj of projects || []) {
    if (proj.stage === 'completed') continue
    const ids = Array.isArray(proj.assigned_user_ids) ? proj.assigned_user_ids : []
    for (const uid of ids) {
      activeProjectsByUser.set(String(uid), (activeProjectsByUser.get(String(uid)) || 0) + 1)
    }
  }

  const scheduledEventsByUser = new Map<string, number>()
  for (const ev of events || []) {
    if (ev.status === 'canceled' || !ev.assigned_user_id) continue
    const uid = String(ev.assigned_user_id)
    scheduledEventsByUser.set(uid, (scheduledEventsByUser.get(uid) || 0) + 1)
  }

  return (profiles || []).map((row) => {
    const id = String(row.id)
    return {
      id,
      full_name: String(row.full_name || row.email || 'Без імені'),
      email: String(row.email || ''),
      phone: String(row.phone || ''),
      role: normalizeRole(row.role),
      is_active: row.is_active !== false,
      specialization: String(row.specialization || ''),
      daily_rate: Number(row.daily_rate) || 0,
      activeProjectsCount: activeProjectsByUser.get(id) || 0,
      scheduledEventsCount: scheduledEventsByUser.get(id) || 0,
    }
  })
}

export async function updateTeamMember(
  userId: string,
  updates: {
    full_name?: string
    phone?: string
    role?: TeamRole
    is_active?: boolean
    specialization?: string
    daily_rate?: number
  }
): Promise<void> {
  const payload: Record<string, unknown> = {}
  if (updates.full_name !== undefined) payload.full_name = updates.full_name.trim() || null
  if (updates.phone !== undefined) payload.phone = updates.phone.trim() || null
  if (updates.role !== undefined) payload.role = updates.role
  if (updates.is_active !== undefined) payload.is_active = updates.is_active
  if (updates.specialization !== undefined) {
    payload.specialization = updates.specialization.trim() || null
  }
  if (updates.daily_rate !== undefined) {
    payload.daily_rate = Math.max(0, Number(updates.daily_rate) || 0)
  }

  const { error } = await supabase.from('profiles').update(payload).eq('id', userId)
  if (error) {
    throw new Error(error.message || 'Не вдалося оновити дані учасника команди')
  }
}