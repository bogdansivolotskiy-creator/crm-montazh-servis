import { useCallback, useEffect, useState } from 'react'
import {
  deletePhotoReport,
  fetchPhotoReports,
  getPhotoStageBadgeClass,
  getPhotoStageLabel,
  uploadPhotoReports,
  type PhotoReportItem,
  type PhotoSourceKind,
  type PhotoStageTag,
} from '../services/photosService'

interface PhotoReportBlockProps {
  projectId?: string | null
  calendarEventId?: string | null
  clientName?: string
  clientPhone?: string
  sourceKind: PhotoSourceKind
  sourceTitle?: string
  readOnly?: boolean
}

export default function PhotoReportBlock({
  projectId,
  calendarEventId,
  clientName,
  clientPhone,
  sourceKind,
  sourceTitle,
  readOnly = false,
}: PhotoReportBlockProps) {
  const [photos, setPhotos] = useState<PhotoReportItem[]>([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [stageTag, setStageTag] = useState<PhotoStageTag>('after')
  const [caption, setCaption] = useState('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [lightboxPhoto, setLightboxPhoto] = useState<PhotoReportItem | null>(null)

  const loadPhotos = useCallback(async () => {
    setLoading(true)
    try {
      const list = await fetchPhotoReports(
        projectId
          ? { projectId }
          : calendarEventId
          ? { calendarEventId }
          : { clientName, clientPhone }
      )
      setPhotos(list)
    } finally {
      setLoading(false)
    }
  }, [projectId, calendarEventId, clientName, clientPhone])

  useEffect(() => {
    loadPhotos()
  }, [loadPhotos])

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files
    if (!fileList || fileList.length === 0) return

    setUploading(true)
    setErrorMsg(null)
    try {
      await uploadPhotoReports({
        files: Array.from(fileList),
        projectId,
        calendarEventId,
        clientName,
        clientPhone,
        sourceKind,
        sourceTitle,
        stageTag,
        caption,
      })
      setCaption('')
      e.target.value = ''
      await loadPhotos()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка завантаження фото')
    } finally {
      setUploading(false)
    }
  }

  async function handleDelete(photo: PhotoReportItem) {
    if (!window.confirm('Видалити це фото зі звіту?')) return
    try {
      await deletePhotoReport(photo)
      if (lightboxPhoto?.id === photo.id) setLightboxPhoto(null)
      await loadPhotos()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не вдалося видалити фото')
    }
  }

  return (
    <div className="border border-slate-200 rounded-2xl p-3.5 sm:p-4 bg-slate-50/70 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Фотозвіт робіт ({photos.length})
          </div>
          <div className="text-[11px] text-slate-500">
            Автоматично зберігається в історії клієнта та загальному розділі «Фото»
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
          {errorMsg}
        </div>
      )}

      {!readOnly && (
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white p-2.5 rounded-xl border border-slate-200">
          <select
            value={stageTag}
            onChange={(e) => setStageTag(e.target.value as PhotoStageTag)}
            className="sm:col-span-3 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-800"
          >
            <option value="before">До робіт</option>
            <option value="process">В процесі</option>
            <option value="after">Після робіт</option>
            <option value="nameplate">Шильдик / Показники</option>
          </select>

          <input
            type="text"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Коментар (напр., тиск фреону, серійний №)..."
            className="sm:col-span-5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
          />

          <label className="sm:col-span-4 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer text-center">
            <span>{uploading ? 'Завантаження...' : '+ Додати фото / Камера'}</span>
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={uploading}
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
        </div>
      )}

      {loading ? (
        <div className="text-xs text-slate-500 py-3 text-center">Завантаження фото...</div>
      ) : photos.length === 0 ? (
        <div className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-300 rounded-xl bg-white">
          Фотозвітів ще не додано.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
          {photos.map((photo) => (
            <div
              key={photo.id}
              className="group relative rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col"
            >
              <button
                type="button"
                onClick={() => setLightboxPhoto(photo)}
                className="aspect-square w-full overflow-hidden bg-slate-100 cursor-pointer"
              >
                <img
                  src={photo.public_url}
                  alt={photo.caption || 'Фотозвіт'}
                  className="w-full h-full object-cover group-hover:scale-105 transition"
                />
              </button>

              <div className="p-2 space-y-1 flex-1 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${getPhotoStageBadgeClass(
                      photo.stage_tag
                    )}`}
                  >
                    {getPhotoStageLabel(photo.stage_tag)}
                  </span>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => handleDelete(photo)}
                      className="text-[10px] text-red-600 hover:underline cursor-pointer"
                    >
                      Видалити
                    </button>
                  )}
                </div>

                {photo.caption && (
                  <p className="text-[11px] text-slate-700 line-clamp-2">{photo.caption}</p>
                )}

                <div className="text-[10px] text-slate-400">
                  {new Date(photo.created_at).toLocaleDateString('uk-UA')}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Повноекранний перегляд фото */}
      {lightboxPhoto && (
        <div
          onClick={() => setLightboxPhoto(null)}
          className="fixed inset-0 z-50 bg-slate-950/85 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-3xl w-full overflow-hidden shadow-xl"
          >
            <div className="bg-slate-900 flex items-center justify-center max-h-[72vh]">
              <img
                src={lightboxPhoto.public_url}
                alt={lightboxPhoto.caption || 'Фото'}
                className="max-h-[72vh] w-auto object-contain"
              />
            </div>
            <div className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded ${getPhotoStageBadgeClass(
                      lightboxPhoto.stage_tag
                    )}`}
                  >
                    {getPhotoStageLabel(lightboxPhoto.stage_tag)}
                  </span>
                  {lightboxPhoto.source_title && (
                    <span className="text-xs font-semibold text-slate-800">
                      {lightboxPhoto.source_title}
                    </span>
                  )}
                </div>
                {lightboxPhoto.caption && (
                  <p className="text-sm text-slate-700">{lightboxPhoto.caption}</p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-medium cursor-pointer"
              >
                Закрити
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}