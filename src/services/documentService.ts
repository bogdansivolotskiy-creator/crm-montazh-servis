import { supabase } from '../lib/supabase'
import type { RolePermissions } from '../constants/roles'
import type { CurrencyCode } from './financeService'

export type DocLocaleFormat = 'UA' | 'ES'
export type DocType = 'act' | 'estimate' | 'contract' | 'report' | 'uploaded_file'
export type DocStatus = 'draft' | 'sent' | 'signed' | 'paid'

export interface DocumentLineItem {
  name: string
  unit: string
  quantity: number
  unit_price: number
}

export interface PartyDetails {
  name: string
  taxId: string
  address: string
  phone: string
  iban: string
}

export interface CrmDocumentRow {
  id: string
  company_id?: string | null
  doc_number: string
  doc_type: DocType
  locale_format: DocLocaleFormat
  status: DocStatus
  project_id: string | null
  client_id: string | null
  title: string
  doc_date: string
  currency: CurrencyCode
  vat_rate: number
  subtotal_amount: number
  vat_amount: number
  total_amount: number
  company_details: PartyDetails
  client_details: PartyDetails
  line_items: DocumentLineItem[]
  terms_text: string | null
  file_url: string | null
  file_name: string | null
  created_by_name: string | null
  created_at: string
}

export interface DocumentAccess {
  canViewDocuments: boolean
  canCreateAndEdit: boolean
  canViewMoney: boolean
  canDelete: boolean
}

export function getDocumentAccess(
  role?: string,
  effectivePermissions?: RolePermissions | null
): DocumentAccess {
  const normalizedRole = role || 'technician'

  if (normalizedRole === 'owner') {
    return {
      canViewDocuments: true,
      canCreateAndEdit: true,
      canViewMoney: true,
      canDelete: true,
    }
  }

   const perms = effectivePermissions as Record<string, boolean | undefined> | null | undefined

  const canCreateAndEdit =
    perms?.can_edit_projects ??
    perms?.can_manage_projects ??
    perms?.can_edit_documents ??
    [
      'director',
      'project_manager',
      'sales_manager',
      'accountant',
      'finance_manager',
    ].includes(normalizedRole)


  const canViewMoney =
    effectivePermissions?.can_view_finances ??
    ['director', 'accountant', 'finance_manager', 'sales_manager'].includes(normalizedRole)

  const canDelete =
    (effectivePermissions?.can_delete_records ?? false) &&
    !(effectivePermissions?.requires_owner_finance_approval ?? false)

  return {
    canViewDocuments: true,
    canCreateAndEdit,
    canViewMoney,
    canDelete,
  }
}

export const LOCALE_TEMPLATES: Record<
  DocLocaleFormat,
  {
    badge: string
    defaultCurrency: CurrencyCode
    defaultVat: number
    docTypeLabels: Record<DocType, string>
    defaultCompany: PartyDetails
    defaultTerms: Record<Exclude<DocType, 'uploaded_file'>, string>
    printLabels: {
      executor: string
      client: string
      taxIdLabel: string
      addressLabel: string
      ibanLabel: string
      colNo: string
      colName: string
      colUnit: string
      colQty: string
      colPrice: string
      colSum: string
      baseLabel: string
      vatLabel: string
      totalLabel: string
      signExecutor: string
      signClient: string
    }
  }
