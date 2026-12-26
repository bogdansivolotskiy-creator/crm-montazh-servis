import { supabase } from '../lib/supabase'

export type WarehouseLocationType = 'main' | 'vehicle' | 'project'
export type WarehouseItemType = 'material' | 'tool'
export type PriceVisibility = 'none' | 'client_only' | 'all'
export type MovementType = 'purchase' | 'transfer' | 'write_off' | 'return'
export type ToolCondition = 'ok' | 'in_repair' | 'written_off'

export interface WarehouseAccessRule {
  user_id: string
  company_id?: string | null
  can_view_warehouse: boolean
  can_view_main: boolean
  can_view_vehicles: boolean
  can_view_projects: boolean
  can_manage_purchases: boolean
  price_visibility: PriceVisibility
}

export interface WarehouseItem {
  id: string
  company_id?: string | null
  sku: string | null
  name: string
  category: string
  item_type: WarehouseItemType
  unit: string
  purchase_price: number
  client_price: number
  min_stock: number
  notes: string | null
}

export interface WarehouseStockRow {
  id: string
  company_id?: string | null
  item_id: string
  location_type: WarehouseLocationType
  vehicle_id: string | null
  project_id: string | null
  quantity: number
}

export interface WarehouseToolRow {
  id: string
  company_id?: string | null
  item_id: string | null
  name: string
  serial_code: string | null
  location_type: WarehouseLocationType
  vehicle_id: string | null
  project_id: string | null
  responsible_user_id: string | null
  responsible_name: string | null
  condition_status: ToolCondition
  photo_url: string | null
  notes: string | null
}

export interface ParsedInvoiceLine {
  name: string
  sku?: string
  unit: string
  quantity: number
  unit_purchase_price: number
  unit_client_price?: number
}

export interface WarehouseMovementRow {
  id: string
  company_id?: string | null
  movement_type: MovementType
  item_id: string | null
  tool_id: string | null
  quantity: number
  unit_purchase_price: number | null
  unit_client_price: number | null
  from_location_type: WarehouseLocationType | null
  from_vehicle_id: string | null
  from_project_id: string | null
  to_location_type: WarehouseLocationType | null
  to_vehicle_id: string | null
  to_project_id: string | null
  invoice_number: string | null
  supplier_name: string | null
  invoice_photo_url: string | null
  parsed_items: ParsedInvoiceLine[] | null
  actor_user_id: string | null
  actor_name: string | null
  notes: string | null
  created_at: string
}

export function getEffectiveAccess(
  role: string | undefined,
  rule?: WarehouseAccessRule | null
): {
  canViewWarehouse: boolean
  canViewMain: boolean
  canViewVehicles: boolean
  canViewProjects: boolean
  canManagePurchases: boolean
  canManageAccess: boolean
  priceVisibility: PriceVisibility
} {
  const normalizedRole = role || 'technician'

  if (normalizedRole === 'owner') {
    return {
      canViewWarehouse: true,
      canViewMain: true,
      canViewVehicles: true,
      canViewProjects: true,
      canManagePurchases: true,
      canManageAccess: true,
      priceVisibility: 'all',
    }
  }

  if (rule) {
    return {
      canViewWarehouse: Boolean(rule.can_view_warehouse),
      canViewMain: Boolean(rule.can_view_main),
      canViewVehicles: rule.can_view_vehicles ?? true,
      canViewProjects: rule.can_view_projects ?? true,
      canManagePurchases: Boolean(rule.can_manage_purchases),
      canManageAccess: normalizedRole === 'manager' || normalizedRole === 'director',
      priceVisibility: rule.price_visibility || 'none',
    }
  }

  if (normalizedRole === 'manager' || normalizedRole === 'director') {
    return {
      canViewWarehouse: true,
      canViewMain: true,
      canViewVehicles: true,
      canViewProjects: true,
      canManagePurchases: true,
      canManageAccess: true,
      priceVisibility: 'client_only',
    }
  }

  return {
    canViewWarehouse: true,
    canViewMain: false,
    canViewVehicles: true,
    canViewProjects: true,
    canManagePurchases: false,
    canManageAccess: false,
    priceVisibility: 'none',
  }
}

