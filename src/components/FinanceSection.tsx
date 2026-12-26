import { useCallback, useEffect, useMemo, useState } from 'react'
import type { RolePermissions } from '../constants/roles'
import {
  CURRENCY_META,
  convertCurrency,
  createFinanceTransaction,
  deleteFinanceTransaction,
  fetchFinanceBundle,
  formatMoney,
  getFinanceAccess,
  normalizeCurrency,
  upsertProjectBudget,
  type CurrencyCode,
  type FinanceTxRow,
  type FinanceTxType,
  type PaymentMethod,
  type PaymentStage,
  type ProjectAutoCost,
  type ProjectBudgetRow,
  type ProjectSummaryRow,
} from '../services/financeService'

interface FinanceSectionProps {
  currentUserId?: string
  userRole?: string
  userRoles?: string[]
  userName?: string
  companyId?: string | null
  effectivePermissions?: RolePermissions | null
}

const TX_TYPE_LABELS: Record<FinanceTxType, string> = {
  income: 'Дохід від клієнта',
  project_expense: 'Витрата по об’єкту',
  overhead_expense: 'Загальна витрата фірми',
}

const STAGE_LABELS: Record<PaymentStage, string> = {
  advance: 'Аванс / передоплата',
  stage: 'Проміжний етап',
  final: 'Фінальний розрахунок',
  full: 'Повна оплата',
}

const OVERHEAD_CATEGORIES = [
  'Офіс та оренда',
  'Податки та бухгалтерія (Autónomo / SL)',
  'Пальне та транспорт',
  'Зарплата / премії',
  'Інструмент та розхідники',
  'Реклама та зв’язок',
  'Інше',
]