> = {
  ES: {
    badge: 'España (ES · NIF/CIF · IVA)',
    defaultCurrency: 'EUR',
    defaultVat: 21,
    docTypeLabels: {
      act: 'Parte de Trabajo / Acta de Entrega',
      estimate: 'Presupuesto',
      contract: 'Contrato de Ejecución de Obra / Servicio',
      report: 'Informe Técnico de Obra',
      uploaded_file: 'Archivo adjunto (PDF / Escaneo)',
    },
    defaultCompany: {
      name: 'CRM · Montaje y Servicio SL / Autónomo',
      taxId: 'B00000000',
      address: 'Lloret de Mar, Girona, España',
      phone: '+34 600 000 000',
      iban: 'ES00 0000 0000 0000 0000 0000',
    },
    defaultTerms: {
      act: 'El Cliente declara haber recibido los trabajos y materiales detallados en el presente Parte de Trabajo en perfecto estado de funcionamiento y conformidad.',
      estimate:
        'Validez del presupuesto: 15 días naturales. Forma de pago: 50% a la aceptación del presupuesto y 50% a la finalización de los trabajos.',
      contract:
        'El Contratista se compromete a ejecutar los trabajos descritos según normativa vigente en España, con garantía legal sobre la instalación realizada.',
      report: 'Resumen técnico de materiales instalados y trabajos ejecutados en la obra indicada.',
    },
    printLabels: {
      executor: 'EMPRESA / INSTALADOR',
      client: 'CLIENTE / TITULAR',
      taxIdLabel: 'NIF / CIF / NIE',
      addressLabel: 'Dirección',
      ibanLabel: 'IBAN',
      colNo: 'Nº',
      colName: 'Concepto / Material / Trabajo',
      colUnit: 'Ud.',
      colQty: 'Cant.',
      colPrice: 'Precio Ud.',
      colSum: 'Importe',
      baseLabel: 'Base Imponible',
      vatLabel: 'IVA',
      totalLabel: 'TOTAL CON IVA',
      signExecutor: 'Firma y sello Empresa',
      signClient: 'Conforme Cliente (Nombre, DNI/NIE y firma)',
    },
  },
  UA: {
    badge: 'Україна (UA · ФОП/ТОВ · ЄДРПОУ)',
    defaultCurrency: 'UAH',
    defaultVat: 0,
    docTypeLabels: {
      act: 'Акт виконаних робіт (наданих послуг)',
      estimate: 'Кошторис / Специфікація робіт і матеріалів',
      contract: 'Договір підряду на монтажні та сервісні роботи',
      report: 'Зведений технічний звіт по об’єкту',
      uploaded_file: 'Завантажений файл (PDF / Скан / Креслення)',
    },
    defaultCompany: {
      name: 'ФОП / ТОВ «Монтаж та Сервіс»',
      taxId: '0000000000',
      address: 'Україна',
      phone: '+380 00 000 00 00',
      iban: 'UA000000000000000000000000000',
    },
    defaultTerms: {
      act: 'Вищеперелічені роботи виконані повністю і в строк. Замовник претензій по об’єму, якості та строкам виконання робіт не має.',
      estimate:
        'Кошторис дійсний протягом 14 календарних днів. Передоплата на матеріали — 50%, остаточний розрахунок — по факту підписання Акта.',
      contract:
        'Виконавець зобов’язується виконати монтажні/сервісні роботи відповідно до технічних норм, а Замовник — прийняти та оплатити їх на умовах цього Договору.',
      report: 'Зведений перелік використаних матеріалів та виконаних етапів робіт по об’єкту.',
    },
    printLabels: {
      executor: 'ВИКОНАВЕЦЬ',
      client: 'ЗАМОВНИК',
      taxIdLabel: 'ЄДРПОУ / ІПН',
      addressLabel: 'Адреса',
      ibanLabel: 'IBAN',
      colNo: '№',
      colName: 'Найменування робіт / матеріалів',
      colUnit: 'Од.',
      colQty: 'К-сть',
      colPrice: 'Ціна без ПДВ',
      colSum: 'Сума',
      baseLabel: 'Разом без ПДВ',
      vatLabel: 'ПДВ',
      totalLabel: 'ВСЬОГО ДО СПЛАТИ',
      signExecutor: 'Від Виконавця (підпис, печатка)',
      signClient: 'Від Замовника (ПІБ, підпис)',
    },
  },
}

export async function fetchDocumentsBundle(companyId?: string | null): Promise<{
  documents: CrmDocumentRow[]
  projects: Array<{ id: string; title: string; kind: string; client_id?: string | null }>
  clients: Array<{ id: string; name: string; phone: string; address: string; tax_id: string }>
}> {
  let docsQuery = supabase
    .from('crm_documents')
    .select('*')
    .order('doc_date', { ascending: false })
    .order('created_at', { ascending: false })

  let projQuery = supabase
    .from('projects')
    .select('id, title, kind, client_id')
    .is('deleted_at', null)
    .order('created_at', { ascending: false })

  let clientsQuery = supabase.from('clients').select('*').order('created_at', { ascending: false })

  if (companyId) {
    docsQuery = docsQuery.eq('company_id', companyId)
    projQuery = projQuery.eq('company_id', companyId)
    clientsQuery = clientsQuery.eq('company_id', companyId)
  }

  const [docsRes, projRes, clientsRes] = await Promise.all([docsQuery, projQuery, clientsQuery])

  if (docsRes.error) throw new Error(docsRes.error.message)
  if (projRes.error) throw new Error(projRes.error.message)
  if (clientsRes.error) throw new Error(clientsRes.error.message)

  const projects = (projRes.data || []).map((p) => ({
    id: String(p.id),
    title: String(p.title || 'Об’єкт'),
    kind: p.kind === 'quick_request' ? 'Швидка заявка' : 'Великий монтаж',
    client_id: p.client_id ? String(p.client_id) : null,
  }))

  const clients = (clientsRes.data || []).map((c: Record<string, unknown>) => ({
    id: String(c.id),
    name: String(c.name || c.full_name || c.company_name || 'Клієнт'),
    phone: String(c.phone || ''),
    address: String(c.address || c.city || ''),
    tax_id: String(c.tax_id || c.nif || c.edrpou || ''),
  }))

  return {
    documents: (docsRes.data || []) as CrmDocumentRow[],
    projects,
    clients,
  }
}

