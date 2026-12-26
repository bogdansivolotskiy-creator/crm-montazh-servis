import { useCallback, useEffect, useMemo, useState } from 'react'
import type { RolePermissions } from '../constants/roles'
import {
  LOCALE_TEMPLATES,
  createCrmDocument,
  deleteCrmDocument,
  fetchDocumentsBundle,
  fetchProjectMaterialsForDoc,
  getDocumentAccess,
  updateCrmDocumentStatus,
  uploadDocumentFile,
  type CrmDocumentRow,
  type DocLocaleFormat,
  type DocStatus,
  type DocType,
  type DocumentLineItem,
  type PartyDetails,
} from '../services/documentService'
import { formatMoney, type CurrencyCode } from '../services/financeService'

interface DocumentsSectionProps {
  currentUserId?: string
  userRole?: string
  userName?: string
  companyId?: string | null
  effectivePermissions?: RolePermissions | null
}

const STATUS_META: Record<DocStatus, { label: string; badge: string }> = {
  draft: { label: 'Чернетка', badge: 'bg-slate-100 text-slate-700' },
  sent: { label: 'Відправлено клієнту', badge: 'bg-blue-100 text-blue-800' },
  signed: { label: 'Підписано', badge: 'bg-emerald-100 text-emerald-800' },
  paid: { label: 'Оплачено / Закрито', badge: 'bg-purple-100 text-purple-800' },
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function generateDocNumber(locale: DocLocaleFormat, docType: DocType): string {
  const year = new Date().getFullYear()
  const rand = Math.floor(1000 + Math.random() * 9000)
  const prefixMap: Record<DocLocaleFormat, Record<DocType, string>> = {
    ES: { act: 'PT', estimate: 'PRES', contract: 'CONT', report: 'INF', uploaded_file: 'DOC' },
    UA: { act: 'АКТ', estimate: 'КОШ', contract: 'ДОГ', report: 'ЗВТ', uploaded_file: 'ДОК' },
  }
  return `${prefixMap[locale][docType]}-${year}-${rand}`
}

export default function DocumentsSection({
  currentUserId,
  userRole = 'technician',
  userName = 'Користувач',
  companyId = null,
  effectivePermissions,
}: DocumentsSectionProps) {
  const access = useMemo(() => {
    const base = getDocumentAccess(userRole)
    const docLevel = effectivePermissions?.documents
    const canView = docLevel ? docLevel !== 'none' : true
    const canCreateAndEdit =
      docLevel === 'full' || docLevel === 'own' ? true : base.canCreateAndEdit
    const canDelete =
      effectivePermissions?.can_delete_records !== undefined
        ? Boolean(effectivePermissions.can_delete_records) && base.canDelete
        : base.canDelete

    return {
      ...base,
      canView,
      canCreateAndEdit,
      canDelete,
    }
  }, [userRole, effectivePermissions])

  const [tab, setTab] = useState<'list' | 'builder' | 'upload'>('list')
  const [documents, setDocuments] = useState<CrmDocumentRow[]>([])
  const [projects, setProjects] = useState<
    Array<{ id: string; title: string; kind: string; client_id?: string | null }>
  >([])
  const [clients, setClients] = useState<
    Array<{ id: string; name: string; phone: string; address: string; tax_id: string }>
  >([])

  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const [filterLocale, setFilterLocale] = useState<'all' | DocLocaleFormat>('all')
  const [filterProject, setFilterProject] = useState('')
  const [previewDoc, setPreviewDoc] = useState<CrmDocumentRow | null>(null)

  // Конструктор документа (ES / UA)
  const [localeFormat, setLocaleFormat] = useState<DocLocaleFormat>('ES')
  const [docType, setDocType] = useState<DocType>('act')
  const [docNumber, setDocNumber] = useState(() => generateDocNumber('ES', 'act'))
  const [docDate, setDocDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [projectId, setProjectId] = useState('')
  const [clientId, setClientId] = useState('')
  const [docTitle, setDocTitle] = useState('')
  const [currency, setCurrency] = useState<CurrencyCode>('EUR')
  const [vatRate, setVatRate] = useState<number>(21)
  const [companyDetails, setCompanyDetails] = useState<PartyDetails>(
    LOCALE_TEMPLATES.ES.defaultCompany
  )
  const [clientDetails, setClientDetails] = useState<PartyDetails>({
    name: '',
    taxId: '',
    address: '',
    phone: '',
    iban: '',
  })
  const [lineItems, setLineItems] = useState<DocumentLineItem[]>([
    { name: '', unit: 'ud', quantity: 1, unit_price: 0 },
  ])
  const [termsText, setTermsText] = useState(LOCALE_TEMPLATES.ES.defaultTerms.act)
  const [savingDoc, setSavingDoc] = useState(false)

  // Швидке завантаження файлу / фото підписаного акта
  const [uploadProjectId, setUploadProjectId] = useState('')
  const [uploadLocale, setUploadLocale] = useState<DocLocaleFormat>('ES')
  const [uploadTitle, setUploadTitle] = useState('')
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [uploadingFile, setUploadingFile] = useState(false)

  const loadAll = useCallback(async () => {
    setLoading(true)
    setErrorMsg(null)
    try {
      const bundle = await fetchDocumentsBundle(companyId)
      setDocuments(bundle.documents)
      setProjects(bundle.projects)
      setClients(bundle.clients)

      const firstProj = bundle.projects[0]?.id || ''
      setProjectId((prev) => prev || firstProj)
      setUploadProjectId((prev) => prev || firstProj)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка завантаження документів')
    } finally {
      setLoading(false)
    }
  }, [companyId])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  function switchLocaleFormat(nextLocale: DocLocaleFormat) {
    const tpl = LOCALE_TEMPLATES[nextLocale]
    const defaultUnit = nextLocale === 'ES' ? 'ud' : 'шт'
    setLocaleFormat(nextLocale)
    setCurrency(tpl.defaultCurrency)
    setVatRate(tpl.defaultVat)
    setCompanyDetails(tpl.defaultCompany)
    setDocNumber(generateDocNumber(nextLocale, docType))
    if (docType !== 'uploaded_file') {
      setTermsText(tpl.defaultTerms[docType])
    }
    setLineItems((prev) =>
      prev.map((l) => {
        const u = l.unit.trim()
        return {
          ...l,
          unit: !u || u === 'ud' || u === 'шт' ? defaultUnit : l.unit,
        }
      })
    )
  }

  function handleDocTypeChange(nextType: DocType) {
    setDocType(nextType)
    setDocNumber(generateDocNumber(localeFormat, nextType))
    if (nextType !== 'uploaded_file') {
      setTermsText(LOCALE_TEMPLATES[localeFormat].defaultTerms[nextType])
    }
  }

  function handleClientSelect(selectedClientId: string) {
    setClientId(selectedClientId)
    const c = clients.find((x) => x.id === selectedClientId)
    if (c) {
      setClientDetails({
        name: c.name,
        taxId: c.tax_id,
        address: c.address,
        phone: c.phone,
        iban: '',
      })
    }
  }

  async function handlePullProjectMaterials() {
    if (!projectId) return
    setErrorMsg(null)
    setStatusMsg(null)
    try {
      const pulled = await fetchProjectMaterialsForDoc(projectId)
      if (pulled.length === 0) {
        setStatusMsg('По цьому об’єкту ще немає списаних матеріалів зі складу')
        return
      }
      setLineItems((prev) => {
        const nonEmpty = prev.filter((x) => x.name.trim())
        return [...nonEmpty, ...pulled]
      })
      setStatusMsg(`Підтягнуто ${pulled.length} позицій матеріалів зі складу`)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка завантаження матеріалів зі складу')
    }
  }

  const builderTotals = useMemo(() => {
    const subtotal = lineItems.reduce(
      (acc, l) => acc + Number(l.quantity || 0) * Number(l.unit_price || 0),
      0
    )
    const vat = (subtotal * Number(vatRate || 0)) / 100
    return {
      subtotal,
      vat,
      total: subtotal + vat,
    }
  }, [lineItems, vatRate])

  async function handleSaveDocument(e: React.FormEvent) {
    e.preventDefault()
    setErrorMsg(null)
    setStatusMsg(null)
    setSavingDoc(true)
    try {
      const cleanLines = lineItems.filter((l) => l.name.trim())
      const proj = projects.find((p) => p.id === projectId)
      const fallbackTitle = `${LOCALE_TEMPLATES[localeFormat].docTypeLabels[docType]} · ${
        proj?.title || docNumber
      }`

      const created = await createCrmDocument({
        company_id: companyId,
        doc_number: docNumber,
        doc_type: docType,
        locale_format: localeFormat,
        status: 'draft',
        project_id: projectId || null,
        client_id: clientId || null,
        title: docTitle.trim() || fallbackTitle,
        doc_date: docDate,
        currency,
        vat_rate: vatRate,
        company_details: companyDetails,
        client_details: clientDetails,
        line_items: cleanLines,
        terms_text: termsText,
        created_by: currentUserId || null,
        created_by_name: userName,
      })

      setDocTitle('')
      setDocNumber(generateDocNumber(localeFormat, docType))
      setPreviewDoc(created)
      setTab('list')
      setStatusMsg(`Документ ${created.doc_number} сформовано`)
      await loadAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка створення документа')
    } finally {
      setSavingDoc(false)
    }
  }

  async function handleUploadSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!uploadFile) return
    setErrorMsg(null)
    setStatusMsg(null)
    setUploadingFile(true)
    try {
      const uploaded = await uploadDocumentFile(uploadFile, companyId)
      const created = await createCrmDocument({
        company_id: companyId,
        doc_number: generateDocNumber(uploadLocale, 'uploaded_file'),
        doc_type: 'uploaded_file',
        locale_format: uploadLocale,
        status: 'signed',
        project_id: uploadProjectId || null,
        title: uploadTitle.trim() || uploadFile.name,
        doc_date: new Date().toISOString().slice(0, 10),
        currency: uploadLocale === 'ES' ? 'EUR' : 'UAH',
        vat_rate: 0,
        company_details: LOCALE_TEMPLATES[uploadLocale].defaultCompany,
        client_details: { name: '', taxId: '', address: '', phone: '', iban: '' },
        line_items: [],
        file_url: uploaded.url,
        file_name: uploadFile.name,
        created_by: currentUserId || null,
        created_by_name: userName,
      })

      setUploadTitle('')
      setUploadFile(null)
      setTab('list')
      setStatusMsg(`Файл «${created.title}» прикріплено до бази`)
      await loadAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка завантаження файлу')
    } finally {
      setUploadingFile(false)
    }
  }

  async function handleStatusChange(id: string, nextStatus: DocStatus) {
    setErrorMsg(null)
    setStatusMsg(null)
    try {
      await updateCrmDocumentStatus(id, nextStatus)
      setDocuments((prev) => prev.map((d) => (d.id === id ? { ...d, status: nextStatus } : d)))
      if (previewDoc?.id === id) {
        setPreviewDoc({ ...previewDoc, status: nextStatus })
      }
      setStatusMsg('Статус документа оновлено')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка оновлення статусу')
    }
  }

  async function handleDelete(id: string) {
    setErrorMsg(null)
    setStatusMsg(null)
    try {
      await deleteCrmDocument(id)
      if (previewDoc?.id === id) setPreviewDoc(null)
      setStatusMsg('Документ видалено')
      await loadAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка видалення документа')
    }
  }

  const projectMap = useMemo(() => {
    const m = new Map<string, string>()
    for (const p of projects) m.set(p.id, p.title)
    return m
  }, [projects])

  const visibleDocuments = useMemo(() => {
    return documents.filter((d) => {
      if (filterLocale !== 'all' && d.locale_format !== filterLocale) return false
      if (filterProject && d.project_id !== filterProject) return false
      return true
    })
  }, [documents, filterLocale, filterProject])

  function printDocumentSheet(doc: CrmDocumentRow) {
    const tpl = LOCALE_TEMPLATES[doc.locale_format]
    const lbl = tpl.printLabels
    const titleLabel = tpl.docTypeLabels[doc.doc_type]
    const win = window.open('', '_blank', 'width=900,height=1100')
    if (!win) return

    const rowsHtml = (doc.line_items || [])
      .map((item, i) => {
        const sum = Number(item.quantity || 0) * Number(item.unit_price || 0)
        return `
          <tr>
            <td>${i + 1}</td>
            <td>${escapeHtml(item.name)}</td>
            <td>${escapeHtml(item.unit)}</td>
            <td style="text-align:right">${escapeHtml(item.quantity)}</td>
            <td style="text-align:right">${escapeHtml(formatMoney(item.unit_price, doc.currency))}</td>
            <td style="text-align:right"><b>${escapeHtml(formatMoney(sum, doc.currency))}</b></td>
          </tr>
        `
      })
      .join('')

    const projectName = doc.project_id ? projectMap.get(doc.project_id) || '' : ''

    win.document.write(`
      <!doctype html>
      <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(doc.doc_number)} — ${escapeHtml(doc.title)}</title>
        <style>
          body { font-family: Arial, sans-serif; color: #0f172a; padding: 32px; font-size: 13px; }
          .header { display: flex; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 20px; }
          .doc-title { font-size: 20px; font-weight: bold; }
          .parties { display: flex; gap: 24px; margin-bottom: 20px; }
          .box { flex: 1; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; }
          .box h4 { margin: 0 0 8px; font-size: 11px; color: #475569; letter-spacing: 0.05em; }
          table { width: 100%; border-collapse: collapse; margin-top: 12px; }
          th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; }
          th { background: #f1f5f9; }
          .totals { width: 320px; margin-left: auto; margin-top: 16px; }
          .totals div { display: flex; justify-content: space-between; padding: 4px 0; }
          .totals .grand { font-size: 16px; font-weight: bold; border-top: 2px solid #0f172a; padding-top: 8px; margin-top: 4px; }
          .terms { margin-top: 20px; padding: 12px; background: #f8fafc; border-radius: 8px; font-size: 12px; }
          .signs { display: flex; justify-content: space-between; margin-top: 48px; gap: 40px; }
          .sign-col { flex: 1; border-top: 1px solid #0f172a; padding-top: 8px; font-size: 12px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="doc-title">${escapeHtml(titleLabel)}</div>
            <div><b>№ ${escapeHtml(doc.doc_number)}</b> · ${escapeHtml(doc.doc_date)}</div>
          </div>
          <div style="text-align:right">
            <b>${doc.locale_format === 'ES' ? 'ESPAÑA' : 'УКРАЇНА'}</b><br/>
            ${escapeHtml(projectName)}
          </div>
        </div>

        <div class="parties">
          <div class="box">
            <h4>${escapeHtml(lbl.executor)}</h4>
            <div><b>${escapeHtml(doc.company_details?.name || '')}</b></div>
            <div>${escapeHtml(lbl.taxIdLabel)}: ${escapeHtml(doc.company_details?.taxId || '—')}</div>
            <div>${escapeHtml(lbl.addressLabel)}: ${escapeHtml(doc.company_details?.address || '—')}</div>
            <div>Tel: ${escapeHtml(doc.company_details?.phone || '—')}</div>
            <div>${escapeHtml(lbl.ibanLabel)}: ${escapeHtml(doc.company_details?.iban || '—')}</div>
          </div>
          <div class="box">
            <h4>${escapeHtml(lbl.client)}</h4>
            <div><b>${escapeHtml(doc.client_details?.name || '—')}</b></div>
            <div>${escapeHtml(lbl.taxIdLabel)}: ${escapeHtml(doc.client_details?.taxId || '—')}</div>
            <div>${escapeHtml(lbl.addressLabel)}: ${escapeHtml(doc.client_details?.address || '—')}</div>
            <div>Tel: ${escapeHtml(doc.client_details?.phone || '—')}</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>${escapeHtml(lbl.colNo)}</th>
              <th>${escapeHtml(lbl.colName)}</th>
              <th>${escapeHtml(lbl.colUnit)}</th>
              <th style="text-align:right">${escapeHtml(lbl.colQty)}</th>
              <th style="text-align:right">${escapeHtml(lbl.colPrice)}</th>
              <th style="text-align:right">${escapeHtml(lbl.colSum)}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>

        <div class="totals">
          <div><span>${escapeHtml(lbl.baseLabel)}:</span><span>${escapeHtml(formatMoney(doc.subtotal_amount, doc.currency))}</span></div>
          <div><span>${escapeHtml(lbl.vatLabel)} (${escapeHtml(doc.vat_rate)}%):</span><span>${escapeHtml(formatMoney(doc.vat_amount, doc.currency))}</span></div>
          <div class="grand"><span>${escapeHtml(lbl.totalLabel)}:</span><span>${escapeHtml(formatMoney(doc.total_amount, doc.currency))}</span></div>
        </div>

        ${doc.terms_text ? `<div class="terms">${escapeHtml(doc.terms_text)}</div>` : ''}

        <div class="signs">
          <div class="sign-col">${escapeHtml(lbl.signExecutor)}</div>
          <div class="sign-col">${escapeHtml(lbl.signClient)}</div>
        </div>
        <script>window.onload = function() { window.print(); }</script>
      </body>
      </html>
    `)
    win.document.close()
  }

  if (!access.canView) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        Доступ до розділу «Документи» закрито для вашої ролі ({userRole}).
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Документи · Формати Іспанія (ES) та Україна (UA)
          </h2>
          <p className="text-xs text-slate-500">
            Акти, кошториси, договори, друк у PDF та зберігання підписаних скан-копій по об’єктах
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
          <button
            type="button"
            onClick={() => setTab('list')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
              tab === 'list'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'text-slate-700 hover:bg-white/70'
            }`}
          >
            Реєстр документів ({documents.length})
          </button>

          {access.canCreateAndEdit && (
            <>
              <button
                type="button"
                onClick={() => setTab('builder')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                  tab === 'builder'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-700 hover:bg-white/70'
                }`}
              >
                + Створити (ES / UA)
              </button>

              <button
                type="button"
                onClick={() => setTab('upload')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                  tab === 'upload'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-700 hover:bg-white/70'
                }`}
              >
                Завантажити скан / PDF
              </button>
            </>
          )}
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
        <div className="py-10 text-center text-sm text-slate-500">Завантаження документів...</div>
      ) : tab === 'builder' && access.canCreateAndEdit ? (
        <form
          onSubmit={handleSaveDocument}
          className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              1. Оберіть правовий формат документа
            </div>
            <div className="flex gap-2">
              {(['ES', 'UA'] as DocLocaleFormat[]).map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => switchLocaleFormat(loc)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    localeFormat === loc
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {LOCALE_TEMPLATES[loc].badge}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Тип документа</span>
              <select
                value={docType}
                onChange={(e) => handleDocTypeChange(e.target.value as DocType)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {(['act', 'estimate', 'contract', 'report'] as DocType[]).map((t) => (
                  <option key={t} value={t}>
                    {LOCALE_TEMPLATES[localeFormat].docTypeLabels[t]}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Номер документа</span>
              <input
                type="text"
                required
                value={docNumber}
                onChange={(e) => setDocNumber(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-mono"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Дата</span>
              <input
                type="date"
                value={docDate}
                onChange={(e) => setDocDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">
                {localeFormat === 'ES' ? 'Валюта та IVA (%)' : 'Валюта та ПДВ (%)'}
              </span>
              <div className="flex gap-1.5">
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm font-semibold"
                >
                  <option value="EUR">EUR €</option>
                  <option value="UAH">UAH ₴</option>
                  <option value="USD">USD $</option>
                </select>
                <input
                  type="number"
                  min="0"
                  max="50"
                  step="1"
                  value={vatRate}
                  onChange={(e) => setVatRate(Number(e.target.value) || 0)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm"
                  placeholder={localeFormat === 'ES' ? '21%' : '0%'}
                />
              </div>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Об’єкт / Швидка заявка</span>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">— Без прив’язки —</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.kind})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Клієнт із бази</span>
              <select
                value={clientId}
                onChange={(e) => handleClientSelect(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">— Обрати клієнта або ввести вручну нижче —</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.tax_id ? `(${c.tax_id})` : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
              <div className="text-xs font-bold text-slate-700">
                {LOCALE_TEMPLATES[localeFormat].printLabels.executor}
              </div>
              <input
                type="text"
                value={companyDetails.name}
                onChange={(e) => setCompanyDetails({ ...companyDetails, name: e.target.value })}
                placeholder="Назва компанії / ФОП / Autónomo"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={companyDetails.taxId}
                  onChange={(e) => setCompanyDetails({ ...companyDetails, taxId: e.target.value })}
                  placeholder={localeFormat === 'ES' ? 'NIF / CIF' : 'ЄДРПОУ / ІПН'}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={companyDetails.iban}
                  onChange={(e) => setCompanyDetails({ ...companyDetails, iban: e.target.value })}
                  placeholder="IBAN"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <input
                type="text"
                value={companyDetails.address}
                onChange={(e) => setCompanyDetails({ ...companyDetails, address: e.target.value })}
                placeholder="Адреса / Dirección"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
              <div className="text-xs font-bold text-slate-700">
                {LOCALE_TEMPLATES[localeFormat].printLabels.client}
              </div>
              <input
                type="text"
                value={clientDetails.name}
                onChange={(e) => setClientDetails({ ...clientDetails, name: e.target.value })}
                placeholder="ПІБ або компанія замовника"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={clientDetails.taxId}
                  onChange={(e) => setClientDetails({ ...clientDetails, taxId: e.target.value })}
                  placeholder={localeFormat === 'ES' ? 'DNI / NIE / CIF' : 'ЄДРПОУ / ІПН'}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={clientDetails.phone}
                  onChange={(e) => setClientDetails({ ...clientDetails, phone: e.target.value })}
                  placeholder="Телефон"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <input
                type="text"
                value={clientDetails.address}
                onChange={(e) => setClientDetails({ ...clientDetails, address: e.target.value })}
                placeholder="Адреса об’єкта / Dirección de obra"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">
                Позиції робіт та матеріалів (клієнтська ціна)
              </span>
              <div className="flex gap-2">
                {projectId && (
                  <button
                    type="button"
                    onClick={() => void handlePullProjectMaterials()}
                    className="px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium hover:bg-emerald-100 cursor-pointer"
                  >
                    + Підтягнути матеріали зі Складу по об’єкту
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setLineItems((prev) => [
                      ...prev,
                      {
                        name: '',
                        unit: localeFormat === 'ES' ? 'ud' : 'шт',
                        quantity: 1,
                        unit_price: 0,
                      },
                    ])
                  }
                  className="px-3 py-1 rounded-lg border border-slate-300 text-xs font-medium hover:bg-slate-50 cursor-pointer"
                >
                  + Додати рядок
                </button>
              </div>
            </div>

            {lineItems.map((line, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center border-t border-slate-100 pt-2"
              >
                <input
                  type="text"
                  required
                  value={line.name}
                  onChange={(e) =>
                    setLineItems((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                    )
                  }
                  placeholder="Назва роботи або матеріалу *"
                  className="sm:col-span-6 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={line.unit}
                  onChange={(e) =>
                    setLineItems((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x))
                    )
                  }
                  placeholder="Од."
                  className="sm:col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="number"
                  min="0.001"
                  step="any"
                  value={line.quantity}
                  onChange={(e) =>
                    setLineItems((prev) =>
                      prev.map((x, i) =>
                        i === idx ? { ...x, quantity: Number(e.target.value) || 0 } : x
                      )
                    )
                  }
                  placeholder="К-сть"
                  className="sm:col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <div className="sm:col-span-2 flex items-center gap-1">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={line.unit_price}
                    onChange={(e) =>
                      setLineItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, unit_price: Number(e.target.value) || 0 } : x
                        )
                      )
                    }
                    placeholder="Ціна"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  {lineItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setLineItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="px-2 py-1 text-xs text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                      aria-label="Видалити рядок"
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>
            ))}

            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-end justify-between gap-4">
              <label className="block flex-1 min-w-[240px] space-y-1">
                <span className="text-xs font-medium text-slate-700">Назва документа (опційно)</span>
                <input
                  type="text"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Наприклад: Акт виконаних робіт — Вілла 14"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </label>

              <div className="text-right text-xs space-y-0.5 min-w-[210px]">
                <div className="text-slate-500">
                  База: <b>{formatMoney(builderTotals.subtotal, currency)}</b>
                </div>
                <div className="text-slate-500">
                  {localeFormat === 'ES' ? 'IVA' : 'ПДВ'} ({vatRate}%):{' '}
                  <b>{formatMoney(builderTotals.vat, currency)}</b>
                </div>
                <div className="text-sm font-bold text-slate-900">
                  Разом: {formatMoney(builderTotals.total, currency)}
                </div>
              </div>
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Умови / примітки</span>
            <textarea
              rows={3}
              value={termsText}
              onChange={(e) => setTermsText(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            />
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTab('list')}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Скасувати
            </button>
            <button
              type="submit"
              disabled={savingDoc}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {savingDoc ? 'Збереження...' : 'Зберегти документ'}
            </button>
          </div>
        </form>
      ) : tab === 'upload' && access.canCreateAndEdit ? (
        <form
          onSubmit={handleUploadSubmit}
          className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5 space-y-4 max-w-2xl"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Формат</span>
              <select
                value={uploadLocale}
                onChange={(e) => setUploadLocale(e.target.value as DocLocaleFormat)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ES">ES (EUR)</option>
                <option value="UA">UA (UAH)</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Об’єкт</span>
              <select
                value={uploadProjectId}
                onChange={(e) => setUploadProjectId(e.target.value)}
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
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Назва скан-копії</span>
            <input
              type="text"
              value={uploadTitle}
              onChange={(e) => setUploadTitle(e.target.value)}
              placeholder="Наприклад: Підписаний акт приймання"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Файл (PDF / фото)</span>
            <input
              type="file"
              required
              accept=".pdf,image/*"
              onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            />
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTab('list')}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 cursor-pointer"
            >
              Скасувати
            </button>
            <button
              type="submit"
              disabled={uploadingFile || !uploadFile}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {uploadingFile ? 'Завантаження...' : 'Завантажити до бази'}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <select
              value={filterLocale}
              onChange={(e) => setFilterLocale(e.target.value as 'all' | DocLocaleFormat)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
            >
              <option value="all">Усі формати</option>
              <option value="ES">ES (Іспанія)</option>
              <option value="UA">UA (Україна)</option>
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

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl bg-white">
            {visibleDocuments.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">Документів поки немає</div>
            ) : (
              visibleDocuments.map((doc) => {
                const st = STATUS_META[doc.status] || STATUS_META.draft
                return (
                  <div
                    key={doc.id}
                    className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-sm"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-slate-500">{doc.doc_number}</span>
                        <span className="font-semibold text-slate-900">{doc.title}</span>
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold">
                          {doc.locale_format}
                        </span>
                        <span className={`text-[11px] px-2 py-0.5 rounded-md font-medium ${st.badge}`}>
                          {st.label}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500">
                        {doc.doc_date}
                        {doc.project_id ? ` · ${projectMap.get(doc.project_id) || 'Об’єкт'}` : ''}
                        {doc.doc_type !== 'uploaded_file'
                          ? ` · ${formatMoney(doc.total_amount, doc.currency)}`
                          : ''}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {doc.file_url ? (
                        <a
                          href={doc.file_url}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium hover:bg-slate-50"
                        >
                          Відкрити файл
                        </a>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setPreviewDoc(doc)}
                            className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium hover:bg-slate-50 cursor-pointer"
                          >
                            Перегляд
                          </button>
                          <button
                            type="button"
                            onClick={() => printDocumentSheet(doc)}
                            className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-medium cursor-pointer"
                          >
                            PDF / Друк
                          </button>
                        </>
                      )}

                      {access.canCreateAndEdit && (
                        <select
                          value={doc.status}
                          onChange={(e) =>
                            void handleStatusChange(doc.id, e.target.value as DocStatus)
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                        >
                          {Object.entries(STATUS_META).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v.label}
                            </option>
                          ))}
                        </select>
                      )}

                      {access.canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(doc.id)}
                          className="px-2.5 py-1 rounded-lg text-xs text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          Видалити
                        </button>
                      )}
                    </div>
                  </div>
                )
              })
            )}
          </div>

          {previewDoc && (
            <div className="rounded-2xl border border-slate-300 bg-slate-50 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900">
                    {previewDoc.doc_number} · {previewDoc.title}
                  </div>
                  <div className="text-xs text-slate-500">
                    {previewDoc.locale_format} · {previewDoc.doc_date} · Разом:{' '}
                    {formatMoney(previewDoc.total_amount, previewDoc.currency)}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => printDocumentSheet(previewDoc)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium cursor-pointer"
                  >
                    Друк
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(null)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs cursor-pointer"
                  >
                    Закрити
                  </button>
                </div>
              </div>
              {previewDoc.terms_text && (
                <div className="text-xs text-slate-700 whitespace-pre-wrap rounded-xl bg-white border border-slate-200 p-3">
                  {previewDoc.terms_text}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