export async function fetchWarehouseAccessRules(
  companyId?: string | null
): Promise<WarehouseAccessRule[]> {
  let query = supabase
    .from('warehouse_access_rules')
    .select(
      'user_id, can_view_warehouse, can_view_main, can_view_vehicles, can_view_projects, can_manage_purchases, price_visibility'
    )
  if (companyId) query = query.eq('company_id', companyId)

  const { data, error } = await query
  if (error) throw new Error(error.message)
  return (data || []) as WarehouseAccessRule[]
}

export async function upsertWarehouseAccessRule(rule: WarehouseAccessRule): Promise<void> {
  const payload: Record<string, unknown> = {
    ...rule,
    updated_at: new Date().toISOString(),
  }
  if (!rule.company_id) delete payload.company_id

  const { error } = await supabase
    .from('warehouse_access_rules')
    .upsert(payload, { onConflict: 'user_id' })
  if (error) throw new Error(error.message)
}

export async function fetchWarehouseData(companyId?: string | null): Promise<{
  items: WarehouseItem[]
  stock: WarehouseStockRow[]
  tools: WarehouseToolRow[]
  movements: WarehouseMovementRow[]
}> {
  let itemsQuery = supabase.from('warehouse_items').select('*').order('name')
  let stockQuery = supabase.from('warehouse_stock').select('*')
  let toolsQuery = supabase.from('warehouse_tools').select('*').order('name')
  let movQuery = supabase
    .from('warehouse_movements')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100)

  if (companyId) {
    itemsQuery = itemsQuery.eq('company_id', companyId)
    stockQuery = stockQuery.eq('company_id', companyId)
    toolsQuery = toolsQuery.eq('company_id', companyId)
    movQuery = movQuery.eq('company_id', companyId)
  }

  const [itemsRes, stockRes, toolsRes, movRes] = await Promise.all([
    itemsQuery,
    stockQuery,
    toolsQuery,
    movQuery,
  ])

  if (itemsRes.error) throw new Error(itemsRes.error.message)
  if (stockRes.error) throw new Error(stockRes.error.message)
  if (toolsRes.error) throw new Error(toolsRes.error.message)
  if (movRes.error) throw new Error(movRes.error.message)

  return {
    items: (itemsRes.data || []) as WarehouseItem[],
    stock: (stockRes.data || []) as WarehouseStockRow[],
    tools: (toolsRes.data || []) as WarehouseToolRow[],
    movements: (movRes.data || []) as WarehouseMovementRow[],
  }
}

export async function uploadInvoiceOrToolPhoto(
  file: File,
  folder: 'invoices' | 'tools',
  companyId?: string | null
): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
  const prefix = companyId ? `${companyId}/` : ''
  const path = `${prefix}${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`
  const { error } = await supabase.storage
    .from('warehouse-invoices')
    .upload(path, file, { upsert: false })
  if (error) throw new Error(`Помилка завантаження файлу: ${error.message}`)

  const signed = await supabase.storage.from('warehouse-invoices').createSignedUrl(path, 60 * 60)
  if (!signed.error && signed.data?.signedUrl) {
    return signed.data.signedUrl
  }

  const { data } = supabase.storage.from('warehouse-invoices').getPublicUrl(path)
  return data.publicUrl
}

