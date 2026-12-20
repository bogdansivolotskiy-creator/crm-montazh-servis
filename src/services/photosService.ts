import { supabase } from '../lib/supabase'

export type PhotoStageTag = 'before' | 'process' | 'after' | 'nameplate'
export type PhotoSourceKind = 'large_project' | 'quick_request' | 'calendar' | 'general'

export interface PhotoReportItem {
  id: string
  project_id: string | null
  calendar_event_id: string | null
  client_name: string
  client_phone: string
  source_kind: PhotoSourceKind
  source_title: string
  stage_tag: PhotoStageTag
  caption: string
  storage_path: string
  public_url: string
  created_at: string
}

const STAGE_LABELS: Record<PhotoStageTag, string> = {
  before: 'До робіт',
  process: 'В процесі',
  after: 'Після робіт',
  nameplate: 'Шильдик / Показники',
}

export function getPhotoStageLabel(tag: PhotoStageTag): string {
  return STAGE_LABELS[tag] || 'Фото'
}

export function getPhotoStageBadgeClass(tag: PhotoStageTag): string {
  switch (tag) {
    case 'before':
      return 'bg-amber-100 text-amber-800'
    case 'process':
      return 'bg-blue-100 text-blue-800'
    case 'after':
      return 'bg-emerald-100 text-emerald-800'
    case 'nameplate':
      return 'bg-purple-100 text-purple-800'
  }
}

/**
 * Стиснення фото в браузері перед завантаженням (макс. 1600px, JPEG 82%)
 */
async function compressImageFile(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) return file

  return new Promise((resolve) => {
    const img = new Image()
    const objectUrl = URL.createObjectURL(file)

    img.onload = () => {
      URL.revokeObjectURL(objectUrl)
      const maxDim = 1600
      let { width, height } = img

      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width)
          width = maxDim
        } else {
          width = Math.round((width * maxDim) / height)
          height = maxDim
        }
      }

      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(file)
        return
      }

      ctx.drawImage(img, 0, 0, width, height)
      canvas.toBlob(
        (blob) => {
          resolve(blob || file)
        },
        'image/jpeg',
        0.82
      )
    }

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      resolve(file)
    }

    img.src = objectUrl
  })
}

export async function fetchPhotoReports(filters?: {
  projectId?: string
  calendarEventId?: string
  clientName?: string
  clientPhone?: string
}): Promise<PhotoReportItem[]> {
  let query = supabase
    .from('photo_reports')
    .select('*')
    .is('deleted_at', null)
    .order('created_at', { ascending: false })

  if (filters?.projectId) {
    query = query.eq('project_id', filters.projectId)
  }

  if (filters?.calendarEventId) {
    query = query.eq('calendar_event_id', filters.calendarEventId)
  }

  const { data, error } = await query
  if (error || !Array.isArray(data)) {
    return []
  }

  const rows = data as PhotoReportItem[]

  // Якщо шукаємо фото по клієнту — звіряємо по телефону або імені
  if (filters?.clientName || filters?.clientPhone) {
    const targetName = (filters.clientName || '').trim().toLowerCase()
    const targetPhone = (filters.clientPhone || '').replace(/[^\d+]/g, '')

    return rows.filter((r) => {
      const rowPhone = (r.client_phone || '').replace(/[^\d+]/g, '')
      const rowName = (r.client_name || '').trim().toLowerCase()
      if (targetPhone.length >= 6 && rowPhone === targetPhone) return true
      if (targetName && rowName === targetName) return true
      return false
    })
  }

  return rows
}

export async function uploadPhotoReports(input: {
  files: File[]
  projectId?: string | null
  calendarEventId?: string | null
  clientName?: string
  clientPhone?: string
  sourceKind: PhotoSourceKind
  sourceTitle?: string
  stageTag: PhotoStageTag
  caption?: string
}): Promise<void> {
  const { data: userData } = await supabase.auth.getUser()
  const userId = userData?.user?.id || null

  for (const file of input.files) {
    const compressed = await compressImageFile(file)
    const safeExt = 'jpg'
    const folder = input.projectId || input.calendarEventId || 'general'
    const storagePath = `${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${safeExt}`

    const { error: uploadError } = await supabase.storage
      .from('crm-photos')
      .upload(storagePath, compressed, {
        contentType: 'image/jpeg',
        upsert: false,
      })

    if (uploadError) {
      throw new Error(`Помилка завантаження фото в Storage: ${uploadError.message}`)
    }

    const { data: urlData } = supabase.storage
      .from('crm-photos')
      .getPublicUrl(storagePath)

    const { error: insertError } = await supabase.from('photo_reports').insert({
      project_id: input.projectId || null,
      calendar_event_id: input.calendarEventId || null,
      client_name: (input.clientName || '').trim() || null,
      client_phone: (input.clientPhone || '').trim() || null,
      source_kind: input.sourceKind,
      source_title: (input.sourceTitle || '').trim() || null,
      stage_tag: input.stageTag,
      caption: (input.caption || '').trim() || null,
      storage_path: storagePath,
      public_url: urlData.publicUrl,
      uploaded_by: userId,
    })

    if (insertError) {
      throw new Error(`Помилка збереження запису фотозвіту: ${insertError.message}`)
    }
  }
}

export async function deletePhotoReport(photo: PhotoReportItem): Promise<void> {
  if (photo.storage_path) {
    await supabase.storage.from('crm-photos').remove([photo.storage_path])
  }

  const soft = await supabase
    .from('photo_reports')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', photo.id)

  if (!soft.error) return

  const hard = await supabase.from('photo_reports').delete().eq('id', photo.id)
  if (hard.error) {
    throw new Error(hard.error.message || 'Не вдалося видалити фото')
  }
}