import { supabase } from '../lib/supabase'

export type CurrencyCode = 'EUR' | 'USD' | 'UAH'
export type FinanceTxType = 'income' | 'project_expense' | 'overhead_expense'
export type PaymentStage = 'advance' | 'stage' | 'final' | 'full'
export type PaymentMethod = 'bank' | 'cash' | 'card'

export const CURRENCY_META: Record<
  CurrencyCode,
  { symbol: string; label: string; rateToEur: number }
> = {
  EUR: { symbol: '€', label: 'EUR (€)', rateToEur: 1 },
  USD: { symbol: '$', label: 'USD ($)', rateToEur: 0.92 },
  UAH: { symbol: '₴', label: 'UAH (₴)', rateToEur: 0.022 },
}

export function normalizeCurrency(value?: string | null): CurrencyCode {
  if (value === 'USD' || value === 'UAH' || value === 'EUR') return value
  return 'EUR'
}

export function formatMoney(amount: number, currency: CurrencyCode = 'EUR'): string {
  const safeCurrency = normalizeCurrency(currency)
  const sym = CURRENCY_META[safeCurrency]?.symbol || '€'
  const safeAmount = Number.isFinite(Number(amount)) ? Number(amount) : 0
  const val = safeAmount.toLocaleString('uk-UA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return `${val} ${sym}`
}

export function convertCurrency(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode
): number {
  const safeAmount = Number.isFinite(Number(amount)) ? Number(amount) : 0
  const fromCode = normalizeCurrency(from)
  const toCode = normalizeCurrency(to)
  if (fromCode === toCode) return safeAmount
  const inEur = safeAmount * (CURRENCY_META[fromCode]?.rateToEur ?? 1)
  return inEur / (CURRENCY_META[toCode]?.rateToEur ?? 1)
}

export interface FinanceAccess {
  canViewFinance: boolean
  canViewMarginsAndOverhead: boolean
  canEditTransactions: boolean
}

export function getFinanceAccess(role?: string): FinanceAccess {
  const normalized = (role || 'technician').toLowerCase()

  if (normalized === 'owner') {
    return {
      canViewFinance: true,
      canViewMarginsAndOverhead: true,
      canEditTransactions: true,
    }
  }
  if (normalized === 'director' || normalized === 'finance_manager' || normalized === 'accountant') {
    return {
      canViewFinance: true,
      canViewMarginsAndOverhead: true,
      canEditTransactions: normalized !== 'accountant',
    }
  }
  if (normalized === 'manager' || normalized === 'project_manager') {
    return {
      canViewFinance: true,
      canViewMarginsAndOverhead: false,
      canEditTransactions: true,
    }
  }
  return {
    canViewFinance: false,
    canViewMarginsAndOverhead: false,
    canEditTransactions: false,
  }
}

export interface ProjectBudgetRow {
  project_id: string
  company_id?: string | null
  contract_amount: number
  estimated_materials: number
  estimated_labor: number
  currency: CurrencyCode
  notes: string | null
}

export interface FinanceTxRow {
  id: string
  company_id?: string | null
  tx_type: FinanceTxType
  category: string
  payment_stage: PaymentStage
  project_id: string | null
  amount: number
  currency: CurrencyCode
  tx_date: string
  payment_method: PaymentMethod
  counterparty: string | null
  notes: string | null
  created_by_name: string | null
  created_at: string
}

export interface ProjectAutoCost {
  projectId: string
  materialsPurchaseCost: number
  materialsClientRevenue: number
  laborCost: number
  laborHours: number
}

export interface ProjectSummaryRow {
  projectId: string
  projectTitle: string
  projectType: string
  contractAmount: number
  clientPaid: number
  clientDebt: number
  materialsClientRevenue: number
  materialsPurchaseCost: number
  laborCost: number
  laborHours: number
  directExpenses: number
  totalProjectRevenue: number
  totalProjectCost: number
  projectBalance: number
  grossProfit: number
  marginPercent: number
}

export async function fetchFinanceBundle(
  displayCurrency: CurrencyCode,
  companyId?: string | null
): Promise<{
  budgets: ProjectBudgetRow[]
  transactions: FinanceTxRow[]
  projects: Array<{ id: string; title: string; kind: string }>
  autoCosts: Record<string, ProjectAutoCost>
  warnings: string[]
}> {
  const safeCurrency = normalizeCurrency(displayCurrency)

  let budgetsQuery = supabase.from('finance_project_budgets').select('*')
  let txQuery = supabase
    .from('finance_transactions')
    .select('*')
    .order('tx_date', { ascending: false })
    .order('created_at', { ascending: false })
  let projQuery = supabase
    .from('projects')
    .select('id, title, kind')
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
  let movQuery = supabase
    .from('warehouse_movements')
    .select(
      'item_id, quantity, from_project_id, to_project_id, unit_purchase_price, unit_client_price'
    )
    .eq('movement_type', 'write_off')
  let itemsQuery = supabase.from('warehouse_items').select('id, purchase_price, client_price')
  let profQuery = supabase.from('profiles').select('id, hourly_rate, rate')
  let tsQuery = supabase.from('timesheets').select('*')

  if (companyId) {
    budgetsQuery = budgetsQuery.eq('company_id', companyId)
    txQuery = txQuery.eq('company_id', companyId)
    projQuery = projQuery.eq('company_id', companyId)
    movQuery = movQuery.eq('company_id', companyId)
    itemsQuery = itemsQuery.eq('company_id', companyId)
    profQuery = profQuery.eq('company_id', companyId)
    tsQuery = tsQuery.eq('company_id', companyId)
  }

  const [budgetsRes, txRes, projRes, movRes, itemsRes, profRes, tsRes] = await Promise.all([
    budgetsQuery,
    txQuery,
    projQuery,
    movQuery,
    itemsQuery,
    profQuery,
    tsQuery,
  ])

  if (budgetsRes.error) throw new Error(budgetsRes.error.message)
  if (txRes.error) throw new Error(txRes.error.message)
  if (projRes.error) throw new Error(projRes.error.message)

  const warnings: string[] = []
  if (movRes.error) warnings.push(`Списання зі складу: ${movRes.error.message}`)
  if (itemsRes.error) warnings.push(`Ціни матеріалів: ${itemsRes.error.message}`)
  if (profRes.error) warnings.push(`Ставки працівників: ${profRes.error.message}`)
  if (tsRes.error) warnings.push(`Табелі (timesheets): ${tsRes.error.message}`)

  const projects = (projRes.data || []).map((p) => ({
    id: String(p.id),
    title: String(p.title || 'Об’єкт'),
    kind: p.kind === 'quick_request' ? 'Швидка заявка' : 'Великий монтаж',
  }))

  const itemPrices = new Map<string, { purchase: number; client: number }>()
  if (!itemsRes.error) {
    for (const it of itemsRes.data || []) {
      itemPrices.set(String(it.id), {
        purchase: Number(it.purchase_price || 0),
        client: Number(it.client_price || 0),
      })
    }
  }

  const workerRates = new Map<string, number>()
  if (!profRes.error) {
    for (const p of profRes.data || []) {
      workerRates.set(String(p.id), Number(p.hourly_rate ?? p.rate ?? 0))
    }
  }

  const autoCosts: Record<string, ProjectAutoCost> = {}
  const ensureCost = (pid: string): ProjectAutoCost => {
    if (!autoCosts[pid]) {
      autoCosts[pid] = {
        projectId: pid,
        materialsPurchaseCost: 0,
        materialsClientRevenue: 0,
        laborCost: 0,
        laborHours: 0,
      }
    }
    return autoCosts[pid]
  }

  if (!movRes.error) {
    for (const m of movRes.data || []) {
      const pid = String(m.from_project_id || m.to_project_id || '')
      if (!pid) continue
      const qty = Number(m.quantity || 0)
      if (!Number.isFinite(qty) || qty <= 0) continue
      const prices = m.item_id ? itemPrices.get(String(m.item_id)) : undefined
      const pPrice = Number(m.unit_purchase_price ?? prices?.purchase ?? 0)
      const cPrice = Number(m.unit_client_price ?? prices?.client ?? 0)

      const bucket = ensureCost(pid)
      bucket.materialsPurchaseCost += convertCurrency(qty * pPrice, 'EUR', safeCurrency)
      bucket.materialsClientRevenue += convertCurrency(qty * cPrice, 'EUR', safeCurrency)
    }
  }

  if (!tsRes.error && tsRes.data) {
    for (const row of tsRes.data as Array<Record<string, unknown>>) {
      const pid = String(row.project_id || '')
      if (!pid) continue
      const hours = Number(row.hours ?? row.total_hours ?? row.worked_hours ?? 0)
      if (!Number.isFinite(hours) || hours <= 0) continue
      const uid = String(row.user_id || row.worker_id || '')
      const rate = Number(row.hourly_rate ?? row.rate ?? workerRates.get(uid) ?? 0)

      const bucket = ensureCost(pid)
      bucket.laborHours += hours
      bucket.laborCost += convertCurrency(hours * rate, 'EUR', safeCurrency)
    }
  }

  const budgets = ((budgetsRes.data || []) as ProjectBudgetRow[]).map((b) => ({
    ...b,
    currency: normalizeCurrency(b.currency),
    contract_amount: Number(b.contract_amount || 0),
    estimated_materials: Number(b.estimated_materials || 0),
    estimated_labor: Number(b.estimated_labor || 0),
  }))

  const transactions = ((txRes.data || []) as FinanceTxRow[]).map((t) => ({
    ...t,
    currency: normalizeCurrency(t.currency),
    amount: Number(t.amount || 0),
  }))

  return {
    budgets,
    transactions,
    projects,
    autoCosts,
    warnings,
  }
}

export async function upsertProjectBudget(input: {
  project_id: string
  company_id?: string | null
  contract_amount: number
  estimated_materials: number
  estimated_labor: number
  currency: CurrencyCode
  notes?: string
}): Promise<void> {
  if (!input.project_id) {
    throw new Error('Оберіть об’єкт для збереження бюджету')
  }

  const payload: Record<string, unknown> = {
    project_id: input.project_id,
    contract_amount: Number(input.contract_amount) || 0,
    estimated_materials: Number(input.estimated_materials) || 0,
    estimated_labor: Number(input.estimated_labor) || 0,
    currency: normalizeCurrency(input.currency),
    notes: input.notes?.trim() || null,
    updated_at: new Date().toISOString(),
  }
  if (input.company_id) payload.company_id = input.company_id

  const { error } = await supabase
    .from('finance_project_budgets')
    .upsert(payload, { onConflict: 'project_id' })
  if (error) throw new Error(error.message)
}

export async function createFinanceTransaction(input: {
  company_id?: string | null
  tx_type: FinanceTxType
  category: string
  payment_stage: PaymentStage
  project_id?: string | null
  amount: number
  currency: CurrencyCode
  tx_date: string
  payment_method: PaymentMethod
  counterparty?: string
  notes?: string
  created_by?: string | null
  created_by_name?: string | null
}): Promise<void> {
  const safeAmount = Number(input.amount)
  if (!Number.isFinite(safeAmount) || safeAmount <= 0) {
    throw new Error('Сума транзакції має бути більшою за 0')
  }

  const payload: Record<string, unknown> = {
    tx_type: input.tx_type,
    category: input.category.trim() || 'other',
    payment_stage: input.payment_stage,
    project_id: input.tx_type === 'overhead_expense' ? null : input.project_id || null,
    amount: safeAmount,
    currency: normalizeCurrency(input.currency),
    tx_date: input.tx_date,
    payment_method: input.payment_method,
    counterparty: input.counterparty?.trim() || null,
    notes: input.notes?.trim() || null,
    created_by: input.created_by || null,
    created_by_name: input.created_by_name || null,
  }
  if (input.company_id) payload.company_id = input.company_id

  const { error } = await supabase.from('finance_transactions').insert(payload)
  if (error) throw new Error(error.message)
}

export async function deleteFinanceTransaction(id: string): Promise<void> {
  if (!id) throw new Error('Не вказано ID транзакції')
  const { error } = await supabase.from('finance_transactions').delete().eq('id', id)
  if (error) throw new Error(error.message)
}
