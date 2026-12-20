import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  createClientItem,
  deleteClientItem,
  fetchClientsWithHistory,
  updateClientItem,
  type ClientItem,
} from '../services/clientsService'
import PhotoReportBlock from './PhotoReportBlock'

interface ClientsSectionProps {
  onDataChanged?: () => void
}

export default function ClientsSection({ onDataChanged }: ClientsSectionProps) {
  const [clients, setClients] = useState<ClientItem[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [filterMode, setFilterMode] = useState<'all' | 'active' | 'repeat'>('all')
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards')

  // Створення клієнта
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [address, setAddress] = useState('')
  const [notes, setNotes] = useState('')

  // Картка клієнта
  const [selectedClient, setSelectedClient] = useState<ClientItem | null>(null)
  const [editName, setEditName] = useState('')
  const [editPhone, setEditPhone] = useState('')
  const [editEmail, setEditEmail] = useState('')
  const [editAddress, setEditAddress] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const loadClients = useCallback(async () => {
    setLoading(true)
    setErrorMsg(null)
    try {
      const list = await fetchClientsWithHistory()
      setClients(list)
      onDataChanged?.()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка завантаження клієнтів')
    } finally {
      setLoading(false)
    }
  }, [onDataChanged])

  useEffect(() => {
    loadClients()
  }, [loadClients])

  function openClientModal(client: ClientItem) {
    setSelectedClient(client)
    setEditName(client.name)
    setEditPhone(client.phone)
    setEditEmail(client.email)
    setEditAddress(client.address)
    setEditNotes(client.notes)
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErrorMsg(null)
    setStatusMsg(null)
    setCreating(true)
    try {
      await createClientItem({ name, phone, email, address, notes })
      setName('')
      setPhone('')
      setEmail('')
      setAddress('')
      setNotes('')
      setIsCreateOpen(false)
      setStatusMsg('Клієнта додано')
      await loadClients()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не вдалося додати клієнта')
    } finally {
      setCreating(false)
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedClient) return
    setSavingEdit(true)
    setErrorMsg(null)
    setStatusMsg(null)
    try {
      await updateClientItem(selectedClient.id, {
        name: editName,
        phone: editPhone,
        email: editEmail,
        address: editAddress,
        notes: editNotes,
      })
      setSelectedClient(null)
      setStatusMsg('Картку клієнта оновлено')
      await loadClients()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка збереження')
    } finally {
      setSavingEdit(false)
    }
  }

  async function handleDeleteClient(client: ClientItem) {
    const confirmed = window.confirm(
      `Видалити клієнта "${client.name}"? Цю дію не можна буде скасувати.`
    )
    if (!confirmed) return

    setDeletingId(client.id)
    setErrorMsg(null)
    setStatusMsg(null)
    try {
      await deleteClientItem(client.id)
      if (selectedClient?.id === client.id) {
        setSelectedClient(null)
      }
      setStatusMsg('Клієнта видалено')
      await loadClients()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не вдалося видалити клієнта')
    } finally {
      setDeletingId(null)
    }
  }

  const stats = useMemo(() => {
    const total = clients.length
    const withActive = clients.filter((c) => c.activeCount > 0).length
    const repeatClients = clients.filter((c) => c.projectsCount > 1).length
    const totalProjects = clients.reduce((acc, c) => acc + c.projectsCount, 0)
    return { total, withActive, repeatClients, totalProjects }
  }, [clients])

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase()
    return clients.filter((c) => {
      if (filterMode === 'active' && c.activeCount === 0) return false
      if (filterMode === 'repeat' && c.projectsCount <= 1) return false

      if (!q) return true
      const haystack = [c.name, c.phone, c.email, c.address, c.notes, c.lastProjectTitle]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [clients, search, filterMode])

  return (
    <div className="space-y-5">
      {/* Заголовок */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Клієнти</h2>
          <p className="text-xs text-slate-500">
            База замовників, контакти, адреси та історія монтажів і сервісних виїздів
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreateOpen((v) => !v)}
          className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-medium transition cursor-pointer"
        >
          {isCreateOpen ? 'Закрити форму' : '+ Новий клієнт'}
        </button>
      </div>

      {/* 4 картки-лічильники */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setFilterMode('all')}
          className={`text-left rounded-xl p-3.5 border transition cursor-pointer ${
            filterMode === 'all'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-slate-50/80 hover:bg-slate-100 text-slate-900 border-slate-200'
          }`}
        >
          <div className="text-2xl font-bold">{stats.total}</div>
          <div className={`text-xs mt-0.5 ${filterMode === 'all' ? 'text-slate-300' : 'text-slate-500'}`}>
            Усі клієнти
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilterMode('active')}
          className={`text-left rounded-xl p-3.5 border transition cursor-pointer ${
            filterMode === 'active'
              ? 'bg-amber-500 text-white border-amber-500'
              : 'bg-slate-50/80 hover:bg-slate-100 text-slate-900 border-slate-200'
          }`}
        >
          <div className="text-2xl font-bold">{stats.withActive}</div>
          <div className={`text-xs mt-0.5 ${filterMode === 'active' ? 'text-amber-50' : 'text-slate-500'}`}>
            З активними роботами
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilterMode('repeat')}
          className={`text-left rounded-xl p-3.5 border transition cursor-pointer ${
            filterMode === 'repeat'
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-slate-50/80 hover:bg-slate-100 text-slate-900 border-slate-200'
          }`}
        >
          <div className="text-2xl font-bold">{stats.repeatClients}</div>
          <div className={`text-xs mt-0.5 ${filterMode === 'repeat' ? 'text-emerald-50' : 'text-slate-500'}`}>
            Постійні (2+ об’єктів)
          </div>
        </button>

        <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200 text-slate-900">
          <div className="text-2xl font-bold">{stats.totalProjects}</div>
          <div className="text-xs text-slate-500 mt-0.5">Усього об’єктів / заявок</div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm">
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs sm:text-sm">
          {statusMsg}
        </div>
      )}

      {/* Форма додавання клієнта */}
      {isCreateOpen && (
        <form
          onSubmit={handleCreateSubmit}
          className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4"
        >
          <div className="font-semibold text-sm text-slate-900">Новий клієнт</div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Ім’я або компанія *</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Напр., ТОВ Агрохолод / Іван Петренко"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Телефон</span>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+380..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Email</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="client@example.com"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Адреса</span>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Місто, вулиця, об’єкт"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Примітки про клієнта</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Контактні особи, особливості доступу, умови оплати..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsCreateOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-700 cursor-pointer"
            >
              Скасувати
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs sm:text-sm font-medium cursor-pointer"
            >
              {creating ? 'Збереження...' : 'Зберегти клієнта'}
            </button>
          </div>
        </form>
      )}

      {/* Пошук та перемикач вигляду */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Пошук за ім’ям, телефоном, email або адресою..."
          className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
        />

        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
              viewMode === 'cards' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
            }`}
          >
            Картки
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
              viewMode === 'table' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
            }`}
          >
            Таблиця
          </button>
        </div>
      </div>

      {/* Список клієнтів */}
      {loading ? (
        <div className="py-10 text-center text-sm text-slate-500">Завантаження клієнтів...</div>
      ) : filteredClients.length === 0 ? (
        <div className="py-10 text-center border border-dashed border-slate-300 rounded-2xl text-sm text-slate-500">
          Клієнтів ще немає або вони не підходять під поточний пошук.
        </div>
      ) : viewMode === 'table' ? (
        <div className="overflow-x-auto border border-slate-200 rounded-2xl">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-3.5 font-semibold">Клієнт</th>
                <th className="py-2.5 px-3.5 font-semibold">Телефон</th>
                <th className="py-2.5 px-3.5 font-semibold">Адреса</th>
                <th className="py-2.5 px-3.5 font-semibold">Об’єкти</th>
                <th className="py-2.5 px-3.5 font-semibold text-right">Дії</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredClients.map((client) => {
                const isDeleting = deletingId === client.id
                return (
                  <tr key={client.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3.5 font-semibold text-slate-900">
                      <button
                        type="button"
                        onClick={() => openClientModal(client)}
                        className="text-left hover:underline cursor-pointer"
                      >
                        {client.name}
                      </button>
                    </td>
                    <td className="py-3 px-3.5 text-slate-600">
                      {client.phone ? (
                        <a href={`tel:${client.phone}`} className="hover:underline text-slate-800">
                          {client.phone}
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 px-3.5 text-slate-600">{client.address || '—'}</td>
                    <td className="py-3 px-3.5">
                      <span className="inline-block text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 font-medium">
                        {client.projectsCount} ({client.activeCount} акт.)
                      </span>
                    </td>
                    <td className="py-3 px-3.5 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openClientModal(client)}
                        className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Картка
                      </button>
                      {client.source === 'table' && (
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => handleDeleteClient(client)}
                          className="px-2.5 py-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 disabled:opacity-50 text-xs font-medium text-red-700 cursor-pointer"
                        >
                          {isDeleting ? '...' : 'Видалити'}
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredClients.map((client) => {
            const isDeleting = deletingId === client.id
            return (
              <div
                key={client.id}
                className="border border-slate-200 rounded-2xl p-4 bg-white hover:border-slate-300 transition flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openClientModal(client)}
                      className="text-left font-bold text-sm sm:text-base text-slate-900 hover:underline cursor-pointer"
                    >
                      {client.name}
                    </button>
                    <span className="shrink-0 text-xs px-2.5 py-0.5 rounded-full font-medium bg-slate-100 text-slate-800">
                      Об’єктів: {client.projectsCount}
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 space-y-1">
                    {client.phone && (
                      <div>
                        Телефон:{' '}
                        <a
                          href={`tel:${client.phone}`}
                          className="font-medium text-slate-900 hover:underline"
                        >
                          {client.phone}
                        </a>
                      </div>
                    )}
                    {client.email && <div>Email: {client.email}</div>}
                    {client.address && <div>Адреса: {client.address}</div>}
                    {client.lastProjectTitle && (
                      <div className="text-slate-500">
                        Останній об’єкт: <span className="text-slate-700">{client.lastProjectTitle}</span>
                      </div>
                    )}
                  </div>

                  {client.notes && (
                    <p className="text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded-xl p-2.5 line-clamp-2">
                      {client.notes}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex gap-1.5 text-[11px]">
                    {client.activeCount > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-medium">
                        В роботі: {client.activeCount}
                      </span>
                    )}
                    {client.completedCount > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-medium">
                        Завершено: {client.completedCount}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openClientModal(client)}
                      className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Відкрити картку
                    </button>
                    {client.source === 'table' && (
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => handleDeleteClient(client)}
                        className="px-3 py-1.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 disabled:opacity-50 text-xs font-medium text-red-700 cursor-pointer"
                      >
                        {isDeleting ? '...' : 'Видалити'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Картка клієнта з історією об'єктів та фотозвітами */}
      {selectedClient && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Картка клієнта
                </div>
                <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                  {selectedClient.name}
                </h3>
                <div className="text-xs text-slate-500 mt-0.5">
                  Об’єктів та заявок: {selectedClient.projectsCount}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {selectedClient.source === 'table' && (
                  <button
                    type="button"
                    disabled={deletingId === selectedClient.id}
                    onClick={() => handleDeleteClient(selectedClient)}
                    className="text-xs px-3 py-1.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-medium cursor-pointer"
                  >
                    Видалити
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedClient(null)}
                  className="text-xs px-3 py-1.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Закрити
                </button>
              </div>
            </div>

            {/* Історія об'єктів та заявок клієнта */}
            {selectedClient.relatedProjects.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700">
                  Історія об’єктів та заявок ({selectedClient.relatedProjects.length})
                </div>
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {selectedClient.relatedProjects.map((proj) => (
                    <div
                      key={proj.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">{proj.title}</div>
                        <div className="text-[11px] text-slate-500">
                          {proj.kind} {proj.address ? `· ${proj.address}` : ''}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          proj.stage === 'Завершено'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {proj.stage}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Фотозвіти в історії клієнта */}
            <PhotoReportBlock
              clientName={selectedClient.name}
              clientPhone={selectedClient.phone}
              sourceKind="general"
              sourceTitle={`Історія клієнта: ${selectedClient.name}`}
            />

            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Ім’я / Компанія *</span>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Телефон</span>
                  <input
                    type="text"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Email</span>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Адреса</span>
                  <input
                    type="text"
                    value={editAddress}
                    onChange={(e) => setEditAddress(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Примітки</span>
                <textarea
                  rows={3}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedClient(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-700 cursor-pointer"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs sm:text-sm font-medium cursor-pointer"
                >
                  {savingEdit ? 'Збереження...' : 'Зберегти зміни'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}