async function adjustStockQuantity(params: {
  itemId: string
  locationType: WarehouseLocationType
  vehicleId?: string | null
  projectId?: string | null
  companyId?: string | null
  delta: number
  allowNegative?: boolean
}): Promise<void> {
  const {
    itemId,
    locationType,
    vehicleId = null,
    projectId = null,
    companyId = null,
    delta,
    allowNegative = false,
  } = params

  let query = supabase
    .from('warehouse_stock')
    .select('id, quantity')
    .eq('item_id', itemId)
    .eq('location_type', locationType)

  if (locationType === 'vehicle') {
    if (!vehicleId) throw new Error('Не вказано авто для локації «Склад в авто»')
    query = query.eq('vehicle_id', vehicleId).is('project_id', null)
  } else if (locationType === 'project') {
    if (!projectId) throw new Error('Не вказано об’єкт для локації «Склад на об’єкті»')
    query = query.eq('project_id', projectId).is('vehicle_id', null)
  } else {
    query = query.is('vehicle_id', null).is('project_id', null)
  }

  if (companyId) query = query.eq('company_id', companyId)

  const { data: rows, error: selErr } = await query
  if (selErr) throw new Error(selErr.message)

  const existing = rows?.[0]
  const currentQty = Number(existing?.quantity || 0)
  const nextQty = Number((currentQty + delta).toFixed(3))

  if (!allowNegative && nextQty < 0) {
    throw new Error(
      `Недостатньо залишку на обраній локації (є ${currentQty}, потрібно ${Math.abs(delta)})`
    )
  }

  if (existing?.id) {
    const { error: updErr } = await supabase
      .from('warehouse_stock')
      .update({ quantity: nextQty, updated_at: new Date().toISOString() })
      .eq('id', existing.id)
    if (updErr) throw new Error(updErr.message)
  } else {
    const payload: Record<string, unknown> = {
      item_id: itemId,
      location_type: locationType,
      vehicle_id: locationType === 'vehicle' ? vehicleId : null,
      project_id: locationType === 'project' ? projectId : null,
      quantity: nextQty,
    }
    if (companyId) payload.company_id = companyId

    const { error: insErr } = await supabase.from('warehouse_stock').insert(payload)
    if (insErr) throw new Error(insErr.message)
  }
}

export async function createOrUpdateCatalogItem(input: {
  id?: string
  company_id?: string | null
  sku?: string | null
  name: string
  category: string
  item_type: WarehouseItemType
  unit: string
  purchase_price: number
  client_price: number
  min_stock: number
  notes?: string | null
}): Promise<WarehouseItem> {
  const payload: Record<string, unknown> = {
    sku: input.sku?.trim() || null,
    name: input.name.trim(),
    category: input.category.trim() || 'general',
    item_type: input.item_type,
    unit: input.unit.trim() || 'шт',
    purchase_price: Number(input.purchase_price) || 0,
    client_price: Number(input.client_price) || 0,
    min_stock: Number(input.min_stock) || 0,
    notes: input.notes?.trim() || null,
  }
  if (input.company_id) payload.company_id = input.company_id

  if (input.id) {
    const { data, error } = await supabase
      .from('warehouse_items')
      .update(payload)
      .eq('id', input.id)
      .select('*')
      .single()
    if (error) throw new Error(error.message)
    return data as WarehouseItem
  }

  const { data, error } = await supabase
    .from('warehouse_items')
    .insert(payload)
    .select('*')
    .single()
  if (error) throw new Error(error.message)
  return data as WarehouseItem
}

