import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CURRENCY_META,
  convertCurrency,
  createFinanceTransaction,
  deleteFinanceTransaction,
  fetchFinanceBundle,
  formatMoney,
  getFinanceAccess,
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
import type { RolePermissions, SystemRole } from '../constants/roles'

interface FinanceSectionProps {
  currentUserId?: string
  userRole?: SystemRole | string
  userRoles?: SystemRole[]
  userName?: string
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
  userRoles,
  userName = 'Користувач',
  effectivePermissions,
}: FinanceSectionProps) {
  const activeRoles = useMemo(() => {
    const list = userRoles && userRoles.length > 0 ? userRoles : [userRole as SystemRole]
    return new Set<string>(list)
  }, [userRoles, userRole])

  const isOwner = activeRoles.has('owner')
  const isDirector = activeRoles.has('director')

  const access = useMemo(() => {
    const base = getFinanceAccess(userRole)
    const canViewFinance =
      isOwner ||
      isDirector ||
      effectivePermissions?.can_view_finances === true ||
      (effectivePermissions?.finances ?? 'none') !== 'none' ||
      base.canViewFinance

    const canViewMarginsAndOverhead =
      isOwner ||
      isDirector ||
      effectivePermissions?.can_view_project_profit === true ||
      effectivePermissions?.can_view_company_profit === true ||
      base.canViewMarginsAndOverhead

    const canViewSalaries =
      isOwner ||
      effectivePermissions?.can_view_salaries === true ||
      effectivePermissions?.can_view_all_salaries === true

    const canEdit =
      isOwner ||
      isDirector ||
      effectivePermissions?.finances === 'full' ||
      effectivePermissions?.can_approve_expenses === true

    return {
      canViewFinance,
      canViewMarginsAndOverhead,
      canViewSalaries,
      canEdit,
    }
  }, [userRole, isOwner, isDirector, effectivePermissions])

  const [displayCurrency, setDisplayCurrency] = useState<CurrencyCode>('EUR')
  const [tab, setTab] = useState<'summary' | 'transactions' | 'budgets' | 'overhead'>('summary')

  const [budgets, setBudgets] = useState<ProjectBudgetRow[]>([])
  const [transactions, setTransactions] = useState<FinanceTxRow[]>([])
  const [projects, setProjects] = useState<Array<{ id: string; title: string; kind: string }>>([])
  const [autoCosts, setAutoCosts] = useState<Record<string, ProjectAutoCost>>({})

  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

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
      const bundle = await fetchFinanceBundle(displayCurrency)
      setBudgets(bundle.budgets)
      setTransactions(bundle.transactions)
      setProjects(bundle.projects)
      setAutoCosts(bundle.autoCosts)

      const firstProj = bundle.projects[0]?.id || ''
      setTxProjectId((prev) => prev || firstProj)
      setBudgetProjectId((prev) => prev || firstProj)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка завантаження фінансів')
    } finally {
      setLoading(false)
    }
  }, [access.canViewFinance, displayCurrency])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  useEffect(() => {
    const existing = budgets.find((b) => b.project_id === budgetProjectId)
    if (existing) {
      setContractAmount(String(existing.contract_amount || ''))
      setEstMaterials(String(existing.estimated_materials || ''))
      setEstLabor(String(existing.estimated_labor || ''))
      setBudgetCurrency(existing.currency)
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

      const effectiveLaborCost = access.canViewSalaries ? auto.laborCost : 0
      const totalProjectRevenue = clientPaid + auto.materialsClientRevenue
      const totalProjectCost =
        auto.materialsPurchaseCost + effectiveLaborCost + directExpenses
      const projectBalance = totalProjectRevenue - totalProjectCost

      const effectiveRevenue = clientPaid > 0 ? clientPaid : contract
      const grossProfit = effectiveRevenue - totalProjectCost
      const marginPercent =
        effectiveRevenue > 0 ? Number(((grossProfit / effectiveRevenue) * 100).toFixed(1)) : 0

      return {
        projectId: p.id,
        projectTitle: p.title,
        projectType: p.kind,
        contractAmount: contract,
        clientPaid,
        clientDebt: Math.max(0, contract - clientPaid),
        materialsClientRevenue: auto.materialsClientRevenue,
        materialsPurchaseCost: auto.materialsPurchaseCost,
        laborCost: effectiveLaborCost,
        laborHours: auto.laborHours,
        directExpenses,
        totalProjectRevenue,
        totalProjectCost,
        projectBalance,
        grossProfit,
        marginPercent,
      }
    })
  }, [projects, budgets, transactions, autoCosts, displayCurrency, access.canViewSalaries])

  const companyTotals = useMemo(() => {
    let totalIncome = 0
    let totalProjectExpense = 0
    let totalOverhead = 0

    for (const tx of transactions) {
      if (!access.canViewSalaries && tx.category === 'Зарплата / премії') continue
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
    const totalLaborCost = access.canViewSalaries
      ? Object.values(autoCosts).reduce((acc, x) => acc + x.laborCost, 0)
      : 0

    const allCosts =
      totalWarehouseCost + totalLaborCost + totalProjectExpense + totalOverhead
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
  }, [transactions, autoCosts, displayCurrency, access.canViewSalaries])

  const visibleTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      if (!access.canViewMarginsAndOverhead && tx.tx_type === 'overhead_expense') return false
      if (!access.canViewSalaries && tx.category === 'Зарплата / премії') return false
      if (filterType !== 'all' && tx.tx_type !== filterType) return false
      if (filterProject && tx.project_id !== filterProject) return false
      return true
    })
  }, [
    transactions,
    access.canViewMarginsAndOverhead,
    access.canViewSalaries,
    filterType,
    filterProject,
  ])

  const overheadCategories = useMemo(() => {
    if (access.canViewSalaries) return OVERHEAD_CATEGORIES
    return OVERHEAD_CATEGORIES.filter((c) => c !== 'Зарплата / премії')
  }, [access.canViewSalaries])

  async function handleCreateTx(e: React.FormEvent) {
    e.preventDefault()
    if (!Number(txAmount) || Number(txAmount) <= 0) return
    setErrorMsg(null)
    setStatusMsg(null)
    setSavingTx(true)
    try {
      await createFinanceTransaction({
        tx_type: txType,
        category: txCategory,
        payment_stage: txStage,
        project_id: txType === 'overhead_expense' ? null : txProjectId || null,
        amount: Number(txAmount),
        currency: txCurrency,
        tx_date: txDate,
        payment_method: txMethod,
        counterparty: txCounterparty,
        notes: txNotes,
        created_by: currentUserId || null,
        created_by_name: userName,
      })
      setTxAmount('')
      setTxCounterparty('')
      setTxNotes('')
      setStatusMsg('Фінансову операцію збережено')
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
    try {
      await deleteFinanceTransaction(id)
      setStatusMsg('Запис видалено')
      await loadAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка видалення')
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
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1">
            <span className="text-xs text-slate-500">Валюта звіту:</span>
            {(['EUR', 'USD', 'UAH'] as CurrencyCode[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => {
                  setDisplayCurrency(code)
                  setTxCurrency(code)
                  setBudgetCurrency(code)
                }}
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
              Режим менеджера: доступні доходи, кошториси та клієнтські суми матеріалів
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              Закупівельна собівартість, зарплати та чиста маржа відкриті лише за правами ролі
            </div>
          </div>
        )}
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
        <div className="py-10 text-center text-sm text-slate-500">
          Розрахунок фінансових показників...
        </div>
      ) : tab === 'summary' ? (
        <div className="space-y-5">
          <div className="space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Автопідсумування кожного проєкту та швидкої заявки
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {summaryRows.map((row) => (
                <div
                  key={row.projectId}
                  className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900 text-sm">{row.projectTitle}</div>
                      <div className="text-[11px] text-slate-500">{row.projectType}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        row.projectBalance > 0
                          ? 'bg-emerald-100 text-emerald-800'
                          : row.projectBalance < 0
                          ? 'bg-red-100 text-red-800'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {row.projectBalance > 0
                        ? `+${formatMoney(row.projectBalance, displayCurrency)}`
                        : formatMoney(row.projectBalance, displayCurrency)}
                    </span>
                  </div>

                  <div className="border-t border-slate-100 pt-2 space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Оплати клієнта:</span>
                      <span className="font-semibold text-emerald-700">
                        {formatMoney(row.clientPaid, displayCurrency)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Матеріали (клієнтська ціна):</span>
                      <span className="font-medium text-slate-800">
                        {formatMoney(row.materialsClientRevenue, displayCurrency)}
                      </span>
                    </div>

                    {access.canViewMarginsAndOverhead && (
                      <>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Матеріали (закупка зі складу):</span>
                          <span className="text-slate-700">
                            -{formatMoney(row.materialsPurchaseCost, displayCurrency)}
                          </span>
                        </div>
                        {access.canViewSalaries && (
                          <div className="flex justify-between">
                            <span className="text-slate-500">Команда ({row.laborHours} год):</span>
                            <span className="text-slate-700">
                              -{formatMoney(row.laborCost, displayCurrency)}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between">
                          <span className="text-slate-500">Прямі витрати по проєкту:</span>
                          <span className="text-slate-700">
                            -{formatMoney(row.directExpenses, displayCurrency)}
                          </span>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="border-t border-slate-200 pt-2 flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-700">Підсумок проєкту:</span>
                    <span className="text-slate-900">
                      Дохід {formatMoney(row.totalProjectRevenue, displayCurrency)}
                      {access.canViewMarginsAndOverhead
                        ? ` · Витрати ${formatMoney(row.totalProjectCost, displayCurrency)}`
                        : ''}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Підсумкова таблиця доходів і собівартості
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-2xl">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-3 font-semibold">Об’єкт / Заявка</th>
                    <th className="py-2.5 px-3 font-semibold">Кошторис / Договір</th>
                    <th className="py-2.5 px-3 font-semibold text-emerald-800">Отримано (Дохід)</th>
                    <th className="py-2.5 px-3 font-semibold">Борг клієнта</th>
                    <th className="py-2.5 px-3 font-semibold">Матеріали (клієнт)</th>
                    {access.canViewMarginsAndOverhead && (
                      <>
                        <th className="py-2.5 px-3 font-semibold">Матеріали (закупка)</th>
                        {access.canViewSalaries && (
                          <th className="py-2.5 px-3 font-semibold">Робота (табель)</th>
                        )}
                        <th className="py-2.5 px-3 font-semibold">Прямі витрати</th>
                        <th className="py-2.5 px-3 font-semibold">Чистий прибуток</th>
                        <th className="py-2.5 px-3 font-semibold">Маржа</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summaryRows.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-8 text-center text-slate-500">
                        Об’єктів поки немає. Створіть об’єкт або швидку заявку, щоб бачити фінансовий підсумок.
                      </td>
                    </tr>
                  ) : (
                    summaryRows.map((row) => (
                      <tr key={row.projectId} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{row.projectTitle}</div>
                          <div className="text-[11px] text-slate-500">{row.projectType}</div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-800">
                          {formatMoney(row.contractAmount, displayCurrency)}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-emerald-700">
                          {formatMoney(row.clientPaid, displayCurrency)}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          {row.clientDebt > 0 ? (
                            <span className="text-amber-700 font-medium">
                              {formatMoney(row.clientDebt, displayCurrency)}
                            </span>
                          ) : (
                            '0.00'
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-800">
                          {formatMoney(row.materialsClientRevenue, displayCurrency)}
                        </td>
                        {access.canViewMarginsAndOverhead && (
                          <>
                            <td className="py-2.5 px-3 text-slate-700">
                              {formatMoney(row.materialsPurchaseCost, displayCurrency)}
                            </td>
                            {access.canViewSalaries && (
                              <td className="py-2.5 px-3 text-slate-700">
                                {formatMoney(row.laborCost, displayCurrency)}
                                {row.laborHours > 0 && (
                                  <span className="block text-[11px] text-slate-400">
                                    {row.laborHours} год
                                  </span>
                                )}
                              </td>
                            )}
                            <td className="py-2.5 px-3 text-slate-700">
                              {formatMoney(row.directExpenses, displayCurrency)}
                            </td>
                            <td
                              className={`py-2.5 px-3 font-bold ${
                                row.grossProfit >= 0 ? 'text-emerald-800' : 'text-red-700'
                              }`}
                            >
                              {formatMoney(row.grossProfit, displayCurrency)}
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-slate-800">
                              {row.marginPercent}%
                            </td>
                          </>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
                {summaryRows.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-100/90 border-t-2 border-slate-300 font-bold text-slate-900">
                      <td className="py-2.5 px-3">РАЗОМ ПО ОБ’ЄКТАХ</td>
                      <td className="py-2.5 px-3">
                        {formatMoney(
                          summaryRows.reduce((a, b) => a + b.contractAmount, 0),
                          displayCurrency
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-emerald-800">
                        {formatMoney(
                          summaryRows.reduce((a, b) => a + b.clientPaid, 0),
                          displayCurrency
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-amber-800">
                        {formatMoney(
                          summaryRows.reduce((a, b) => a + b.clientDebt, 0),
                          displayCurrency
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {formatMoney(
                          summaryRows.reduce((a, b) => a + b.materialsClientRevenue, 0),
                          displayCurrency
                        )}
                      </td>
                      {access.canViewMarginsAndOverhead && (
                        <>
                          <td className="py-2.5 px-3">
                            {formatMoney(
                              summaryRows.reduce((a, b) => a + b.materialsPurchaseCost, 0),
                              displayCurrency
                            )}
                          </td>
                          {access.canViewSalaries && (
                            <td className="py-2.5 px-3">
                              {formatMoney(
                                summaryRows.reduce((a, b) => a + b.laborCost, 0),
                                displayCurrency
                              )}
                            </td>
                          )}
                          <td className="py-2.5 px-3">
                            {formatMoney(
                              summaryRows.reduce((a, b) => a + b.directExpenses, 0),
                              displayCurrency
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-emerald-900">
                            {formatMoney(
                              summaryRows.reduce((a, b) => a + b.grossProfit, 0),
                              displayCurrency
                            )}
                          </td>
                          <td className="py-2.5 px-3">—</td>
                        </>
                      )}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      ) : tab === 'transactions' ? (
        <div className="space-y-5">
          {access.canEdit && (
            <form
              onSubmit={handleCreateTx}
              className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5 space-y-4"
            >
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Нова фінансова операція (оплата клієнта або витрата)
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Тип операції</span>
                  <select
                    value={txType}
                    onChange={(e) => {
                      const next = e.target.value as FinanceTxType
                      setTxType(next)
                      if (next === 'overhead_expense') setTxCategory(overheadCategories[0] || 'Інше')
                      else if (next === 'project_expense') setTxCategory('Доставка / субпідряд')
                      else setTxCategory('Оплата по договору')
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="income">Дохід від клієнта (+)</option>
                    <option value="project_expense">Витрата по об’єкту (-)</option>
                    {access.canViewMarginsAndOverhead && (
                      <option value="overhead_expense">Загальна витрата фірми (-)</option>
                    )}
                  </select>
                </label>

                {txType !== 'overhead_expense' ? (
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-700">Об’єкт / Заявка</span>
                    <select
                      value={txProjectId}
                      onChange={(e) => setTxProjectId(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="">— Без прив’язки —</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-700">Стаття витрат фірми</span>
                    <select
                      value={txCategory}
                      onChange={(e) => setTxCategory(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {overheadCategories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Сума *</span>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      required
                      value={txAmount}
                      onChange={(e) => setTxAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                    <select
                      value={txCurrency}
                      onChange={(e) => setTxCurrency(e.target.value as CurrencyCode)}
                      className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-semibold"
                    >
                      <option value="EUR">EUR €</option>
                      <option value="USD">USD $</option>
                      <option value="UAH">UAH ₴</option>
                    </select>
                  </div>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Дата</span>
                  <input
                    type="date"
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                {txType === 'income' ? (
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-700">Етап оплати</span>
                    <select
                      value={txStage}
                      onChange={(e) => setTxStage(e.target.value as PaymentStage)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {(Object.keys(STAGE_LABELS) as PaymentStage[]).map((st) => (
                        <option key={st} value={st}>
                          {STAGE_LABELS[st]}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-700">Контрагент / Кому</span>
                    <input
                      type="text"
                      value={txCounterparty}
                      onChange={(e) => setTxCounterparty(e.target.value)}
                      placeholder="Напр., Repsol / Орендодавець"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </label>
                )}

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Спосіб оплати</span>
                  <select
                    value={txMethod}
                    onChange={(e) => setTxMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="bank">Банківський переказ / Рахунок</option>
                    <option value="cash">Готівка</option>
                    <option value="card">Картка</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">Примітка</span>
                  <input
                    type="text"
                    value={txNotes}
                    onChange={(e) => setTxNotes(e.target.value)}
                    placeholder="Деталі платежу..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </label>

                <button
                  type="submit"
                  disabled={savingTx}
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
                >
                  {savingTx ? 'Збереження...' : '+ Записати операцію'}
                </button>
              </div>
            </form>
          )}

          <div className="flex flex-wrap gap-2.5">
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as 'all' | FinanceTxType)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm"
            >
              <option value="all">Усі типи операцій</option>
              <option value="income">Лише доходи клієнтів</option>
              <option value="project_expense">Лише витрати по об’єктах</option>
              {access.canViewMarginsAndOverhead && (
                <option value="overhead_expense">Лише загальні витрати фірми</option>
              )}
            </select>

            <select
              value={filterProject}
              onChange={(e) => setFilterProject(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm"
            >
              <option value="">Усі об’єкти</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-3 font-semibold">Дата</th>
                  <th className="py-2.5 px-3 font-semibold">Тип / Етап</th>
                  <th className="py-2.5 px-3 font-semibold">Об’єкт / Стаття</th>
                  <th className="py-2.5 px-3 font-semibold">Сума</th>
                  <th className="py-2.5 px-3 font-semibold">Примітка</th>
                  <th className="py-2.5 px-3 font-semibold"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Фінансових записів поки немає.
                    </td>
                  </tr>
                ) : (
                  visibleTransactions.map((tx) => {
                    const proj = tx.project_id ? projectMap.get(tx.project_id) : null
                    return (
                      <tr key={tx.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 text-xs text-slate-600">{tx.tx_date}</td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md text-xs font-medium ${
                              tx.tx_type === 'income'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {TX_TYPE_LABELS[tx.tx_type]}
                          </span>
                          {tx.tx_type === 'income' && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {STAGE_LABELS[tx.payment_stage]}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-800">
                          {proj ? proj.title : tx.category}
                        </td>
                        <td
                          className={`py-2.5 px-3 font-bold ${
                            tx.tx_type === 'income' ? 'text-emerald-700' : 'text-slate-900'
                          }`}
                        >
                          {tx.tx_type === 'income' ? '+' : '-'}
                          {formatMoney(tx.amount, tx.currency)}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-600">
                          {tx.notes || tx.counterparty || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {access.canEdit && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteTx(tx.id)}
                              className="text-xs text-red-600 hover:underline cursor-pointer"
                            >
                              Видалити
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'budgets' ? (
        <form
          onSubmit={handleSaveBudget}
          className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5 space-y-4"
        >
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Кошторис / сума договору по об’єкту або швидкій заявці
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block space-y-1 lg:col-span-2">
              <span className="text-xs font-medium text-slate-700">Об’єкт / Заявка *</span>
              <select
                value={budgetProjectId}
                onChange={(e) => setBudgetProjectId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Сума договору (клієнту)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={contractAmount}
                onChange={(e) => setContractAmount(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Валюта кошторису</span>
              <select
                value={budgetCurrency}
                onChange={(e) => setBudgetCurrency(e.target.value as CurrencyCode)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
              >
                <option value="EUR">EUR (€)</option>
                <option value="USD">USD ($)</option>
                <option value="UAH">UAH (₴)</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">План: матеріали</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={estMaterials}
                onChange={(e) => setEstMaterials(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">План: роботи</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={estLabor}
                onChange={(e) => setEstLabor(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </label>

            <button
              type="submit"
              disabled={savingBudget || !access.canEdit}
              className="w-full px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
            >
              {savingBudget ? 'Збереження...' : 'Зберегти кошторис'}
            </button>
          </div>
        </form>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
          <div className="text-sm font-bold text-slate-900">
            Зведений звіт прибутків та збитків фірми (P&L у {displayCurrency})
          </div>
          <div className="divide-y divide-slate-100 text-xs sm:text-sm">
            <div className="py-2 flex justify-between">
              <span className="text-slate-600">Загальний дохід від клієнтів</span>
              <span className="font-bold text-emerald-700">
                +{formatMoney(companyTotals.totalIncome, displayCurrency)}
              </span>
            </div>
            <div className="py-2 flex justify-between">
              <span className="text-slate-600">Списані матеріали зі складу (закупівельна ціна)</span>
              <span className="font-medium text-slate-900">
                -{formatMoney(companyTotals.totalWarehouseCost, displayCurrency)}
              </span>
            </div>
            {access.canViewSalaries && (
              <div className="py-2 flex justify-between">
                <span className="text-slate-600">Зарплата команди по об’єктах (табель)</span>
                <span className="font-medium text-slate-900">
                  -{formatMoney(companyTotals.totalLaborCost, displayCurrency)}
                </span>
              </div>
            )}
            <div className="py-2 flex justify-between">
              <span className="text-slate-600">Прямі витрати по об’єктах</span>
              <span className="font-medium text-slate-900">
                -{formatMoney(companyTotals.totalProjectExpense, displayCurrency)}
              </span>
            </div>
            <div className="py-2 flex justify-between">
              <span className="text-slate-600">Загальні витрати фірми (офіс, податки, пальне)</span>
              <span className="font-medium text-slate-900">
                -{formatMoney(companyTotals.totalOverhead, displayCurrency)}
              </span>
            </div>
            <div className="py-3 flex justify-between text-base font-bold">
              <span>Чистий прибуток компанії</span>
              <span
                className={
                  companyTotals.netProfit >= 0 ? 'text-emerald-800' : 'text-red-700'
                }
              >
                {formatMoney(companyTotals.netProfit, displayCurrency)}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}