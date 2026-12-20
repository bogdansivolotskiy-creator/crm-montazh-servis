export type ProjectKind = 'large_project' | 'quick_request'
export type ProjectStage = 'active' | 'completed' | string
export type WorkSphereId = 'hvac' | 'ventilation' | 'electrical' | 'plumbing' | 'general'

export interface ProjectRow {
  id: string
  client_id?: string | null
  kind?: ProjectKind | string | null
  title?: string | null
  name?: string | null
  client_name?: string | null
  client_phone?: string | null
  phone?: string | null
  address?: string | null
  geolocation?: string | null
  google_maps_url?: string | null
  stage?: ProjectStage | null
  vertical?: string | null
  subgroup?: string | null
  notes?: string | null
  description?: string | null
  next_service_date?: string | null
  remind_months_before?: number | null
  service_reminder_dismissed?: boolean | null
  service_history?: unknown
  assigned_user_ids?: string[] | null
  viewer_ids?: string[] | null
  editor_ids?: string[] | null
  work_types?: string[] | null
  created_at?: string | null
  deleted_at?: string | null
}

export interface TeamMember {
  id: string
  full_name?: string | null
  email?: string | null
  role?: string | null
  position?: string | null
}

export interface ServiceHistoryEntry {
  date?: string
  note?: string
  type?: string
}