export async function receiveInvoiceLines(params: {
  companyId?: string | null
  lines: ParsedInvoiceLine[]
  targetLocationType: WarehouseLocationType
  targetVehicleId?: string | null
  targetProjectId?: string | null
  invoiceNumber?: string
  supplierName?: string
  invoicePhotoUrl?: string | null
  actorUserId?: string | null
  actorName?: string | null
  notes?: string
}): Promise<void> {
  const {
    companyId = null,
    lines,
    targetLocationType,
    targetVehicleId = null,
    targetProjectId = null,
    invoiceNumber = '',
    supplierName = '',
    invoicePhotoUrl = null,
    actorUserId = null,
    actorName = null,
    notes = '',
  } = params

  const validLines = lines.filter((l) => l.name.trim() && Number(l.quantity) > 0)
  if (validLines.length === 0) {
    throw new Error('Додайте хоча б одну позицію з кількістю більше 0')
  }

  let itemsQuery = supabase
    .from('warehouse_items')
    .select('id, name, sku, purchase_price, client_price')
  if (companyId) itemsQuery = itemsQuery.eq('company_id', companyId)

  const { data: existingItems, error: itemsErr } = await itemsQuery
  if (itemsErr) throw new Error(itemsErr.message)

  for (const line of validLines) {
    const cleanName = line.name.trim()
    const cleanSku = line.sku?.trim().toLowerCase() || ''
    const matched = (existingItems || []).find(
      (it) =>
        (cleanSku && String(it.sku || '').toLowerCase() === cleanSku) ||
        String(it.name || '').trim().toLowerCase() === cleanName.toLowerCase()
    )

    let itemId = matched?.id as string | undefined
    const unitPurchase = Number(line.unit_purchase_price) || 0
    const unitClient =
      line.unit_client_price !== undefined && line.unit_client_price > 0
        ? Number(line.unit_client_price)
        : Number((unitPurchase * 1.3).toFixed(2))

    if (!itemId) {
      const created = await createOrUpdateCatalogItem({
        company_id: companyId,
        sku: line.sku || null,
        name: cleanName,
        category: 'фактура',
        item_type: 'material',
        unit: line.unit || 'шт',
        purchase_price: unitPurchase,
        client_price: unitClient,
        min_stock: 0,
      })
      itemId = created.id
    } else if (unitPurchase > 0) {
      const { error: updItemErr } = await supabase
        .from('warehouse_items')
        .update({ purchase_price: unitPurchase })
        .eq('id', itemId)
      if (updItemErr) throw new Error(updItemErr.message)
    }

    await adjustStockQuantity({
      itemId,
      locationType: targetLocationType,
      vehicleId: targetVehicleId,
      projectId: targetProjectId,
      companyId,
      delta: Number(line.quantity),
      allowNegative: false,
    })

    const movPayload: Record<string, unknown> = {
      movement_type: 'purchase',
      item_id: itemId,
      quantity: Number(line.quantity),
      unit_purchase_price: unitPurchase,
      unit_client_price: unitClient,
      to_location_type: targetLocationType,
      to_vehicle_id: targetLocationType === 'vehicle' ? targetVehicleId : null,
      to_project_id: targetLocationType === 'project' ? targetProjectId : null,
      invoice_number: invoiceNumber.trim() || null,
      supplier_name: supplierName.trim() || null,
      invoice_photo_url: invoicePhotoUrl,
      parsed_items: validLines,
      actor_user_id: actorUserId,
      actor_name: actorName,
      notes: notes.trim() || null,
    }
    if (companyId) movPayload.company_id = companyId

    const { error: movErr } = await supabase.from('warehouse_movements').insert(movPayload)
    if (movErr) throw new Error(movErr.message)
  }
}

export async function moveOrWriteOffMaterial(params: {
  companyId?: string | null
  movementType: 'transfer' | 'write_off' | 'return'
  itemId: string
  quantity: number
  fromLocationType: WarehouseLocationType
  fromVehicleId?: string | null
  fromProjectId?: string | null
  toLocationType?: WarehouseLocationType | null
  toVehicleId?: string | null
  toProjectId?: string | null
  actorUserId?: string | null
  actorName?: string | null
  notes?: string
}): Promise<void> {
  const qty = Number(params.quantity) || 0
  if (!params.itemId || qty <= 0) {
    throw new Error('Оберіть матеріал та вкажіть коректну кількість')
  }

  await adjustStockQuantity({
    itemId: params.itemId,
    locationType: params.fromLocationType,
    vehicleId: params.fromVehicleId || null,
    projectId: params.fromProjectId || null,
    companyId: params.companyId || null,
    delta: -qty,
  })

  if (params.movementType !== 'write_off' && params.toLocationType) {
    await adjustStockQuantity({
      itemId: params.itemId,
      locationType: params.toLocationType,
      vehicleId: params.toVehicleId || null,
      projectId: params.toProjectId || null,
      companyId: params.companyId || null,
      delta: qty,
      allowNegative: false,
    })
  }

  let unitClientPrice: number | null = null
  if (params.movementType === 'write_off') {
    const { data: itemRow } = await supabase
      .from('warehouse_items')
      .select('client_price')
      .eq('id', params.itemId)
      .maybeSingle()
    if (itemRow?.client_price !== undefined && itemRow?.client_price !== null) {
      unitClientPrice = Number(itemRow.client_price)
    }
  }

  const payload: Record<string, unknown> = {
    movement_type: params.movementType,
    item_id: params.itemId,
    quantity: qty,
    unit_client_price: unitClientPrice,
    from_location_type: params.fromLocationType,
    from_vehicle_id: params.fromLocationType === 'vehicle' ? params.fromVehicleId || null : null,
    from_project_id: params.fromLocationType === 'project' ? params.fromProjectId || null : null,
    to_location_type: params.movementType === 'write_off' ? null : params.toLocationType || null,
    to_vehicle_id:
      params.movementType !== 'write_off' && params.toLocationType === 'vehicle'
        ? params.toVehicleId || null
        : null,
    to_project_id:
      params.movementType !== 'write_off' && params.toLocationType === 'project'
        ? params.toProjectId || null
        : null,
    actor_user_id: params.actorUserId || null,
    actor_name: params.actorName || null,
    notes: params.notes?.trim() || null,
  }
  if (params.companyId) payload.company_id = params.companyId

  const { error } = await supabase.from('warehouse_movements').insert(payload)
  if (error) throw new Error(error.message)
}