export default function FinanceSection({
  currentUserId,
  userRole = 'technician',
  userRoles = [],
  userName = 'Користувач',
  companyId = null,
  effectivePermissions,
}: FinanceSectionProps) {
  const baseAccess = useMemo(() => getFinanceAccess(userRole), [userRole])

  const rolesList = useMemo(
    () => (userRoles.length > 0 ? userRoles : [userRole]),
    [userRoles, userRole]
  )
  const isOwner = rolesList.includes('owner')
  const isDirector = rolesList.includes('director')

  const access = useMemo(() => {
    const canViewFinance = effectivePermissions?.can_view_finances ?? baseAccess.canViewFinance
    const canViewCompanyProfit =
      effectivePermissions?.can_view_company_profit ?? baseAccess.canViewMarginsAndOverhead
    const canViewProjectProfit =
      effectivePermissions?.can_view_project_profit ?? baseAccess.canViewMarginsAndOverhead
    const requiresOwnerFinanceApproval =
      effectivePermissions?.requires_owner_finance_approval ?? (isDirector && !isOwner)
    const requiresExecApproval = effectivePermissions?.requires_exec_approval ?? false

    const canApproveExpenses =
      effectivePermissions?.can_approve_expenses ?? (isOwner || isDirector)
    const canDeleteRecords =
      (effectivePermissions?.can_delete_records ?? (isOwner || isDirector)) &&
      !requiresOwnerFinanceApproval

    return {
      ...baseAccess,
      canViewFinance,
      canViewMarginsAndOverhead: canViewCompanyProfit,
      canViewProjectProfit,
      canApproveExpenses,
      canDeleteRecords,
      requiresOwnerFinanceApproval,
      requiresExecApproval,
    }
  }, [baseAccess, effectivePermissions, isOwner, isDirector])

  const [displayCurrency, setDisplayCurrency] = useState<CurrencyCode>('EUR')
  const [tab, setTab] = useState<'summary' | 'transactions' | 'budgets' | 'overhead'>('summary')

  const [budgets, setBudgets] = useState<ProjectBudgetRow[]>([])
  const [transactions, setTransactions] = useState<FinanceTxRow[]>([])
  const [projects, setProjects] = useState<Array<{ id: string; title: string; kind: string }>>([])
  const [autoCosts, setAutoCosts] = useState<Record<string, ProjectAutoCost>>({})
  const [warnings, setWarnings] = useState<string[]>([])

  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [deletingTxId, setDeletingTxId] = useState<string | null>(null)

  const [txType, setTxType] = useState<FinanceTxType>('income')
  const [txProjectId, setTxProjectId] = useState('')
  const [txStage, setTxStage] = useState<PaymentStage>('advance')
  const [txCategory, setTxCategory] = useState('Оплата по договору')
  const [txAmount, setTxAmount] = useState('')
  const [txCurrency, setTxCurrency] = useState<CurrencyCode>('EUR')
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [txMethod, setTxMethod] = useState<PaymentMethod>('bank')
  const [txCounterparty, setTxCounterparty] = useState('')
  const [txNotes, setTxNotes] = useState('')
  const [savingTx, setSavingTx] = useState(false)

  const [budgetProjectId, setBudgetProjectId] = useState('')
  const [contractAmount, setContractAmount] = useState('')
  const [estMaterials, setEstMaterials] = useState('')
  const [estLabor, setEstLabor] = useState('')
  const [budgetCurrency, setBudgetCurrency] = useState<CurrencyCode>('EUR')
  const [budgetNotes, setBudgetNotes] = useState('')
  const [savingBudget, setSavingBudget] = useState(false)

  const [filterType, setFilterType] = useState<'all' | FinanceTxType>('all')
  const [filterProject, setFilterProject] = useState('')

  const loadAll = useCallback(async () => {
    if (!access.canViewFinance) {
      setLoading(false)
      return
    }
    setLoading(true)
    setErrorMsg(null)
    try {
      const bundle = await fetchFinanceBundle(displayCurrency, companyId)
      setBudgets(bundle.budgets)
      setTransactions(bundle.transactions)
      setProjects(bundle.projects)
      setAutoCosts(bundle.autoCosts)
      setWarnings(bundle.warnings || [])

      const firstProj = bundle.projects[0]?.id || ''
      setTxProjectId((prev) => prev || firstProj)
      setBudgetProjectId((prev) => prev || firstProj)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка завантаження фінансів')
    } finally {
      setLoading(false)
    }
  }, [access.canViewFinance, displayCurrency, companyId])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  useEffect(() => {
    const existing = budgets.find((b) => b.project_id === budgetProjectId)
    if (existing) {
      setContractAmount(String(existing.contract_amount || ''))
      setEstMaterials(String(existing.estimated_materials || ''))
      setEstLabor(String(existing.estimated_labor || ''))
      setBudgetCurrency(normalizeCurrency(existing.currency))
      setBudgetNotes(existing.notes || '')
    } else {
      setContractAmount('')
      setEstMaterials('')
      setEstLabor('')
      setBudgetNotes('')
    }
  }, [budgetProjectId, budgets])

  const projectMap = useMemo(() => {
    const m = new Map<string, { title: string; kind: string }>()
    for (const p of projects) m.set(p.id, { title: p.title, kind: p.kind })
    return m
  }, [projects])

  const summaryRows: ProjectSummaryRow[] = useMemo(() => {
    return projects.map((p) => {
      const b = budgets.find((x) => x.project_id === p.id)
      const contract = b
        ? convertCurrency(Number(b.contract_amount || 0), b.currency, displayCurrency)
        : 0

      let clientPaid = 0
      let directExpenses = 0

      for (const tx of transactions) {
        if (tx.project_id !== p.id) continue
        const val = convertCurrency(Number(tx.amount || 0), tx.currency, displayCurrency)
        if (tx.tx_type === 'income') clientPaid += val
        if (tx.tx_type === 'project_expense') directExpenses += val
      }

      const auto = autoCosts[p.id] || {
        projectId: p.id,
        materialsPurchaseCost: 0,
        materialsClientRevenue: 0,
        laborCost: 0,
        laborHours: 0,
      }

      const totalProjectRevenue = clientPaid + auto.materialsClientRevenue
      const totalProjectCost = auto.materialsPurchaseCost + auto.laborCost + directExpenses
      const projectBalance = totalProjectRevenue - totalProjectCost

      const grossProfit = totalProjectRevenue - totalProjectCost
      const marginPercent =
        totalProjectRevenue > 0
          ? Number(((grossProfit / totalProjectRevenue) * 100).toFixed(1))
          : 0

      return {
        projectId: p.id,
        projectTitle: p.title,
        projectType: p.kind,
        contractAmount: contract,
        clientPaid,
        clientDebt: Math.max(0, contract - clientPaid),
        materialsClientRevenue: auto.materialsClientRevenue,
        materialsPurchaseCost: auto.materialsPurchaseCost,
        laborCost: auto.laborCost,
        laborHours: auto.laborHours,
        directExpenses,
        totalProjectRevenue,
        totalProjectCost,
        projectBalance,
        grossProfit,
        marginPercent,
      }
    })
  }, [projects, budgets, transactions, autoCosts, displayCurrency])

  const companyTotals = useMemo(() => {
    let totalIncome = 0
    let totalProjectExpense = 0
    let totalOverhead = 0

    for (const tx of transactions) {
      const val = convertCurrency(Number(tx.amount || 0), tx.currency, displayCurrency)
      if (tx.tx_type === 'income') totalIncome += val
      else if (tx.tx_type === 'project_expense') totalProjectExpense += val
      else if (tx.tx_type === 'overhead_expense') totalOverhead += val
    }

    const totalWarehouseCost = Object.values(autoCosts).reduce(
      (acc, x) => acc + x.materialsPurchaseCost,
      0
    )
    const totalWarehouseClient = Object.values(autoCosts).reduce(
      (acc, x) => acc + x.materialsClientRevenue,
      0
    )
    const totalLaborCost = Object.values(autoCosts).reduce((acc, x) => acc + x.laborCost, 0)

    const allCosts = totalWarehouseCost + totalLaborCost + totalProjectExpense + totalOverhead
    const netProfit = totalIncome - allCosts

    return {
      totalIncome,
      totalWarehouseClient,
      totalWarehouseCost,
      totalLaborCost,
      totalProjectExpense,
      totalOverhead,
      allCosts,
      netProfit,
    }
  }, [transactions, autoCosts, displayCurrency])

  const visibleTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      if (!access.canViewMarginsAndOverhead && tx.tx_type === 'overhead_expense') return false
      if (filterType !== 'all' && tx.tx_type !== filterType) return false
      if (filterProject && tx.project_id !== filterProject) return false
      return true
    })
  }, [transactions, access.canViewMarginsAndOverhead, filterType, filterProject])

  const canSubmitExpense = !access.requiresExecApproval || access.canApproveExpenses

  async function handleCreateTx(e: React.FormEvent) {
    e.preventDefault()
    const amountNum = Number(txAmount)
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setErrorMsg('Вкажіть коректну суму більше 0')
      return
    }
    setErrorMsg(null)
    setStatusMsg(null)

    const isExpense = txType === 'project_expense' || txType === 'overhead_expense'
    if (isExpense && !canSubmitExpense) {
      setErrorMsg(
        'Проведення витрат потребує узгодження власника або директора (вимкнено самостійне затвердження).'
      )
      return
    }

    setSavingTx(true)
    try {
      const approvalTag =
        isExpense && access.requiresOwnerFinanceApproval
          ? '[ПОТРЕБУЄ УЗГОДЖЕННЯ ВЛАСНИКА]'
          : ''
      const mergedNotes = [approvalTag, txNotes.trim()].filter(Boolean).join(' ')

      await createFinanceTransaction({
        company_id: companyId,
        tx_type: txType,
        category: txCategory,
        payment_stage: txStage,
        project_id: txType === 'overhead_expense' ? null : txProjectId || null,
        amount: amountNum,
        currency: txCurrency,
        tx_date: txDate,
        payment_method: txMethod,
        counterparty: txCounterparty,
        notes: mergedNotes,
        created_by: currentUserId || null,
        created_by_name: userName,
      })
      setTxAmount('')
      setTxCounterparty('')
      setTxNotes('')
      setStatusMsg(
        isExpense && access.requiresOwnerFinanceApproval
          ? 'Операцію збережено з позначкою узгодження власника'
          : 'Фінансову операцію збережено'
      )
      await loadAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка збереження операції')
    } finally {
      setSavingTx(false)
    }
  }

  async function handleSaveBudget(e: React.FormEvent) {
    e.preventDefault()
    if (!budgetProjectId) return
    setErrorMsg(null)
    setStatusMsg(null)
    setSavingBudget(true)
    try {
      await upsertProjectBudget({
        project_id: budgetProjectId,
        company_id: companyId,
        contract_amount: Number(contractAmount) || 0,
        estimated_materials: Number(estMaterials) || 0,
        estimated_labor: Number(estLabor) || 0,
        currency: budgetCurrency,
        notes: budgetNotes,
      })
      setStatusMsg('Кошторис об’єкта оновлено')
      await loadAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка збереження кошторису')
    } finally {
      setSavingBudget(false)
    }
  }

  async function handleDeleteTx(id: string) {
    setErrorMsg(null)
    setStatusMsg(null)
    if (!access.canDeleteRecords) {
      setErrorMsg(
        access.requiresOwnerFinanceApproval
          ? 'Видалення фінансових записів потребує прямого підтвердження власника.'
          : 'Видалення фінансових записів заблоковано.'
      )
      return
    }
    setDeletingTxId(id)
    try {
      await deleteFinanceTransaction(id)
      setStatusMsg('Запис видалено')
      await loadAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка видалення')
    } finally {
      setDeletingTxId(null)
    }
  }

  if (!access.canViewFinance) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        Доступ до розділу «Фінанси» закрито для вашої ролі ({userRole}).
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Фінанси · Доходи, Кошториси та Прибутковість
          </h2>
          <p className="text-xs text-slate-500">
            Автопідсумування кожного проєкту, матеріали зі складу та години з команди
            {access.requiresOwnerFinanceApproval
              ? ' · Витрати та видалення узгоджуються з власником'
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1">
            <span className="text-xs text-slate-500">Валюта звіту:</span>
            {(['EUR', 'USD', 'UAH'] as CurrencyCode[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setDisplayCurrency(code)}
                className={`px-2 py-0.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  displayCurrency === code
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {CURRENCY_META[code].label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
            {(
              [
                ['summary', 'Підсумкова таблиця'],
                ['transactions', 'Дохід і витрати'],
                ['budgets', 'Кошториси об’єктів'],
                ...(access.canViewMarginsAndOverhead
                  ? ([['overhead', 'Витрати фірми (P&L)']] as const)
                  : []),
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
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl p-3.5 border bg-emerald-50/60 border-emerald-200">
          <div className="text-xl sm:text-2xl font-bold text-emerald-900">
            {formatMoney(companyTotals.totalIncome, displayCurrency)}
          </div>
          <div className="text-xs text-emerald-700 mt-0.5">Отримано від клієнтів (дохід)</div>
        </div>

        <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200">
          <div className="text-xl sm:text-2xl font-bold text-slate-900">
            {formatMoney(companyTotals.totalWarehouseClient, displayCurrency)}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Матеріали (клієнтська ціна зі складу)
          </div>
        </div>

        {access.canViewMarginsAndOverhead ? (
          <>
            <div className="rounded-xl p-3.5 border bg-amber-50/60 border-amber-200">
              <div className="text-xl sm:text-2xl font-bold text-amber-900">
                {formatMoney(companyTotals.allCosts, displayCurrency)}
              </div>
              <div className="text-xs text-amber-700 mt-0.5">
                Повна собівартість + витрати фірми
              </div>
            </div>

            <div className="rounded-xl p-3.5 border bg-slate-900 border-slate-900 text-white">
              <div className="text-xl sm:text-2xl font-bold">
                {formatMoney(companyTotals.netProfit, displayCurrency)}
              </div>
              <div className="text-xs text-slate-300 mt-0.5">Чистий прибуток компанії</div>
            </div>
          </>
        ) : (
          <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200 col-span-2">
            <div className="text-sm font-semibold text-slate-700">
              Обмежений фінансовий режим: прибуток компанії приховано
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              Доступні доходи, кошториси та клієнтські суми матеріалів згідно з роллю
            </div>
          </div>
        )}
      </div>

      {warnings.length > 0 && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-1">
          <div className="font-semibold">Попередження по авто-розрахунках:</div>
          {warnings.map((w, i) => (
            <div key={i}>• {w}</div>
          ))}
        </div>
      )}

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
        <div className="py-10 text-center text-sm text-slate-500">
          Розрахунок фінансових показників...
        </div>
      ) : tab === 'summary' ? (
        <div className="overflow-x-auto border border-slate-200 rounded-2xl">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-3 font-semibold">Об’єкт / Заявка</th>
                <th className="py-2.5 px-3 font-semibold">Кошторис</th>
                <th className="py-2.5 px-3 font-semibold text-emerald-800">Отримано</th>
                <th className="py-2.5 px-3 font-semibold">Борг</th>
                <th className="py-2.5 px-3 font-semibold">Матеріали (клієнт)</th>
                {access.canViewProjectProfit && (
                  <>
                    <th className="py-2.5 px-3 font-semibold">Собівартість</th>
                    <th className="py-2.5 px-3 font-semibold">Прибуток (факт)</th>
                    <th className="py-2.5 px-3 font-semibold">Маржа</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {summaryRows.map((row) => (
                <tr key={row.projectId} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-3 font-semibold text-slate-900">{row.projectTitle}</td>
                  <td className="py-2.5 px-3">{formatMoney(row.contractAmount, displayCurrency)}</td>
                  <td className="py-2.5 px-3 font-bold text-emerald-700">
                    {formatMoney(row.clientPaid, displayCurrency)}
                  </td>
                  <td className="py-2.5 px-3">{formatMoney(row.clientDebt, displayCurrency)}</td>
                  <td className="py-2.5 px-3">
                    {formatMoney(row.materialsClientRevenue, displayCurrency)}
                  </td>
                  {access.canViewProjectProfit && (
                    <>
                      <td className="py-2.5 px-3">
                        {formatMoney(row.totalProjectCost, displayCurrency)}
                      </td>
                      <td
                        className={`py-2.5 px-3 font-bold ${
                          row.grossProfit >= 0 ? 'text-emerald-800' : 'text-red-700'
                        }`}
                      >
                        {formatMoney(row.grossProfit, displayCurrency)}
                      </td>
                      <td className="py-2.5 px-3">{row.marginPercent}%</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : tab === 'transactions' ? (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateTx}
            className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value as FinanceTxType)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="income">Дохід від клієнта (+)</option>
                <option value="project_expense">Витрата по об’єкту (-)</option>
                {access.canViewMarginsAndOverhead && (
                  <option value="overhead_expense">Загальна витрата фірми (-)</option>
                )}
              </select>

              {txType !== 'overhead_expense' && (
                <select
                  value={txProjectId}
                  onChange={(e) => setTxProjectId(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={txStage}
                onChange={(e) => setTxStage(e.target.value as PaymentStage)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {Object.entries(STAGE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>

              <div className="flex gap-2">
                <input
                  type="number"
                  step="0.01"
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  placeholder="Сума"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
                <select
                  value={txCurrency}
                  onChange={(e) => setTxCurrency(e.target.value as CurrencyCode)}
                  className="rounded-xl border border-slate-300 bg-white px-2 py-2 text-sm"
                >
                  <option value="EUR">EUR</option>
                  <option value="USD">USD</option>
                  <option value="UAH">UAH</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 items-center">
              <input
                value={txCategory}
                onChange={(e) => setTxCategory(e.target.value)}
                placeholder="Категорія"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <select
                value={txMethod}
                onChange={(e) => setTxMethod(e.target.value as PaymentMethod)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="bank">Банк</option>
                <option value="cash">Готівка</option>
                <option value="card">Картка</option>
              </select>
              <input
                value={txCounterparty}
                onChange={(e) => setTxCounterparty(e.target.value)}
                placeholder="Контрагент"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <input
                value={txNotes}
                onChange={(e) => setTxNotes(e.target.value)}
                placeholder="Примітка"
                className="flex-1 min-w-[180px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={savingTx}
                className="rounded-xl bg-slate-900 text-white px-4 py-2 text-sm font-medium disabled:opacity-50 cursor-pointer"
              >
                {savingTx ? 'Збереження...' : 'Зберегти'}
              </button>
            </div>
          </form>

          <div className="flex flex-wrap gap-2">
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as 'all' | FinanceTxType)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
            >
              <option value="all">Усі типи</option>
              <option value="income">Доходи</option>
              <option value="project_expense">Витрати по об’єкту</option>
              {access.canViewMarginsAndOverhead && (
                <option value="overhead_expense">Витрати фірми</option>
              )}
            </select>
            <select
              value={filterProject}
              onChange={(e) => setFilterProject(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
            >
              <option value="">Усі об’єкти</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl">
            {visibleTransactions.map((tx) => (
              <div key={tx.id} className="p-3 flex items-center justify-between gap-3 text-sm">
                <div>
                  <div className="font-medium text-slate-900">
                    {TX_TYPE_LABELS[tx.tx_type]} · {tx.category}
                  </div>
                  <div className="text-xs text-slate-500">
                    {tx.tx_date} · {tx.project_id ? projectMap.get(tx.project_id)?.title : 'Фірма'}
                    {tx.notes ? ` · ${tx.notes}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold">
                    {formatMoney(Number(tx.amount), tx.currency)}
                  </span>
                  {access.canDeleteRecords && (
                    <button
                      type="button"
                      disabled={deletingTxId === tx.id}
                      onClick={() => void handleDeleteTx(tx.id)}
                      className="text-xs text-red-600 hover:underline disabled:opacity-50 cursor-pointer"
                    >
                      {deletingTxId === tx.id ? 'Видалення...' : 'Видалити'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : tab === 'budgets' ? (
        <form onSubmit={handleSaveBudget} className="space-y-3 max-w-xl">
          <select
            value={budgetProjectId}
            onChange={(e) => setBudgetProjectId(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-3 gap-2">
            <input
              value={contractAmount}
              onChange={(e) => setContractAmount(e.target.value)}
              placeholder="Договір"
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              value={estMaterials}
              onChange={(e) => setEstMaterials(e.target.value)}
              placeholder="Матеріали"
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              value={estLabor}
              onChange={(e) => setEstLabor(e.target.value)}
              placeholder="Робота"
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <input
            value={budgetNotes}
            onChange={(e) => setBudgetNotes(e.target.value)}
            placeholder="Нотатки"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={savingBudget}
            className="rounded-xl bg-slate-900 text-white px-4 py-2 text-sm font-medium disabled:opacity-50 cursor-pointer"
          >
            {savingBudget ? 'Збереження...' : 'Зберегти кошторис'}
          </button>
        </form>
      ) : (
        <div className="space-y-2 text-sm">
          <div className="font-semibold text-slate-900">Витрати фірми (P&L)</div>
          {OVERHEAD_CATEGORIES.map((cat) => {
            const sum = transactions
              .filter((t) => t.tx_type === 'overhead_expense' && t.category === cat)
              .reduce(
                (acc, t) =>
                  acc + convertCurrency(Number(t.amount || 0), t.currency, displayCurrency),
                0
              )
            return (
              <div
                key={cat}
                className="flex justify-between rounded-xl border border-slate-200 px-3 py-2"
              >
                <span>{cat}</span>
                <span className="font-semibold">{formatMoney(sum, displayCurrency)}</span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