export async function fetchProjectMaterialsForDoc(projectId: string): Promise<DocumentLineItem[]> {
  if (!projectId) return []

  const [movRes, itemsRes] = await Promise.all([
    supabase
      .from('warehouse_movements')
      .select('item_id, quantity, unit_client_price')
      .eq('movement_type', 'write_off')
      .eq('from_project_id', projectId),
    supabase.from('warehouse_items').select('id, name, unit, client_price'),
  ])

  if (movRes.error) throw new Error(movRes.error.message)
  if (itemsRes.error) throw new Error(itemsRes.error.message)

  const itemMap = new Map<string, { name: string; unit: string; client_price: number }>()
  for (const it of itemsRes.data || []) {
    itemMap.set(String(it.id), {
      name: String(it.name || 'Матеріал'),
      unit: String(it.unit || 'шт'),
      client_price: Number(it.client_price || 0),
    })
  }

  const aggregated = new Map<string, DocumentLineItem>()
  for (const m of movRes.data || []) {
    const id = String(m.item_id || '')
    const info = itemMap.get(id)
    if (!info) continue
    const qty = Number(m.quantity || 0)
    const price = Number(m.unit_client_price ?? info.client_price ?? 0)
    const existing = aggregated.get(id)
    if (existing) {
      existing.quantity = Number((existing.quantity + qty).toFixed(3))
    } else {
      aggregated.set(id, {
        name: info.name,
        unit: info.unit,
        quantity: qty,
        unit_price: price,
      })
    }
  }

  return Array.from(aggregated.values())
}

export async function uploadDocumentFile(
  file: File,
  companyId?: string | null
): Promise<{ path: string; url: string }> {
  const ext = file.name.split('.').pop()?.toLowerCase() || 'pdf'
  const prefix = companyId ? `${companyId}/` : ''
  const path = `${prefix}files/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`

  const { error } = await supabase.storage
    .from('crm-documents')
    .upload(path, file, { upsert: false })
  if (error) throw new Error(`Помилка завантаження файлу: ${error.message}`)

  const signed = await supabase.storage.from('crm-documents').createSignedUrl(path, 60 * 60)
  if (!signed.error && signed.data?.signedUrl) {
    return { path, url: signed.data.signedUrl }
  }

  const { data } = supabase.storage.from('crm-documents').getPublicUrl(path)
  return { path, url: data.publicUrl }
}

export async function createCrmDocument(input: {
  company_id?: string | null
  doc_number: string
  doc_type: DocType
  locale_format: DocLocaleFormat
  status: DocStatus
  project_id?: string | null
  client_id?: string | null
  title: string
  doc_date: string
  currency: CurrencyCode
  vat_rate: number
  company_details: PartyDetails
  client_details: PartyDetails
  line_items: DocumentLineItem[]
  terms_text?: string
  file_url?: string | null
  file_name?: string | null
  created_by?: string | null
  created_by_name?: string | null
}): Promise<CrmDocumentRow> {
  const subtotal = Number(
    input.line_items
      .reduce((acc, l) => acc + Number(l.quantity || 0) * Number(l.unit_price || 0), 0)
      .toFixed(2)
  )
  const vatRate = Number(input.vat_rate) || 0
  const vatAmount = Number(((subtotal * vatRate) / 100).toFixed(2))
  const totalAmount = Number((subtotal + vatAmount).toFixed(2))

  const payload: Record<string, unknown> = {
    doc_number: input.doc_number.trim(),
    doc_type: input.doc_type,
    locale_format: input.locale_format,
    status: input.status,
    project_id: input.project_id || null,
    client_id: input.client_id || null,
    title: input.title.trim(),
    doc_date: input.doc_date,
    currency: input.currency,
    vat_rate: vatRate,
    subtotal_amount: subtotal,
    vat_amount: vatAmount,
    total_amount: totalAmount,
    company_details: input.company_details,
    client_details: input.client_details,
    line_items: input.line_items,
    terms_text: input.terms_text?.trim() || null,
    file_url: input.file_url || null,
    file_name: input.file_name || null,
    created_by: input.created_by || null,
    created_by_name: input.created_by_name || null,
  }
  if (input.company_id) payload.company_id = input.company_id

  const { data, error } = await supabase
    .from('crm_documents')
    .insert(payload)
    .select('*')
    .single()

  if (error) throw new Error(error.message)
  return data as CrmDocumentRow
}

export async function updateCrmDocumentStatus(id: string, status: DocStatus): Promise<void> {
  const { error } = await supabase
    .from('crm_documents')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw new Error(error.message)
}

export async function deleteCrmDocument(id: string): Promise<void> {
  const { error } = await supabase.from('crm_documents').delete().eq('id', id)
  if (error) throw new Error(error.message)
}
