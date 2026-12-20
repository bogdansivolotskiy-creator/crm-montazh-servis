import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  deletePhotoReport,
  fetchPhotoReports,
  getPhotoStageBadgeClass,
  getPhotoStageLabel,
  uploadPhotoReports,
  type PhotoReportItem,
  type PhotoStageTag,
} from '../services/photosService'

export default function PhotosSection() {
  const [photos, setPhotos] = useState<PhotoReportItem[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [stageFilter, setStageFilter] = useState<'all' | PhotoStageTag>('all')

  const [uploading, setUploading] = useState(false)
  const [clientName, setClientName] = useState('')
  const [sourceTitle, setSourceTitle] = useState('')
  const [stageTag, setStageTag] = useState<PhotoStageTag>('after')
  const [caption, setCaption] = useState('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [lightbox, setLightbox] = useState<PhotoReportItem | null>(null)

  const loadAll = useCallback(async () => {
    setLoading(true)
    try {
      const list = await fetchPhotoReports()
      setPhotos(list)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  async function handleQuickUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files
    if (!files || files.length === 0) return
    setUploading(true)
    setErrorMsg(null)
    try {
      await uploadPhotoReports({
        files: Array.from(files),
        clientName,
        sourceKind: 'general',
        sourceTitle: sourceTitle || 'Загальний фотозвіт',
        stageTag,
        caption,
      })
      setCaption('')
      e.target.value = ''
      await loadAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка завантаження')
    } finally {
      setUploading(false)
    }
  }

  async function handleDelete(photo: PhotoReportItem) {
    if (!window.confirm('Видалити це фото?')) return
    await deletePhotoReport(photo)
    if (lightbox?.id === photo.id) setLightbox(null)
    await loadAll()
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return photos.filter((p) => {
      if (stageFilter !== 'all' && p.stage_tag !== stageFilter) return false
      if (!q) return true
      return [p.client_name, p.source_title, p.caption]
        .join(' ')
        .toLowerCase()
        .includes(q)
    })
  }, [photos, search, stageFilter])

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Фотозвіти з усіх об’єктів</h2>
        <p className="text-xs text-slate-500">
          Єдина стрічка фото з Великих монтажів, Швидких заявок, Календаря та карток Клієнтів
        </p>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
          {errorMsg}
        </div>
      )}

      {/* Швидке додавання фото */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
        <input
          type="text"
          value={clientName}
          onChange={(e) => setClientName(e.target.value)}
          placeholder="Клієнт (для прив’язки до історії)"
          className="sm:col-span-3 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
        />
        <input
          type="text"
          value={sourceTitle}
          onChange={(e) => setSourceTitle(e.target.value)}
          placeholder="Об’єкт / Заявка"
          className="sm:col-span-3 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
        />
        <select
          value={stageTag}
          onChange={(e) => setStageTag(e.target.value as PhotoStageTag)}
          className="sm:col-span-2 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
        >
          <option value="before">До робіт</option>
          <option value="process">В процесі</option>
          <option value="after">Після робіт</option>
          <option value="nameplate">Шильдик</option>
        </select>
        <input
          type="text"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Коментар..."
          className="sm:col-span-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
        />
        <label className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium text-center cursor-pointer">
          {uploading ? '...' : '+ Завантажити'}
          <input
            type="file"
            accept="image/*"
            multiple
            disabled={uploading}
            onChange={handleQuickUpload}
            className="hidden"
          />
        </label>
      </div>

      {/* Пошук і фільтри */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Пошук за клієнтом, об’єктом або описом фото..."
          className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
        />
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['all', 'Усі'],
              ['before', 'До'],
              ['process', 'В процесі'],
              ['after', 'Після'],
              ['nameplate', 'Шильдики'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStageFilter(key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer ${
                stageFilter === key
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="py-10 text-center text-sm text-slate-500">Завантаження фотозвітів...</div>
      ) : filtered.length === 0 ? (
        <div className="py-10 text-center border border-dashed border-slate-300 rounded-2xl text-sm text-slate-500">
          Фотозвітів поки немає. Додай перше фото у заявці, монтажі, календарі або тут.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
          {filtered.map((photo) => (
            <div
              key={photo.id}
              className="rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col"
            >
              <button
                type="button"
                onClick={() => setLightbox(photo)}
                className="aspect-square w-full bg-slate-100 overflow-hidden cursor-pointer"
              >
                <img
                  src={photo.public_url}
                  alt={photo.caption || 'Фото'}
                  className="w-full h-full object-cover hover:scale-105 transition"
                />
              </button>

              <div className="p-3 space-y-1.5 flex-1 flex flex-col justify-between">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded ${getPhotoStageBadgeClass(
                        photo.stage_tag
                      )}`}
                    >
                      {getPhotoStageLabel(photo.stage_tag)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDelete(photo)}
                      className="text-[11px] text-red-600 hover:underline cursor-pointer"
                    >
                      Видалити
                    </button>
                  </div>

                  {photo.source_title && (
                    <div className="text-xs font-bold text-slate-900 truncate">
                      {photo.source_title}
                    </div>
                  )}
                  {photo.client_name && (
                    <div className="text-[11px] text-slate-600 truncate">
                      Клієнт: {photo.client_name}
                    </div>
                  )}
                  {photo.caption && (
                    <p className="text-xs text-slate-700 line-clamp-2">{photo.caption}</p>
                  )}
                </div>

                <div className="text-[10px] text-slate-400 pt-1 border-t border-slate-100">
                  {new Date(photo.created_at).toLocaleString('uk-UA')}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {lightbox && (
        <div
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-50 bg-slate-950/85 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-3xl w-full overflow-hidden shadow-xl"
          >
            <div className="bg-slate-900 flex items-center justify-center max-h-[72vh]">
              <img
                src={lightbox.public_url}
                alt={lightbox.caption || 'Фото'}
                className="max-h-[72vh] w-auto object-contain"
              />
            </div>
            <div className="p-4 flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-sm text-slate-900">
                  {lightbox.source_title || 'Фотозвіт'} {lightbox.client_name ? `· ${lightbox.client_name}` : ''}
                </div>
                {lightbox.caption && (
                  <div className="text-xs text-slate-600 mt-0.5">{lightbox.caption}</div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLightbox(null)}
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