export async function createToolUnit(input: {
  company_id?: string | null
  item_id?: string | null
  name: string
  serial_code?: string | null
  location_type: WarehouseLocationType
  vehicle_id?: string | null
  project_id?: string | null
  responsible_user_id?: string | null
  responsible_name?: string | null
  condition_status: ToolCondition
  photo_url?: string | null
  notes?: string | null
}): Promise<void> {
  const payload: Record<string, unknown> = {
    item_id: input.item_id || null,
    name: input.name.trim(),
    serial_code: input.serial_code?.trim() || null,
    location_type: input.location_type,
    vehicle_id: input.location_type === 'vehicle' ? input.vehicle_id || null : null,
    project_id: input.location_type === 'project' ? input.project_id || null : null,
    responsible_user_id: input.responsible_user_id || null,
    responsible_name: input.responsible_name || null,
    condition_status: input.condition_status,
    photo_url: input.photo_url || null,
    notes: input.notes?.trim() || null,
  }
  if (input.company_id) payload.company_id = input.company_id

  const { error } = await supabase.from('warehouse_tools').insert(payload)
  if (error) throw new Error(error.message)
}

export async function moveToolUnit(params: {
  companyId?: string | null
  toolId: string
  toolName: string
  fromLocationType: WarehouseLocationType
  fromVehicleId?: string | null
  fromProjectId?: string | null
  toLocationType: WarehouseLocationType
  toVehicleId?: string | null
  toProjectId?: string | null
  responsibleUserId?: string | null
  responsibleName?: string | null
  conditionStatus: ToolCondition
  actorUserId?: string | null
  actorName?: string | null
  notes?: string
}): Promise<void> {
  const { error: updErr } = await supabase
    .from('warehouse_tools')
    .update({
      location_type: params.toLocationType,
      vehicle_id: params.toLocationType === 'vehicle' ? params.toVehicleId || null : null,
      project_id: params.toLocationType === 'project' ? params.toProjectId || null : null,
      responsible_user_id: params.responsibleUserId || null,
      responsible_name: params.responsibleName || null,
      condition_status: params.conditionStatus,
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.toolId)

  if (updErr) throw new Error(updErr.message)

  const payload: Record<string, unknown> = {
    movement_type: 'transfer',
    tool_id: params.toolId,
    quantity: 1,
    from_location_type: params.fromLocationType,
    from_vehicle_id: params.fromLocationType === 'vehicle' ? params.fromVehicleId || null : null,
    from_project_id: params.fromLocationType === 'project' ? params.fromProjectId || null : null,
    to_location_type: params.toLocationType,
    to_vehicle_id: params.toLocationType === 'vehicle' ? params.toVehicleId || null : null,
    to_project_id: params.toLocationType === 'project' ? params.toProjectId || null : null,
    actor_user_id: params.actorUserId || null,
    actor_name: params.actorName || null,
    notes: params.notes?.trim() || `Інструмент: ${params.toolName}`,
  }
  if (params.companyId) payload.company_id = params.companyId

  const { error: movErr } = await supabase.from('warehouse_movements').insert(payload)
  if (movErr) throw new Error(movErr.message)
}
