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

export function formatMoney(amount: number, currency: CurrencyCode = 'EUR'): string {
  const sym = CURRENCY_META[currency]?.symbol || '€'
  const val = Number(amount || 0).toLocaleString('uk-UA', {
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
  if (from === to) return Number(amount || 0)
  const inEur = Number(amount || 0) * (CURRENCY_META[from]?.rateToEur ?? 1)
  return inEur / (CURRENCY_META[to]?.rateToEur ?? 1)
}

export interface FinanceAccess {
  canViewFinance: boolean
  canViewMarginsAndOverhead: boolean
  canEditTransactions: boolean
}

export function getFinanceAccess(role?: string): FinanceAccess {
  if (role === 'owner') {
    return {
      canViewFinance: true,
      canViewMarginsAndOverhead: true,
      canEditTransactions: true,
    }
  }
  if (role === 'manager') {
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
  contract_amount: number
  estimated_materials: number
  estimated_labor: number
  currency: CurrencyCode
  notes: string | null
}

export interface FinanceTxRow {
  id: string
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

export async function fetchFinanceBundle(displayCurrency: CurrencyCode): Promise<{
  budgets: ProjectBudgetRow[]
  transactions: FinanceTxRow[]
  projects: Array<{ id: string; title: string; kind: string }>
  autoCosts: Record<string, ProjectAutoCost>
}> {
  const [budgetsRes, txRes, projRes, movRes, itemsRes, profRes, tsRes] = await Promise.all([
    supabase.from('finance_project_budgets').select('*'),
    supabase
      .from('finance_transactions')
      .select('*')
      .order('tx_date', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase
      .from('projects')
      .select('id, title, kind')
      .is('deleted_at', null)
      .order('created_at', { ascending: false }),
    supabase
      .from('warehouse_movements')
      .select('item_id, quantity, from_project_id, to_project_id, unit_purchase_price, unit_client_price')
      .eq('movement_type', 'write_off'),
    supabase.from('warehouse_items').select('id, purchase_price, client_price'),
    supabase.from('profiles').select('id, hourly_rate, rate'),
    supabase.from('timesheets').select('*'),
  ])

  if (budgetsRes.error) throw new Error(budgetsRes.error.message)
  if (txRes.error) throw new Error(txRes.error.message)
  if (projRes.error) throw new Error(projRes.error.message)

  const projects = (projRes.data || []).map((p) => ({
    id: String(p.id),
    title: String(p.title || 'Об’єкт'),
    kind: p.kind === 'quick_request' ? 'Швидка заявка' : 'Великий монтаж',
  }))

  const itemPrices = new Map<string, { purchase: number; client: number }>()
  for (const it of itemsRes.data || []) {
    itemPrices.set(String(it.id), {
      purchase: Number(it.purchase_price || 0),
      client: Number(it.client_price || 0),
    })
  }

  const workerRates = new Map<string, number>()
  for (const p of profRes.data || []) {
    workerRates.set(String(p.id), Number(p.hourly_rate ?? p.rate ?? 0))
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

  for (const m of movRes.data || []) {
    const pid = String(m.from_project_id || m.to_project_id || '')
    if (!pid) continue
    const qty = Number(m.quantity || 0)
    const prices = m.item_id ? itemPrices.get(String(m.item_id)) : undefined
    const pPrice = Number(m.unit_purchase_price ?? prices?.purchase ?? 0)
    const cPrice = Number(m.unit_client_price ?? prices?.client ?? 0)

    const bucket = ensureCost(pid)
    bucket.materialsPurchaseCost += convertCurrency(qty * pPrice, 'EUR', displayCurrency)
    bucket.materialsClientRevenue += convertCurrency(qty * cPrice, 'EUR', displayCurrency)
  }

  if (!tsRes.error && tsRes.data) {
    for (const row of tsRes.data as Array<Record<string, unknown>>) {
      const pid = String(row.project_id || '')
      if (!pid) continue
      const hours = Number(row.hours ?? row.total_hours ?? row.worked_hours ?? 0)
      if (hours <= 0) continue
      const uid = String(row.user_id || row.worker_id || '')
      const rate = Number(row.hourly_rate ?? row.rate ?? workerRates.get(uid) ?? 0)

      const bucket = ensureCost(pid)
      bucket.laborHours += hours
      bucket.laborCost += convertCurrency(hours * rate, 'EUR', displayCurrency)
    }
  }

  return {
    budgets: (budgetsRes.data || []) as ProjectBudgetRow[],
    transactions: (txRes.data || []) as FinanceTxRow[],
    projects,
    autoCosts,
  }
}

export async function upsertProjectBudget(input: {
  project_id: string
  contract_amount: number
  estimated_materials: number
  estimated_labor: number
  currency: CurrencyCode
  notes?: string
}): Promise<void> {
  const { error } = await supabase.from('finance_project_budgets').upsert(
    {
      project_id: input.project_id,
      contract_amount: Number(input.contract_amount) || 0,
      estimated_materials: Number(input.estimated_materials) || 0,
      estimated_labor: Number(input.estimated_labor) || 0,
      currency: input.currency,
      notes: input.notes?.trim() || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'project_id' }
  )
  if (error) throw new Error(error.message)
}

export async function createFinanceTransaction(input: {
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
  const { error } = await supabase.from('finance_transactions').insert({
    tx_type: input.tx_type,
    category: input.category.trim() || 'other',
    payment_stage: input.payment_stage,
    project_id: input.tx_type === 'overhead_expense' ? null : input.project_id || null,
    amount: Number(input.amount),
    currency: input.currency,
    tx_date: input.tx_date,
    payment_method: input.payment_method,
    counterparty: input.counterparty?.trim() || null,
    notes: input.notes?.trim() || null,
    created_by: input.created_by || null,
    created_by_name: input.created_by_name || null,
  })
  if (error) throw new Error(error.message)
}

export async function deleteFinanceTransaction(id: string): Promise<void> {
  const { error } = await supabase.from('finance_transactions').delete().eq('id', id)
  if (error) throw new Error(error.message)
}