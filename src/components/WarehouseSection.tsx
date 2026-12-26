import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import {
  createToolUnit,
  fetchWarehouseAccessRules,
  fetchWarehouseData,
  getEffectiveAccess,
  moveOrWriteOffMaterial,
  moveToolUnit,
  receiveInvoiceLines,
  uploadInvoiceOrToolPhoto,
  upsertWarehouseAccessRule,
  type ParsedInvoiceLine,
  type PriceVisibility,
  type ToolCondition,
  type WarehouseAccessRule,
  type WarehouseItem,
  type WarehouseLocationType,
  type WarehouseMovementRow,
  type WarehouseStockRow,
  type WarehouseToolRow,
} from '../services/warehouseService'

interface WarehouseSectionProps {
  currentUserId?: string
  userRole?: string
  userName?: string
  companyId?: string | null
}

interface SimpleProfile {
  id: string
  full_name: string
  role: string
}

interface SimpleVehicle {
  id: string
  name: string
  license_plate: string
}

interface SimpleProject {
  id: string
  title: string
}

const CONDITION_LABELS: Record<ToolCondition, string> = {
  ok: 'Справний',
  in_repair: 'В ремонті',
  written_off: 'Списаний',
}

const MOVEMENT_LABELS: Record<WarehouseMovementRow['movement_type'], string> = {
  purchase: 'Прихід (фактура)',
  transfer: 'Переміщення',
  write_off: 'Списання в роботу',
  return: 'Повернення',
}

export default function WarehouseSection({
  currentUserId,
  userRole = 'technician',
  userName = 'Користувач',
  companyId = null,
}: WarehouseSectionProps) {
  const [tab, setTab] = useState<'stock' | 'moves' | 'invoice' | 'tools' | 'access'>('stock')

  const [items, setItems] = useState<WarehouseItem[]>([])
  const [stock, setStock] = useState<WarehouseStockRow[]>([])
  const [tools, setTools] = useState<WarehouseToolRow[]>([])
  const [movements, setMovements] = useState<WarehouseMovementRow[]>([])
  const [rules, setRules] = useState<WarehouseAccessRule[]>([])
  const [profiles, setProfiles] = useState<SimpleProfile[]>([])
  const [vehicles, setVehicles] = useState<SimpleVehicle[]>([])
  const [projects, setProjects] = useState<SimpleProject[]>([])

  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const [locFilter, setLocFilter] = useState<'all' | WarehouseLocationType>('all')
  const [vehFilter, setVehFilter] = useState('')
  const [projFilter, setProjFilter] = useState('')
  const [searchQuery, setSearchQuery] = useState('')

  const [moveType, setMoveType] = useState<'transfer' | 'write_off' | 'return'>('transfer')
  const [moveItemId, setMoveItemId] = useState('')
  const [moveQty, setMoveQty] = useState('1')
  const [fromLoc, setFromLoc] = useState<WarehouseLocationType>('main')
  const [fromVehId, setFromVehId] = useState('')
  const [fromProjId, setFromProjId] = useState('')
  const [toLoc, setToLoc] = useState<WarehouseLocationType>('vehicle')
  const [toVehId, setToVehId] = useState('')
  const [toProjId, setToProjId] = useState('')
  const [moveNotes, setMoveNotes] = useState('')
  const [savingMove, setSavingMove] = useState(false)

  const [invoiceNumber, setInvoiceNumber] = useState('')
  const [supplierName, setSupplierName] = useState('')
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null)
  const [targetLoc, setTargetLoc] = useState<WarehouseLocationType>('main')
  const [targetVehId, setTargetVehId] = useState('')
  const [targetProjId, setTargetProjId] = useState('')
  const [invoiceNotes, setInvoiceNotes] = useState('')
  const [invoiceLines, setInvoiceLines] = useState<ParsedInvoiceLine[]>([
    { name: '', sku: '', unit: 'шт', quantity: 1, unit_purchase_price: 0, unit_client_price: 0 },
  ])
  const [savingInvoice, setSavingInvoice] = useState(false)

  const [newToolName, setNewToolName] = useState('')
  const [newToolSerial, setNewToolSerial] = useState('')
  const [newToolLoc, setNewToolLoc] = useState<WarehouseLocationType>('main')
  const [newToolVehId, setNewToolVehId] = useState('')
  const [newToolProjId, setNewToolProjId] = useState('')
  const [newToolRespId, setNewToolRespId] = useState(currentUserId || '')
  const [newToolCond, setNewToolCond] = useState<ToolCondition>('ok')
  const [newToolPhoto, setNewToolPhoto] = useState<File | null>(null)
  const [savingTool, setSavingTool] = useState(false)

  const [selectedToolId, setSelectedToolId] = useState('')
  const [toolToLoc, setToolToLoc] = useState<WarehouseLocationType>('vehicle')
  const [toolToVehId, setToolToVehId] = useState('')
  const [toolToProjId, setToolToProjId] = useState('')
  const [toolRespId, setToolRespId] = useState(currentUserId || '')
  const [toolCond, setToolCond] = useState<ToolCondition>('ok')
  const [toolMoveNote, setToolMoveNote] = useState('')
  const [savingToolMove, setSavingToolMove] = useState(false)

  const myRule = useMemo(
    () => rules.find((r) => r.user_id === currentUserId) || null,
    [rules, currentUserId]
  )
  const access = useMemo(() => getEffectiveAccess(userRole, myRule), [userRole, myRule])

  const loadAll = useCallback(async () => {
    setLoading(true)
    setErrorMsg(null)
    try {
      let profQuery = supabase.from('profiles').select('id, full_name, role').order('full_name')
      let vehQuery = supabase.from('vehicles').select('id, name, license_plate').order('name')
      let projQuery = supabase
        .from('projects')
        .select('id, title, name')
        .is('deleted_at', null)
        .order('created_at', { ascending: false })

      if (companyId) {
        profQuery = profQuery.eq('company_id', companyId)
        vehQuery = vehQuery.eq('company_id', companyId)
        projQuery = projQuery.eq('company_id', companyId)
      }

      const [wData, accessRules, profRes, vehRes, projRes] = await Promise.all([
        fetchWarehouseData(companyId),
        fetchWarehouseAccessRules(companyId),
        profQuery,
        vehQuery,
        projQuery,
      ])

      if (profRes.error) throw new Error(profRes.error.message)
      if (vehRes.error) throw new Error(vehRes.error.message)
      if (projRes.error) throw new Error(projRes.error.message)

      setItems(wData.items)
      setStock(wData.stock)
      setTools(wData.tools)
      setMovements(wData.movements)
      setRules(accessRules)

      const profs: SimpleProfile[] = (profRes.data || []).map((p) => ({
        id: String(p.id),
        full_name: String(p.full_name || 'Працівник'),
        role: String(p.role || 'technician'),
      }))
      setProfiles(profs)

      const vehs: SimpleVehicle[] = (vehRes.data || []).map((v) => ({
        id: String(v.id),
        name: String(v.name || 'Авто'),
        license_plate: String(v.license_plate || ''),
      }))
      setVehicles(vehs)

      const projs: SimpleProject[] = (projRes.data || []).map((p) => ({
        id: String(p.id),
        title: String(p.title || p.name || 'Об’єкт'),
      }))
      setProjects(projs)

      setMoveItemId((prev) => prev || wData.items[0]?.id || '')
      setSelectedToolId((prev) => prev || wData.tools[0]?.id || '')
      setFromVehId((prev) => prev || vehs[0]?.id || '')
      setToVehId((prev) => prev || vehs[0]?.id || '')
      setTargetVehId((prev) => prev || vehs[0]?.id || '')
      setNewToolVehId((prev) => prev || vehs[0]?.id || '')
      setToolToVehId((prev) => prev || vehs[0]?.id || '')
      setFromProjId((prev) => prev || projs[0]?.id || '')
      setToProjId((prev) => prev || projs[0]?.id || '')
      setTargetProjId((prev) => prev || projs[0]?.id || '')
      setNewToolProjId((prev) => prev || projs[0]?.id || '')
      setToolToProjId((prev) => prev || projs[0]?.id || '')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка завантаження Складу')
    } finally {
      setLoading(false)
    }
  }, [companyId])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const itemMap = useMemo(() => {
    const m = new Map<string, WarehouseItem>()
    for (const it of items) m.set(it.id, it)
    return m
  }, [items])

  const vehicleMap = useMemo(() => {
    const m = new Map<string, SimpleVehicle>()
    for (const v of vehicles) m.set(v.id, v)
    return m
  }, [vehicles])

  const projectMap = useMemo(() => {
    const m = new Map<string, SimpleProject>()
    for (const p of projects) m.set(p.id, p)
    return m
  }, [projects])

  function formatLocation(
    locType: WarehouseLocationType | null,
    vehicleId?: string | null,
    projectId?: string | null
  ): string {
    if (!locType) return '—'
    if (locType === 'main') return 'Головний склад'
    if (locType === 'vehicle') {
      const v = vehicleId ? vehicleMap.get(vehicleId) : null
      return v ? `Авто: ${v.name} (${v.license_plate})` : 'Склад в авто'
    }
    const p = projectId ? projectMap.get(projectId) : null
    return p ? `Об’єкт: ${p.title}` : 'Склад на об’єкті'
  }

  const visibleStockRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return stock.filter((row) => {
      if (row.location_type === 'main' && !access.canViewMain) return false
      if (row.location_type === 'vehicle' && !access.canViewVehicles) return false
      if (row.location_type === 'project' && !access.canViewProjects) return false
      if (locFilter !== 'all' && row.location_type !== locFilter) return false
      if (locFilter === 'vehicle' && vehFilter && row.vehicle_id !== vehFilter) return false
      if (locFilter === 'project' && projFilter && row.project_id !== projFilter) return false
      if (q) {
        const it = itemMap.get(row.item_id)
        const hay = `${it?.name || ''} ${it?.sku || ''} ${it?.category || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [
    stock,
    access.canViewMain,
    access.canViewVehicles,
    access.canViewProjects,
    locFilter,
    vehFilter,
    projFilter,
    searchQuery,
    itemMap,
  ])

  const visibleTools = useMemo(() => {
    return tools.filter((t) => {
      if (t.location_type === 'main' && !access.canViewMain) return false
      if (t.location_type === 'vehicle' && !access.canViewVehicles) return false
      if (t.location_type === 'project' && !access.canViewProjects) return false
      return true
    })
  }, [tools, access.canViewMain, access.canViewVehicles, access.canViewProjects])

  const summary = useMemo(() => {
    const mainCount = stock.filter((s) => s.location_type === 'main' && s.quantity > 0).length
    const vehCount = stock.filter((s) => s.location_type === 'vehicle' && s.quantity > 0).length
    const projCount = stock.filter((s) => s.location_type === 'project' && s.quantity > 0).length
    return { mainCount, vehCount, projCount, toolsCount: visibleTools.length }
  }, [stock, visibleTools.length])

  async function handleMovementSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErrorMsg(null)
    setStatusMsg(null)
    setSavingMove(true)
    try {
      await moveOrWriteOffMaterial({
        companyId,
        movementType: moveType,
        itemId: moveItemId,
        quantity: Number(moveQty),
        fromLocationType: fromLoc,
        fromVehicleId: fromLoc === 'vehicle' ? fromVehId : null,
        fromProjectId: fromLoc === 'project' ? fromProjId : null,
        toLocationType: moveType === 'write_off' ? null : toLoc,
        toVehicleId: toLoc === 'vehicle' ? toVehId : null,
        toProjectId: toLoc === 'project' ? toProjId : null,
        actorUserId: currentUserId || null,
        actorName: userName,
        notes: moveNotes,
      })
      setMoveNotes('')
      setStatusMsg('Операцію по складу проведено')
      await loadAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка проведення операції')
    } finally {
      setSavingMove(false)
    }
  }

  function updateInvoiceLine(idx: number, patch: Partial<ParsedInvoiceLine>) {
    setInvoiceLines((prev) => prev.map((line, i) => (i === idx ? { ...line, ...patch } : line)))
  }

  function addInvoiceLine() {
    setInvoiceLines((prev) => [
      ...prev,
      { name: '', sku: '', unit: 'шт', quantity: 1, unit_purchase_price: 0, unit_client_price: 0 },
    ])
  }

  function removeInvoiceLine(idx: number) {
    setInvoiceLines((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)))
  }

  async function handleInvoiceSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErrorMsg(null)
    setStatusMsg(null)
    setSavingInvoice(true)
    try {
      let photoUrl: string | null = null
      if (invoiceFile) {
        photoUrl = await uploadInvoiceOrToolPhoto(invoiceFile, 'invoices', companyId)
      }

      await receiveInvoiceLines({
        companyId,
        lines: invoiceLines,
        targetLocationType: targetLoc,
        targetVehicleId: targetLoc === 'vehicle' ? targetVehId : null,
        targetProjectId: targetLoc === 'project' ? targetProjId : null,
        invoiceNumber,
        supplierName,
        invoicePhotoUrl: photoUrl,
        actorUserId: currentUserId || null,
        actorName: userName,
        notes: invoiceNotes,
      })

      setInvoiceNumber('')
      setSupplierName('')
      setInvoiceFile(null)
      setInvoiceNotes('')
      setInvoiceLines([
        { name: '', sku: '', unit: 'шт', quantity: 1, unit_purchase_price: 0, unit_client_price: 0 },
      ])
      setStatusMsg('Фактуру та позиції оприбутковано на склад')
      await loadAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка оприбуткування фактури')
    } finally {
      setSavingInvoice(false)
    }
  }

  async function handleCreateTool(e: React.FormEvent) {
    e.preventDefault()
    if (!newToolName.trim()) return
    setErrorMsg(null)
    setStatusMsg(null)
    setSavingTool(true)
    try {
      let photoUrl: string | null = null
      if (newToolPhoto) {
        photoUrl = await uploadInvoiceOrToolPhoto(newToolPhoto, 'tools', companyId)
      }
      const resp = profiles.find((p) => p.id === newToolRespId)
      await createToolUnit({
        company_id: companyId,
        name: newToolName,
        serial_code: newToolSerial,
        location_type: newToolLoc,
        vehicle_id: newToolLoc === 'vehicle' ? newToolVehId : null,
        project_id: newToolLoc === 'project' ? newToolProjId : null,
        responsible_user_id: resp?.id || null,
        responsible_name: resp?.full_name || null,
        condition_status: newToolCond,
        photo_url: photoUrl,
      })

      setNewToolName('')
      setNewToolSerial('')
      setNewToolPhoto(null)
      setStatusMsg('Інструмент додано до обліку')
      await loadAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка додавання інструменту')
    } finally {
      setSavingTool(false)
    }
  }

  async function handleMoveTool(e: React.FormEvent) {
    e.preventDefault()
    const tool = tools.find((t) => t.id === selectedToolId)
    if (!tool) return
    setErrorMsg(null)
    setStatusMsg(null)
    setSavingToolMove(true)
    try {
      const resp = profiles.find((p) => p.id === toolRespId)
      await moveToolUnit({
        companyId,
        toolId: tool.id,
        toolName: tool.name,
        fromLocationType: tool.location_type,
        fromVehicleId: tool.vehicle_id,
        fromProjectId: tool.project_id,
        toLocationType: toolToLoc,
        toVehicleId: toolToLoc === 'vehicle' ? toolToVehId : null,
        toProjectId: toolToLoc === 'project' ? toolToProjId : null,
        responsibleUserId: resp?.id || null,
        responsibleName: resp?.full_name || null,
        conditionStatus: toolCond,
        actorUserId: currentUserId || null,
        actorName: userName,
        notes: toolMoveNote,
      })
      setToolMoveNote('')
      setStatusMsg(`Інструмент «${tool.name}» переміщено`)
      await loadAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка переміщення інструменту')
    } finally {
      setSavingToolMove(false)
    }
  }

  async function handleRuleChange(userId: string, patch: Partial<WarehouseAccessRule>) {
    setErrorMsg(null)
    setStatusMsg(null)
    const existing = rules.find((r) => r.user_id === userId) || {
      user_id: userId,
      company_id: companyId,
      can_view_warehouse: true,
      can_view_main: false,
      can_view_vehicles: true,
      can_view_projects: true,
      can_manage_purchases: false,
      price_visibility: 'none' as PriceVisibility,
    }
    const next: WarehouseAccessRule = { ...existing, ...patch, company_id: companyId }
    try {
      await upsertWarehouseAccessRule(next)
      setRules((prev) => {
        const has = prev.some((r) => r.user_id === userId)
        return has ? prev.map((r) => (r.user_id === userId ? next : r)) : [...prev, next]
      })
      setStatusMsg('Права доступу та видимості цін оновлено')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка збереження прав доступу')
    }
  }

  if (!loading && !access.canViewWarehouse) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        Доступ до модуля «Склад» для вашого акаунту обмежено. Зверніться до керівника.
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Склад · Головний · Авто · Об’єкт</h2>
          <p className="text-xs text-slate-500">
            Матеріали та інструмент по 3 рівнях, прихід по фактурі та розмежування цін за ролями
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
          {(
            [
              ['stock', 'Залишки (3 рівні)'],
              ['moves', 'Рух і списання'],
              ...(access.canManagePurchases ? ([['invoice', 'Прихід / Фактура']] as const) : []),
              ['tools', `Інструмент (${visibleTools.length})`],
              ...(access.canManageAccess ? ([['access', 'Доступи й ціни']] as const) : []),
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                tab === key
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-700 hover:bg-white/70'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200">
          <div className="text-2xl font-bold text-slate-900">
            {access.canViewMain ? summary.mainCount : 'Приховано'}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Позицій на Головному складі</div>
        </div>
        <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200">
          <div className="text-2xl font-bold text-slate-900">
            {access.canViewVehicles ? summary.vehCount : 'Приховано'}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Записів на складах в авто</div>
        </div>
        <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200">
          <div className="text-2xl font-bold text-slate-900">
            {access.canViewProjects ? summary.projCount : 'Приховано'}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Записів на складах об’єктів</div>
        </div>
        <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200">
          <div className="text-2xl font-bold text-slate-900">{summary.toolsCount}</div>
          <div className="text-xs text-slate-500 mt-0.5">Одиниць інструменту в обліку</div>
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

      {loading ? (
        <div className="py-10 text-center text-sm text-slate-500">Завантаження складу...</div>
      ) : tab === 'stock' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2.5 items-center">
            <select
              value={locFilter}
              onChange={(e) => setLocFilter(e.target.value as 'all' | WarehouseLocationType)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm"
            >
              <option value="all">Усі доступні рівні</option>
              {access.canViewMain && <option value="main">Головний склад</option>}
              {access.canViewVehicles && <option value="vehicle">Склад в авто</option>}
              {access.canViewProjects && <option value="project">Склад на об’єкті</option>}
            </select>

            {locFilter === 'vehicle' && access.canViewVehicles && (
              <select
                value={vehFilter}
                onChange={(e) => setVehFilter(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm"
              >
                <option value="">Усі авто</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.license_plate})
                  </option>
                ))}
              </select>
            )}

            {locFilter === 'project' && access.canViewProjects && (
              <select
                value={projFilter}
                onChange={(e) => setProjFilter(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm"
              >
                <option value="">Усі об’єкти</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            )}

            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Пошук матеріалу або артикулу..."
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm min-w-[220px]"
            />
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-3 font-semibold">Матеріал / Артикул</th>
                  <th className="py-2.5 px-3 font-semibold">Рівень / Локація</th>
                  <th className="py-2.5 px-3 font-semibold">Залишок</th>
                  {access.priceVisibility !== 'none' && (
                    <th className="py-2.5 px-3 font-semibold">Ціна для клієнта</th>
                  )}
                  {access.priceVisibility === 'all' && (
                    <th className="py-2.5 px-3 font-semibold">Закупівельна (з фактури)</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleStockRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      Позицій на складі поки немає. Оприбуткуйте першу фактуру або додайте позицію.
                    </td>
                  </tr>
                ) : (
                  visibleStockRows.map((row) => {
                    const it = itemMap.get(row.item_id)
                    const isLow =
                      it && Number(row.quantity) <= Number(it.min_stock) && Number(it.min_stock) > 0
                    return (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{it?.name || 'Матеріал'}</div>
                          <div className="text-xs text-slate-500">
                            {it?.sku ? `SKU: ${it.sku} · ` : ''}
                            {it?.category || ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-700">
                          {formatLocation(row.location_type, row.vehicle_id, row.project_id)}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`font-bold ${isLow ? 'text-red-700' : 'text-slate-900'}`}
                          >
                            {Number(row.quantity)} {it?.unit || 'шт'}
                          </span>
                          {isLow && (
                            <span className="ml-2 text-[11px] px-1.5 py-0.5 rounded bg-red-100 text-red-800">
                              Мін. поріг
                            </span>
                          )}
                        </td>
                        {access.priceVisibility !== 'none' && (
                          <td className="py-2.5 px-3 text-slate-800">
                            {Number(it?.client_price || 0).toFixed(2)}
                          </td>
                        )}
                        {access.priceVisibility === 'all' && (
                          <td className="py-2.5 px-3 font-medium text-emerald-800">
                            {Number(it?.purchase_price || 0).toFixed(2)}
                          </td>
                        )}
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'moves' ? (
        <div className="space-y-5">
          <form
            onSubmit={handleMovementSubmit}
            className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5 space-y-4"
          >
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Переміщення між рівнями або списання матеріалу в роботу
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Тип операції</span>
                <select
                  value={moveType}
                  onChange={(e) =>
                    setMoveType(e.target.value as 'transfer' | 'write_off' | 'return')
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="transfer">Переміщення</option>
                  <option value="write_off">Списання в роботу</option>
                  <option value="return">Повернення</option>
                </select>
              </label>

              <label className="block space-y-1 lg:col-span-2">
                <span className="text-xs font-medium text-slate-700">Матеріал *</span>
                <select
                  value={moveItemId}
                  onChange={(e) => setMoveItemId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name} ({it.unit})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Кількість *</span>
                <input
                  type="number"
                  min="0.001"
                  step="any"
                  required
                  value={moveQty}
                  onChange={(e) => setMoveQty(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                <div className="text-xs font-semibold text-slate-700">Звідки беремо</div>
                <select
                  value={fromLoc}
                  onChange={(e) => setFromLoc(e.target.value as WarehouseLocationType)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                >
                  {access.canViewMain && <option value="main">Головний склад</option>}
                  {access.canViewVehicles && <option value="vehicle">Склад в авто</option>}
                  {access.canViewProjects && <option value="project">Склад на об’єкті</option>}
                </select>
                {fromLoc === 'vehicle' && (
                  <select
                    value={fromVehId}
                    onChange={(e) => setFromVehId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.license_plate})
                      </option>
                    ))}
                  </select>
                )}
                {fromLoc === 'project' && (
                  <select
                    value={fromProjId}
                    onChange={(e) => setFromProjId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {moveType !== 'write_off' && (
                <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                  <div className="text-xs font-semibold text-slate-700">Куди передаємо</div>
                  <select
                    value={toLoc}
                    onChange={(e) => setToLoc(e.target.value as WarehouseLocationType)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    {access.canViewMain && <option value="main">Головний склад</option>}
                    {access.canViewVehicles && <option value="vehicle">Склад в авто</option>}
                    {access.canViewProjects && <option value="project">Склад на об’єкті</option>}
                  </select>
                  {toLoc === 'vehicle' && (
                    <select
                      value={toVehId}
                      onChange={(e) => setToVehId(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    >
                      {vehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} ({v.license_plate})
                        </option>
                      ))}
                    </select>
                  )}
                  {toLoc === 'project' && (
                    <select
                      value={toProjId}
                      onChange={(e) => setToProjId(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    >
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
              <label className="block space-y-1 md:col-span-2">
                <span className="text-xs font-medium text-slate-700">Коментар / об’єкт</span>
                <input
                  type="text"
                  value={moveNotes}
                  onChange={(e) => setMoveNotes(e.target.value)}
                  placeholder="Наприклад: монтаж спліт-системи, залишок в бусі..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>

              <button
                type="submit"
                disabled={savingMove || !moveItemId}
                className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {savingMove ? 'Проведення...' : 'Провести операцію'}
              </button>
            </div>
          </form>

          <div className="overflow-x-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-3 font-semibold">Дата</th>
                  <th className="py-2.5 px-3 font-semibold">Тип</th>
                  <th className="py-2.5 px-3 font-semibold">Позиція</th>
                  <th className="py-2.5 px-3 font-semibold">К-сть</th>
                  <th className="py-2.5 px-3 font-semibold">Звідки → Куди</th>
                  <th className="py-2.5 px-3 font-semibold">Хто / Примітка</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Рухів по складу ще немає.
                    </td>
                  </tr>
                ) : (
                  movements.map((m) => {
                    const it = m.item_id ? itemMap.get(m.item_id) : null
                    return (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 whitespace-nowrap text-xs text-slate-500">
                          {new Date(m.created_at).toLocaleString('uk-UA')}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap font-medium">
                          {MOVEMENT_LABELS[m.movement_type] || m.movement_type}
                        </td>
                        <td className="py-2.5 px-3">{it?.name || m.notes || 'Інструмент'}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap font-semibold">
                          {Number(m.quantity)} {it?.unit || 'шт'}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-700">
                          {formatLocation(m.from_location_type, m.from_vehicle_id, m.from_project_id)}
                          {' → '}
                          {formatLocation(m.to_location_type, m.to_vehicle_id, m.to_project_id)}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-600">
                          <div>{m.actor_name || '—'}</div>
                          {m.notes && <div className="text-slate-400">{m.notes}</div>}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'invoice' && access.canManagePurchases ? (
        <form
          onSubmit={handleInvoiceSubmit}
          className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5 space-y-4"
        >
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Оприбуткування фактури / закупівлі
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Номер фактури</span>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Постачальник</span>
              <input
                type="text"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Куди оприбуткувати</span>
              <select
                value={targetLoc}
                onChange={(e) => setTargetLoc(e.target.value as WarehouseLocationType)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {access.canViewMain && <option value="main">Головний склад</option>}
                {access.canViewVehicles && <option value="vehicle">Склад в авто</option>}
                {access.canViewProjects && <option value="project">Склад на об’єкті</option>}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Фото / PDF фактури</span>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                onChange={(e) => setInvoiceFile(e.target.files?.[0] || null)}
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </label>
          </div>

          {targetLoc === 'vehicle' && (
            <select
              value={targetVehId}
              onChange={(e) => setTargetVehId(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.license_plate})
                </option>
              ))}
            </select>
          )}
          {targetLoc === 'project' && (
            <select
              value={targetProjId}
              onChange={(e) => setTargetProjId(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          )}

          <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">Позиції фактури</span>
              <button
                type="button"
                onClick={addInvoiceLine}
                className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium hover:bg-slate-50 cursor-pointer"
              >
                + Додати рядок
              </button>
            </div>

            {invoiceLines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  required
                  value={line.name}
                  onChange={(e) => updateInvoiceLine(idx, { name: e.target.value })}
                  placeholder="Назва *"
                  className="sm:col-span-4 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={line.sku || ''}
                  onChange={(e) => updateInvoiceLine(idx, { sku: e.target.value })}
                  placeholder="SKU"
                  className="sm:col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={line.unit}
                  onChange={(e) => updateInvoiceLine(idx, { unit: e.target.value })}
                  placeholder="Од."
                  className="sm:col-span-1 rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                />
                <input
                  type="number"
                  min="0.001"
                  step="any"
                  value={line.quantity}
                  onChange={(e) =>
                    updateInvoiceLine(idx, { quantity: Number(e.target.value) || 0 })
                  }
                  placeholder="К-сть"
                  className="sm:col-span-1 rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={line.unit_purchase_price}
                  onChange={(e) =>
                    updateInvoiceLine(idx, { unit_purchase_price: Number(e.target.value) || 0 })
                  }
                  placeholder="Закуп"
                  className="sm:col-span-2 rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                />
                <div className="sm:col-span-2 flex items-center gap-1">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={line.unit_client_price || 0}
                    onChange={(e) =>
                      updateInvoiceLine(idx, { unit_client_price: Number(e.target.value) || 0 })
                    }
                    placeholder="Клієнт"
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                  />
                  {invoiceLines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeInvoiceLine(idx)}
                      className="px-2 py-1 text-red-600 font-bold cursor-pointer"
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <label className="block space-y-1 md:col-span-2">
              <span className="text-xs font-medium text-slate-700">Примітка</span>
              <input
                type="text"
                value={invoiceNotes}
                onChange={(e) => setInvoiceNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={savingInvoice}
              className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {savingInvoice ? 'Оприбуткування...' : 'Оприбуткувати фактуру'}
            </button>
          </div>
        </form>
      ) : tab === 'tools' ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <form
              onSubmit={handleCreateTool}
              className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
            >
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Додати інструмент
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={newToolName}
                  onChange={(e) => setNewToolName(e.target.value)}
                  placeholder="Назва інструменту *"
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={newToolSerial}
                  onChange={(e) => setNewToolSerial(e.target.value)}
                  placeholder="Серійний / інвентарний №"
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
                <select
                  value={newToolLoc}
                  onChange={(e) => setNewToolLoc(e.target.value as WarehouseLocationType)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {access.canViewMain && <option value="main">Головний склад</option>}
                  {access.canViewVehicles && <option value="vehicle">Склад в авто</option>}
                  {access.canViewProjects && <option value="project">Склад на об’єкті</option>}
                </select>
                <select
                  value={newToolCond}
                  onChange={(e) => setNewToolCond(e.target.value as ToolCondition)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {Object.entries(CONDITION_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              {newToolLoc === 'vehicle' && (
                <select
                  value={newToolVehId}
                  onChange={(e) => setNewToolVehId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.license_plate})
                    </option>
                  ))}
                </select>
              )}
              {newToolLoc === 'project' && (
                <select
                  value={newToolProjId}
                  onChange={(e) => setNewToolProjId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  value={newToolRespId}
                  onChange={(e) => setNewToolRespId(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Відповідальний (не вказано)</option>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name}
                    </option>
                  ))}
                </select>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp"
                  onChange={(e) => setNewToolPhoto(e.target.files?.[0] || null)}
                  className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={savingTool}
                className="w-full rounded-xl bg-slate-900 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {savingTool ? 'Збереження...' : 'Додати інструмент'}
              </button>
            </form>

            <form
              onSubmit={handleMoveTool}
              className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
            >
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Перемістити / змінити стан інструменту
              </div>
              <select
                value={selectedToolId}
                onChange={(e) => setSelectedToolId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {tools.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} {t.serial_code ? `(${t.serial_code})` : ''}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  value={toolToLoc}
                  onChange={(e) => setToolToLoc(e.target.value as WarehouseLocationType)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {access.canViewMain && <option value="main">Головний склад</option>}
                  {access.canViewVehicles && <option value="vehicle">Склад в авто</option>}
                  {access.canViewProjects && <option value="project">Склад на об’єкті</option>}
                </select>
                <select
                  value={toolCond}
                  onChange={(e) => setToolCond(e.target.value as ToolCondition)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {Object.entries(CONDITION_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              {toolToLoc === 'vehicle' && (
                <select
                  value={toolToVehId}
                  onChange={(e) => setToolToVehId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.license_plate})
                    </option>
                  ))}
                </select>
              )}
              {toolToLoc === 'project' && (
                <select
                  value={toolToProjId}
                  onChange={(e) => setToolToProjId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  value={toolRespId}
                  onChange={(e) => setToolRespId(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Відповідальний</option>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={toolMoveNote}
                  onChange={(e) => setToolMoveNote(e.target.value)}
                  placeholder="Примітка"
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={savingToolMove || !selectedToolId}
                className="w-full rounded-xl bg-slate-900 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {savingToolMove ? 'Переміщення...' : 'Оновити інструмент'}
              </button>
            </form>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-3 font-semibold">Інструмент</th>
                  <th className="py-2.5 px-3 font-semibold">Локація</th>
                  <th className="py-2.5 px-3 font-semibold">Відповідальний</th>
                  <th className="py-2.5 px-3 font-semibold">Стан</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleTools.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      Інструменту в обліку немає.
                    </td>
                  </tr>
                ) : (
                  visibleTools.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-medium text-slate-900">
                        {t.name} {t.serial_code ? `· ${t.serial_code}` : ''}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-700">
                        {formatLocation(t.location_type, t.vehicle_id, t.project_id)}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-700">
                        {t.responsible_name || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-xs">
                        {CONDITION_LABELS[t.condition_status] || t.condition_status}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'access' && access.canManageAccess ? (
        <div className="overflow-x-auto border border-slate-200 rounded-2xl">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-3 font-semibold">Працівник</th>
                <th className="py-2.5 px-3 font-semibold">Склад</th>
                <th className="py-2.5 px-3 font-semibold">Головний</th>
                <th className="py-2.5 px-3 font-semibold">Авто</th>
                <th className="py-2.5 px-3 font-semibold">Об’єкти</th>
                <th className="py-2.5 px-3 font-semibold">Закупки</th>
                <th className="py-2.5 px-3 font-semibold">Ціни</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {profiles.map((p) => {
                const r = rules.find((x) => x.user_id === p.id) || {
                  user_id: p.id,
                  can_view_warehouse: true,
                  can_view_main: false,
                  can_view_vehicles: true,
                  can_view_projects: true,
                  can_manage_purchases: false,
                  price_visibility: 'none' as PriceVisibility,
                }
                return (
                  <tr key={p.id}>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {p.full_name} <span className="text-xs text-slate-400">({p.role})</span>
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="checkbox"
                        checked={r.can_view_warehouse}
                        onChange={(e) =>
                          void handleRuleChange(p.id, { can_view_warehouse: e.target.checked })
                        }
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="checkbox"
                        checked={r.can_view_main}
                        onChange={(e) =>
                          void handleRuleChange(p.id, { can_view_main: e.target.checked })
                        }
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="checkbox"
                        checked={r.can_view_vehicles}
                        onChange={(e) =>
                          void handleRuleChange(p.id, { can_view_vehicles: e.target.checked })
                        }
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="checkbox"
                        checked={r.can_view_projects}
                        onChange={(e) =>
                          void handleRuleChange(p.id, { can_view_projects: e.target.checked })
                        }
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="checkbox"
                        checked={r.can_manage_purchases}
                        onChange={(e) =>
                          void handleRuleChange(p.id, { can_manage_purchases: e.target.checked })
                        }
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        value={r.price_visibility}
                        onChange={(e) =>
                          void handleRuleChange(p.id, {
                            price_visibility: e.target.value as PriceVisibility,
                          })
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                      >
                        <option value="none">Без цін</option>
                        <option value="client_only">Клієнтські</option>
                        <option value="all">Усі (з закупом)</option>
                      </select>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  )
}
