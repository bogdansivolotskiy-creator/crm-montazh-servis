import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import {
  FUEL_TYPE_LABELS,
  MAINTENANCE_CATEGORY_LABELS,
  OWNERSHIP_LABELS,
  VEHICLE_CLASS_LABELS,
  EU_VEHICLE_PRESETS,
  buildSchedulesFromPreset,
  calculateNextItvDate,
  createDailyLog,
  createMaintenanceRecord,
  createRefuel,
  createVehicle,
  deleteDailyLog,
  deleteMaintenanceRecord,
  deleteRefuel,
  deleteVehicle,
  evaluateScheduleItem,
  fetchDailyLogsByMonth,
  fetchMaintenanceByVehicle,
  fetchRefuelsByMonth,
  fetchVehicles,
  getItvStatus,
  updateVehicle,
  uploadVehiclePhoto,
  type EuVehiclePreset,
  type FuelType,
  type MaintenanceCategory,
  type OwnershipType,
  type ServiceScheduleItem,
  type VehicleClass,
  type VehicleDailyLog,
  type VehicleMaintenance,
  type VehicleRecord,
  type VehicleRefuel,
} from '../services/vehicleService'

interface VehiclesSectionProps {
  currentUserId?: string
  isAdmin?: boolean
}

interface SimpleUser {
  id: string
  full_name: string
}

interface SimpleProject {
  id: string
  title: string
}

interface PhotoUploadButtonProps {
  id: string
  label: string
  buttonText: string
  file: File | null
  onChange: (file: File | null) => void
}

function PhotoUploadButton({
  id,
  label,
  buttonText,
  file,
  onChange,
}: PhotoUploadButtonProps) {
  return (
    <div className="space-y-1.5">
      <div className="text-xs font-medium text-slate-700">{label}</div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={id}
          type="file"
          accept="image/*"
          onChange={(e) => onChange(e.target.files?.[0] || null)}
          className="sr-only"
        />
        <label
          htmlFor={id}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-2xs transition cursor-pointer"
        >
          <span>{file ? 'Змінити фото' : buttonText}</span>
        </label>

        {file ? (
          <div className="flex items-center gap-2 text-xs text-slate-700 bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1.5 max-w-full">
            <span className="truncate max-w-[180px] font-medium">{file.name}</span>
            <button
              type="button"
              onClick={() => onChange(null)}
              className="text-red-600 hover:text-red-800 font-semibold cursor-pointer"
            >
              ×
            </button>
          </div>
        ) : (
          <span className="text-xs text-slate-400">Фото не вибрано</span>
        )}
      </div>
    </div>
  )
}

const CUSTOM_PRESETS_KEY = 'crm_custom_vehicle_presets_v1'

function loadCustomPresets(): EuVehiclePreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function persistCustomPreset(preset: EuVehiclePreset): EuVehiclePreset[] {
  const existing = loadCustomPresets()
  const norm = preset.label.trim().toLowerCase()
  const filtered = existing.filter((p) => p.label.trim().toLowerCase() !== norm)
  const next = [preset, ...filtered]
  try {
    localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(next))
  } catch {
    // ignore storage quota errors
  }
  return next
}

function getCurrentMonthKey(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10)
}

export default function VehiclesSection({
  currentUserId,
  isAdmin = false,
}: VehiclesSectionProps) {
  const [tab, setTab] = useState<'logs' | 'refuels' | 'maintenance' | 'fleet'>('logs')
  const [monthKey, setMonthKey] = useState(getCurrentMonthKey())

  const [customPresets, setCustomPresets] = useState<EuVehiclePreset[]>(() =>
    loadCustomPresets()
  )
  const allPresets = useMemo(
    () => [...customPresets, ...EU_VEHICLE_PRESETS],
    [customPresets]
  )

  const [vehicles, setVehicles] = useState<VehicleRecord[]>([])
  const [logs, setLogs] = useState<VehicleDailyLog[]>([])
  const [refuels, setRefuels] = useState<VehicleRefuel[]>([])
  const [maintenance, setMaintenance] = useState<VehicleMaintenance[]>([])
  const [users, setUsers] = useState<SimpleUser[]>([])
  const [projects, setProjects] = useState<SimpleProject[]>([])

  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const fleetFormRef = useRef<HTMLFormElement | null>(null)

  // --- Форма Пробіг Ранок / Вечір ---
  const [logVehicleId, setLogVehicleId] = useState('')
  const [logDriverId, setLogDriverId] = useState(currentUserId || '')
  const [logProjectId, setLogProjectId] = useState('')
  const [logDate, setLogDate] = useState(getTodayIso())
  const [morningOdo, setMorningOdo] = useState('0')
  const [eveningOdo, setEveningOdo] = useState('0')
  const [morningPhotoFile, setMorningPhotoFile] = useState<File | null>(null)
  const [eveningPhotoFile, setEveningPhotoFile] = useState<File | null>(null)
  const [avgConsumption, setAvgConsumption] = useState('6.5')
  const [fuelPricePerLiter, setFuelPricePerLiter] = useState('1.65')
  const [logNotes, setLogNotes] = useState('')
  const [savingLog, setSavingLog] = useState(false)

  // --- Форма Заправки (за чеком / квитанцією) ---
  const [refuelVehicleId, setRefuelVehicleId] = useState('')
  const [refuelDriverId, setRefuelDriverId] = useState(currentUserId || '')
  const [refuelProjectId, setRefuelProjectId] = useState('')
  const [refuelDate, setRefuelDate] = useState(getTodayIso())
  const [refuelOdo, setRefuelOdo] = useState('')
  const [refuelLiters, setRefuelLiters] = useState('')
  const [refuelCost, setRefuelCost] = useState('')
  const [receiptPhotoFile, setReceiptPhotoFile] = useState<File | null>(null)
  const [refuelNotes, setRefuelNotes] = useState('')
  const [savingRefuel, setSavingRefuel] = useState(false)

  // --- Форма ТО та ремонтів ---
  const [maintVehicleId, setMaintVehicleId] = useState('')
  const [maintCategory, setMaintCategory] = useState<MaintenanceCategory>('oil_filters')
  const [maintScheduleId, setMaintScheduleId] = useState('')
  const [maintTitle, setMaintTitle] = useState('')
  const [maintDate, setMaintDate] = useState(getTodayIso())
  const [maintOdo, setMaintOdo] = useState('0')
  const [maintCost, setMaintCost] = useState('0')
  const [maintIntervalKm, setMaintIntervalKm] = useState('12000')
  const [maintIntervalMonths, setMaintIntervalMonths] = useState('12')
  const [maintStation, setMaintStation] = useState('')
  const [maintNotes, setMaintNotes] = useState('')
  const [savingMaint, setSavingMaint] = useState(false)

  // --- Форма Додавання / Редагування авто ---
  const [editingVehicleId, setEditingVehicleId] = useState<string | null>(null)
  const [selectedPresetId, setSelectedPresetId] = useState(EU_VEHICLE_PRESETS[0].id)
  const [vehName, setVehName] = useState(
    `${EU_VEHICLE_PRESETS[0].make} ${EU_VEHICLE_PRESETS[0].model}`
  )
  const [vehPlate, setVehPlate] = useState('')
  const [vehOwnership, setVehOwnership] = useState<OwnershipType>('company')
  const [vehOwnerUserId, setVehOwnerUserId] = useState('')
  const [vehRatePerKm, setVehRatePerKm] = useState('0.25')
  const [vehFuelType, setVehFuelType] = useState<FuelType>(EU_VEHICLE_PRESETS[0].fuelType)
  const [vehClass, setVehClass] = useState<VehicleClass>(EU_VEHICLE_PRESETS[0].vehicleClass)
  const [vehFirstRegDate, setVehFirstRegDate] = useState('')
  const [vehLastItvDate, setVehLastItvDate] = useState('')
  const [vehConsumption, setVehConsumption] = useState(
    String(EU_VEHICLE_PRESETS[0].defaultConsumptionL100km)
  )
  const [vehCurrentOdo, setVehCurrentOdo] = useState('0')
  const [vehSchedules, setVehSchedules] = useState<ServiceScheduleItem[]>(() =>
    buildSchedulesFromPreset(EU_VEHICLE_PRESETS[0].id, 0, null)
  )
  const [vehNotes, setVehNotes] = useState('')
  const [savingVeh, setSavingVeh] = useState(false)

  // Вибране авто для перегляду графіка розходників та історії ТО
  const [inspectVehicleId, setInspectVehicleId] = useState('')

  const loadAll = useCallback(async () => {
    setLoading(true)
    setErrorMsg(null)
    try {
      const [
        vehList,
        monthLogs,
        monthRefuels,
        maintList,
        { data: profRows },
        { data: projRows },
      ] = await Promise.all([
        fetchVehicles(),
        fetchDailyLogsByMonth(monthKey),
        fetchRefuelsByMonth(monthKey),
        fetchMaintenanceByVehicle(),
        supabase.from('profiles').select('id, full_name').order('full_name'),
        supabase
          .from('projects')
          .select('id, title')
          .is('deleted_at', null)
          .order('title'),
      ])

      setVehicles(vehList)
      setLogs(monthLogs)
      setRefuels(monthRefuels)
      setMaintenance(maintList)
      setUsers(
        (profRows || []).map((u) => ({
          id: String(u.id),
          full_name: String(u.full_name || 'Без імені'),
        }))
      )
      setProjects(
        (projRows || []).map((p) => ({
          id: String(p.id),
          title: String(p.title || 'Без назви'),
        }))
      )

      const firstVehId = vehList[0]?.id || ''
      setLogVehicleId((prev) => prev || firstVehId)
      setRefuelVehicleId((prev) => prev || firstVehId)
      setMaintVehicleId((prev) => prev || firstVehId)
      setInspectVehicleId((prev) => prev || firstVehId)
      if (currentUserId) {
        setLogDriverId((prev) => prev || currentUserId)
        setRefuelDriverId((prev) => prev || currentUserId)
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Помилка завантаження модуля Транспорт')
    } finally {
      setLoading(false)
    }
  }, [monthKey, currentUserId])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const vehicleMap = useMemo(() => {
    const map = new Map<string, VehicleRecord>()
    for (const v of vehicles) map.set(v.id, v)
    return map
  }, [vehicles])

  const activeLogVehicle = vehicleMap.get(logVehicleId) || null

  function handleSelectLogVehicle(id: string) {
    setLogVehicleId(id)
    const v = vehicleMap.get(id)
    if (v) {
      setMorningOdo(String(v.current_odometer || 0))
      setEveningOdo(String(v.current_odometer || 0))
      if (v.default_consumption_l_100km > 0) {
        setAvgConsumption(String(v.default_consumption_l_100km))
      }
      if (v.ownership_type === 'employee' && v.owner_user_id) {
        setLogDriverId(v.owner_user_id)
      }
    }
  }

  function handleSelectMaintVehicle(id: string) {
    setMaintVehicleId(id)
    const v = vehicleMap.get(id)
    if (v) {
      setMaintOdo(String(v.current_odometer || 0))
      const firstSched = v.service_schedules[0]
      if (firstSched) {
        setMaintScheduleId(firstSched.id)
        setMaintCategory(firstSched.category)
        setMaintTitle(firstSched.label)
        setMaintIntervalKm(String(firstSched.intervalKm || 12000))
        setMaintIntervalMonths(String(firstSched.intervalMonths || 12))
      }
    }
  }

  function handleApplyPreset(presetId: string) {
    setSelectedPresetId(presetId)
    const preset = allPresets.find((p) => p.id === presetId)
    if (!preset) return
    if (preset.make || preset.model) {
      setVehName(`${preset.make} ${preset.model}`.trim())
    }
    setVehFuelType(preset.fuelType)
    setVehClass(preset.vehicleClass)
    setVehConsumption(String(preset.defaultConsumptionL100km))
    setVehSchedules(
      preset.schedules.map((s) => ({
        ...s,
        lastServiceOdometer:
          (Number(vehCurrentOdo) || 0) > 0 ? Number(vehCurrentOdo) || 0 : null,
        lastServiceDate: vehFirstRegDate || null,
      }))
    )
  }

  function startEditVehicle(v: VehicleRecord) {
    setEditingVehicleId(v.id)
    setVehName(v.name)
    setVehPlate(v.license_plate)
    setVehOwnership(v.ownership_type)
    setVehOwnerUserId(v.owner_user_id || '')
    setVehRatePerKm(String(v.rate_per_km || 0))
    setVehFuelType(v.fuel_type)
    setVehClass(v.vehicle_class)
    setVehFirstRegDate(v.first_registration_date || '')
    setVehLastItvDate(v.last_itv_date || '')
    setVehConsumption(String(v.default_consumption_l_100km || 0))
    setVehCurrentOdo(String(v.current_odometer || 0))
    setVehSchedules(
      v.service_schedules.length > 0
        ? v.service_schedules
        : buildSchedulesFromPreset(EU_VEHICLE_PRESETS[0].id, v.current_odometer || 0, null)
    )
    setVehNotes(v.notes || '')
    setErrorMsg(null)
    setStatusMsg(null)
    fleetFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function cancelEditVehicle() {
    setEditingVehicleId(null)
    const preset = EU_VEHICLE_PRESETS[0]
    setSelectedPresetId(preset.id)
    setVehName(`${preset.make} ${preset.model}`.trim())
    setVehPlate('')
    setVehOwnership('company')
    setVehOwnerUserId('')
    setVehRatePerKm('0.25')
    setVehFuelType(preset.fuelType)
    setVehClass(preset.vehicleClass)
    setVehFirstRegDate('')
    setVehLastItvDate('')
    setVehConsumption(String(preset.defaultConsumptionL100km))
    setVehCurrentOdo('0')
    setVehSchedules(buildSchedulesFromPreset(preset.id, 0, null))
    setVehNotes('')
  }

  function handleScheduleChange(
    id: string,
    field: 'intervalKm' | 'intervalMonths' | 'lastServiceOdometer' | 'lastServiceDate',
    value: string
  ) {
    setVehSchedules((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s
        if (field === 'intervalKm') return { ...s, intervalKm: Math.max(0, Number(value) || 0) }
        if (field === 'intervalMonths') {
          return { ...s, intervalMonths: Math.max(0, Number(value) || 0) }
        }
        if (field === 'lastServiceOdometer') {
          return {
            ...s,
            lastServiceOdometer: value.trim() === '' ? null : Math.max(0, Number(value) || 0),
          }
        }
        return { ...s, lastServiceDate: value.trim() === '' ? null : value }
      })
    )
  }

  const liveLogPreview = useMemo(() => {
    const m = Math.max(0, Number(morningOdo) || 0)
    const e = Math.max(0, Number(eveningOdo) || 0)
    const km = Math.max(0, e - m)
    const cons = Math.max(0, Number(avgConsumption) || 0)
    const priceL = Math.max(0, Number(fuelPricePerLiter) || 0)
    const isEmployee = activeLogVehicle?.ownership_type === 'employee'
    const rateKm = isEmployee
      ? Math.max(0, Number(activeLogVehicle?.rate_per_km) || 0)
      : 0

    const estLiters = (km / 100) * cons
    const estFuelCost = estLiters * priceL
    const kmPayout = km * rateKm

    return { km, estLiters, estFuelCost, kmPayout, isEmployee, rateKm }
  }, [
    morningOdo,
    eveningOdo,
    avgConsumption,
    fuelPricePerLiter,
    activeLogVehicle,
  ])

  const liveRefuelPricePerLiter = useMemo(() => {
    const l = Number(refuelLiters) || 0
    const c = Number(refuelCost) || 0
    if (l <= 0 || c <= 0) return 0
    return c / l
  }, [refuelLiters, refuelCost])

  const monthSummary = useMemo(() => {
    let totalKm = 0
    let calcFuelCost = 0
    let employeeKmPayout = 0

    for (const row of logs) {
      const km = Math.max(0, Number(row.evening_odometer) - Number(row.morning_odometer))
      const estCost =
        (km / 100) *
        Number(row.avg_consumption_l_100km || 0) *
        Number(row.fuel_price_per_liter || 0)
      const kmPay = km * Number(row.rate_per_km || 0)
      totalKm += km
      calcFuelCost += estCost
      employeeKmPayout += kmPay
    }

    const totalRefuelCost = refuels.reduce((acc, r) => acc + Number(r.total_cost || 0), 0)
    const totalRefuelLiters = refuels.reduce((acc, r) => acc + Number(r.liters || 0), 0)

    const employeeReceiptCost = refuels
      .filter((r) => vehicleMap.get(r.vehicle_id)?.ownership_type === 'employee')
      .reduce((acc, r) => acc + Number(r.total_cost || 0), 0)

    const diffFuel = totalRefuelCost - calcFuelCost

    return {
      totalKm,
      calcFuelCost,
      totalRefuelCost,
      totalRefuelLiters,
      diffFuel,
      employeeKmPayout,
      employeeReceiptCost,
      employeeTotalPayout: employeeKmPayout + employeeReceiptCost,
    }
  }, [logs, refuels, vehicleMap])

  async function handleAddDailyLog(e: React.FormEvent) {
    e.preventDefault()
    setErrorMsg(null)
    setStatusMsg(null)

    if (!logVehicleId) {
      setErrorMsg('Спочатку оберіть або додайте авто у вкладці «Автопарк»')
      return
    }

    const driver = users.find((u) => u.id === logDriverId)
    const proj = projects.find((p) => p.id === logProjectId)
    const veh = vehicleMap.get(logVehicleId)

    setSavingLog(true)
    try {
      let morningUrl: string | null = null
      let eveningUrl: string | null = null

      if (morningPhotoFile) {
        morningUrl = await uploadVehiclePhoto(morningPhotoFile, 'odometer-morning')
      }
      if (eveningPhotoFile) {
        eveningUrl = await uploadVehiclePhoto(eveningPhotoFile, 'odometer-evening')
      }

      await createDailyLog({
        vehicle_id: logVehicleId,
        driver_id: driver?.id || currentUserId || null,
        driver_name: driver?.full_name || 'Водій',
        project_id: proj?.id || null,
        project_title: proj?.title || null,
        log_date: logDate,
        morning_odometer: Number(morningOdo) || 0,
        evening_odometer: Number(eveningOdo) || 0,
        morning_photo_url: morningUrl,
        evening_photo_url: eveningUrl,
        avg_consumption_l_100km: Number(avgConsumption) || 0,
        fuel_price_per_liter: Number(fuelPricePerLiter) || 0,
        rate_per_km:
          veh?.ownership_type === 'employee' ? Number(veh.rate_per_km) || 0 : 0,
        notes: logNotes,
      })

      setMorningPhotoFile(null)
      setEveningPhotoFile(null)
      setLogNotes('')
      setStatusMsg('Щоденний пробіг та фото спідометра записано')
      await loadAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не вдалося записати пробіг')
    } finally {
      setSavingLog(false)
    }
  }

  async function handleAddRefuel(e: React.FormEvent) {
    e.preventDefault()
    setErrorMsg(null)
    setStatusMsg(null)

    if (!refuelVehicleId) {
      setErrorMsg('Оберіть авто для заправки')
      return
    }

    const driver = users.find((u) => u.id === refuelDriverId)
    const proj = projects.find((p) => p.id === refuelProjectId)

    setSavingRefuel(true)
    try {
      let receiptUrl: string | null = null
      if (receiptPhotoFile) {
        receiptUrl = await uploadVehiclePhoto(receiptPhotoFile, 'receipts')
      }

      await createRefuel({
        vehicle_id: refuelVehicleId,
        driver_id: driver?.id || currentUserId || null,
        driver_name: driver?.full_name || 'Водій',
        project_id: proj?.id || null,
        refuel_date: refuelDate,
        odometer_km: refuelOdo.trim() ? Number(refuelOdo) : null,
        liters: Number(refuelLiters) || 0,
        total_cost: Number(refuelCost) || 0,
        receipt_photo_url: receiptUrl,
        notes: refuelNotes,
      })

      setRefuelLiters('')
      setRefuelCost('')
      setRefuelOdo('')
      setReceiptPhotoFile(null)
      setRefuelNotes('')
      setStatusMsg('Заправку за чеком збережено')
      await loadAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не вдалося зберегти заправку')
    } finally {
      setSavingRefuel(false)
    }
  }

  async function handleAddMaintenance(e: React.FormEvent) {
    e.preventDefault()
    setErrorMsg(null)
    setStatusMsg(null)

    if (!maintVehicleId) {
      setErrorMsg('Оберіть авто')
      return
    }
    if (!maintTitle.trim()) {
      setErrorMsg('Вкажіть назву роботи або розходника')
      return
    }

    setSavingMaint(true)
    try {
      await createMaintenanceRecord({
        vehicle_id: maintVehicleId,
        category: maintCategory,
        title: maintTitle,
        service_date: maintDate,
        odometer_km: Number(maintOdo) || 0,
        cost: Number(maintCost) || 0,
        interval_km: maintIntervalKm.trim() ? Number(maintIntervalKm) : null,
        interval_months: maintIntervalMonths.trim() ? Number(maintIntervalMonths) : null,
        service_station: maintStation,
        notes: maintNotes,
        schedule_id: maintScheduleId || null,
      })

      setMaintCost('0')
      setMaintNotes('')
      setStatusMsg('Запис ТО / ремонту збережено, планову заміну перераховано')
      await loadAll()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не вдалося зберегти запис ТО')
    } finally {
      setSavingMaint(false)
    }
  }

  async function handleSaveVehicle(e: React.FormEvent) {
    e.preventDefault()
    setErrorMsg(null)
    setStatusMsg(null)

    if (!vehName.trim() || !vehPlate.trim()) {
      setErrorMsg('Вкажіть модель авто та державний номер')
      return
    }

    const owner = users.find((u) => u.id === vehOwnerUserId)
    const nextItv = calculateNextItvDate(
      vehFirstRegDate || null,
      vehClass,
      vehLastItvDate || null
    )

    setSavingVeh(true)
    try {
      if (editingVehicleId) {
        await updateVehicle(editingVehicleId, {
          name: vehName,
          license_plate: vehPlate,
          ownership_type: vehOwnership,
          owner_user_id: vehOwnership === 'employee' ? owner?.id || null : null,
          owner_name: vehOwnership === 'employee' ? owner?.full_name || null : null,
          rate_per_km: vehOwnership === 'employee' ? Number(vehRatePerKm) || 0 : 0,
          fuel_type: vehFuelType,
          vehicle_class: vehClass,
          first_registration_date: vehFirstRegDate || null,
          last_itv_date: vehLastItvDate || null,
          next_itv_date: nextItv,
          default_consumption_l_100km: Number(vehConsumption) || 0,
          current_odometer: Number(vehCurrentOdo) || 0,
          service_schedules: vehSchedules,
          notes: vehNotes.trim() || null,
        })

        setStatusMsg(`Дані авто ${vehName.trim()} (${vehPlate.trim().toUpperCase()}) оновлено`)
        cancelEditVehicle()
        await loadAll()
      } else {
        const cleanName = vehName.trim()
        const newPreset: EuVehiclePreset = {
          id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          label: `${cleanName} (${FUEL_TYPE_LABELS[vehFuelType]})`,
          make: cleanName,
          model: '',
          fuelType: vehFuelType,
          vehicleClass: vehClass,
          defaultConsumptionL100km: Math.max(0, Number(vehConsumption) || 0),
          schedules: vehSchedules.map(
            ({ lastServiceDate: _d, lastServiceOdometer: _o, ...rest }) => rest
          ),
        }
        const updatedPresets = persistCustomPreset(newPreset)
        setCustomPresets(updatedPresets)

        const created = await createVehicle({
          name: cleanName,
          license_plate: vehPlate,
          ownership_type: vehOwnership,
          owner_user_id: owner?.id || null,
          owner_name: owner?.full_name || null,
          rate_per_km: Number(vehRatePerKm) || 0,
          fuel_type: vehFuelType,
          vehicle_class: vehClass,
          first_registration_date: vehFirstRegDate || null,
          last_itv_date: vehLastItvDate || null,
          default_consumption_l_100km: Number(vehConsumption) || 0,
          current_odometer: Number(vehCurrentOdo) || 0,
          service_schedules: vehSchedules,
          notes: vehNotes,
        })

        cancelEditVehicle()
        setSelectedPresetId(newPreset.id)
        setInspectVehicleId(created.id)
        setLogVehicleId(created.id)
        setRefuelVehicleId(created.id)
        setMaintVehicleId(created.id)
        setStatusMsg(`Авто ${created.name} (${created.license_plate}) додано до автопарку та меню`)
        await loadAll()
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не вдалося зберегти авто')
    } finally {
      setSavingVeh(false)
    }
  }

  async function handleRecalcItv(v: VehicleRecord) {
    const nextItv = calculateNextItvDate(
      v.first_registration_date,
      v.vehicle_class,
      v.last_itv_date
    )
    if (!nextItv) {
      setErrorMsg('Спочатку вкажіть дату першої реєстрації авто для розрахунку ITV')
      return
    }
    await updateVehicle(v.id, { next_itv_date: nextItv })
    setStatusMsg(`Наступну дату ITV для ${v.license_plate} розраховано: ${nextItv}`)
    await loadAll()
  }

  const inspectedVehicle = vehicleMap.get(inspectVehicleId) || vehicles[0] || null
  const inspectedForecasts = useMemo(() => {
    if (!inspectedVehicle) return []
    return (inspectedVehicle.service_schedules || []).map((s) =>
      evaluateScheduleItem(s, inspectedVehicle.current_odometer || 0)
    )
  }, [inspectedVehicle])

  const inspectedMaintenance = useMemo(() => {
    if (!inspectedVehicle) return maintenance
    return maintenance.filter((m) => m.vehicle_id === inspectedVehicle.id)
  }, [maintenance, inspectedVehicle])

  const previewNextItv = useMemo(
    () => calculateNextItvDate(vehFirstRegDate || null, vehClass, vehLastItvDate || null),
    [vehFirstRegDate, vehClass, vehLastItvDate]
  )

  return (
    <div className="space-y-5">
      {/* Шапка та перемикач вкладок */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Транспорт, пробіг, заправки та ТО
          </h2>
          <p className="text-xs text-slate-500">
            Ранок/вечір з фото спідометра, середній розхід на 100 км, чеки заправок, авто працівників (тариф/км + чек) та ITV/ТО
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value || getCurrentMonthKey())}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm text-slate-800"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
        {(
          [
            ['logs', 'Пробіг Ранок / Вечір'],
            ['refuels', `Заправки (${refuels.length})`],
            ['maintenance', `ТО та планова заміна (${maintenance.length})`],
            ['fleet', `Автопарк та ITV (${vehicles.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
              tab === key
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'text-slate-700 hover:bg-white/70'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* KPI за місяць */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200">
          <div className="text-2xl font-bold text-slate-900">
            {monthSummary.totalKm.toLocaleString('uk-UA')} км
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Пройдено за місяць</div>
        </div>

        <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200">
          <div className="text-2xl font-bold text-slate-900">
            {monthSummary.calcFuelCost.toFixed(2)}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Паливо розрах. (л/100 км)
          </div>
        </div>

        <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200">
          <div className="text-2xl font-bold text-slate-900">
            {monthSummary.totalRefuelCost.toFixed(2)}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Заправки факт ({monthSummary.totalRefuelLiters.toFixed(1)} л)
          </div>
        </div>

        <div className="rounded-xl p-3.5 border bg-slate-50/80 border-slate-200">
          <div className="text-2xl font-bold text-slate-900">
            {monthSummary.employeeTotalPayout.toFixed(2)}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Авто працівників (км: {monthSummary.employeeKmPayout.toFixed(2)} + чеки:{' '}
            {monthSummary.employeeReceiptCost.toFixed(2)})
          </div>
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
        <div className="py-10 text-center text-sm text-slate-500">
          Завантаження даних транспорту...
        </div>
      ) : tab === 'logs' ? (
        <div className="space-y-5">
          <form
            onSubmit={handleAddDailyLog}
            className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5 space-y-4"
          >
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Щоденний запис пробігу (ранок і вечір + фото спідометра)
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Авто *</span>
                <select
                  value={logVehicleId}
                  onChange={(e) => handleSelectLogVehicle(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">— Оберіть авто —</option>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.license_plate}){' '}
                      {v.ownership_type === 'employee' ? '· Авто працівника' : ''}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Водій</span>
                <select
                  value={logDriverId}
                  onChange={(e) => setLogDriverId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Дата *</span>
                <input
                  type="date"
                  required
                  value={logDate}
                  onChange={(e) => setLogDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Об’єкт / Заявка</span>
                <select
                  value={logProjectId}
                  onChange={(e) => setLogProjectId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">— Без прив’язки до об’єкта —</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
                <div className="text-xs font-semibold text-slate-800">Ранок</div>
                <label className="block space-y-1">
                  <span className="text-xs text-slate-600">Пробіг вранці (км) *</span>
                  <input
                    type="number"
                    min="0"
                    required
                    value={morningOdo}
                    onChange={(e) => setMorningOdo(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>

                <PhotoUploadButton
                  id="morning-odometer-photo"
                  label="Фото спідометра вранці"
                  buttonText="+ Додати фото (ранок)"
                  file={morningPhotoFile}
                  onChange={setMorningPhotoFile}
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
                <div className="text-xs font-semibold text-slate-800">
                  Вечір та середній розхід
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="text-xs text-slate-600">Пробіг ввечері (км) *</span>
                    <input
                      type="number"
                      min="0"
                      required
                      value={eveningOdo}
                      onChange={(e) => setEveningOdo(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs text-slate-600">Середній розхід (л / 100 км)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={avgConsumption}
                      onChange={(e) => setAvgConsumption(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <label className="block space-y-1">
                    <span className="text-xs text-slate-600">Ціна палива за 1 л (для розрах.)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={fuelPricePerLiter}
                      onChange={(e) => setFuelPricePerLiter(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>

                  <PhotoUploadButton
                    id="evening-odometer-photo"
                    label="Фото спідометра ввечері"
                    buttonText="+ Додати фото (вечір)"
                    file={eveningPhotoFile}
                    onChange={setEveningPhotoFile}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
              <label className="block space-y-1 md:col-span-2">
                <span className="text-xs font-medium text-slate-700">Примітка по виїзду</span>
                <input
                  type="text"
                  value={logNotes}
                  onChange={(e) => setLogNotes(e.target.value)}
                  placeholder="Маршрут, об’єкти, стан дороги..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>

              <button
                type="submit"
                disabled={savingLog}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
              >
                {savingLog ? 'Збереження...' : '+ Записати пробіг дня'}
              </button>
            </div>

            <div className="rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-xs text-slate-700 flex flex-wrap gap-x-5 gap-y-1">
              <span>
                Пробіг за день: <b>{liveLogPreview.km} км</b>
              </span>
              <span>
                Розрах. паливо: <b>{liveLogPreview.estLiters.toFixed(2)} л</b> (
                <b>{liveLogPreview.estFuelCost.toFixed(2)}</b>)
              </span>
              {liveLogPreview.isEmployee && (
                <span>
                  Власне авто працівника ({liveLogPreview.rateKm}/км): виплата за пробіг{' '}
                  <b>{liveLogPreview.kmPayout.toFixed(2)}</b> + окремо чеки заправок
                </span>
              )}
            </div>
          </form>

          {/* Таблиця записів пробігу */}
          <div className="overflow-x-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-3 font-semibold">Дата / Авто</th>
                  <th className="py-2.5 px-3 font-semibold">Водій / Об’єкт</th>
                  <th className="py-2.5 px-3 font-semibold">Ранок → Вечір</th>
                  <th className="py-2.5 px-3 font-semibold">Розхід і паливо</th>
                  <th className="py-2.5 px-3 font-semibold">Фото</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Дії</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Записів пробігу за обраний місяць немає.
                    </td>
                  </tr>
                ) : (
                  logs.map((row) => {
                    const v = vehicleMap.get(row.vehicle_id)
                    const km = Math.max(
                      0,
                      Number(row.evening_odometer) - Number(row.morning_odometer)
                    )
                    const liters = (km / 100) * Number(row.avg_consumption_l_100km || 0)
                    const fuelCost = liters * Number(row.fuel_price_per_liter || 0)
                    const kmPay = km * Number(row.rate_per_km || 0)

                    return (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{row.log_date}</div>
                          <div className="text-xs text-slate-600">
                            {v ? `${v.name} (${v.license_plate})` : 'Авто видалено'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-800">{row.driver_name}</div>
                          <div className="text-xs text-slate-500">
                            {row.project_title || 'Загальний виїзд'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">+{km} км</div>
                          <div className="text-xs text-slate-500">
                            {row.morning_odometer} → {row.evening_odometer}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-xs">
                          <div>
                            <b>{row.avg_consumption_l_100km} л/100км</b> · {liters.toFixed(1)} л
                          </div>
                          <div className="text-slate-600">
                            Паливо розрах.: <b>{fuelCost.toFixed(2)}</b>
                            {kmPay > 0 ? ` · За км: ${kmPay.toFixed(2)}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-xs space-x-2">
                          {row.morning_photo_url && (
                            <a
                              href={row.morning_photo_url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-blue-600 underline"
                            >
                              Ранок
                            </a>
                          )}
                          {row.evening_photo_url && (
                            <a
                              href={row.evening_photo_url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-blue-600 underline"
                            >
                              Вечір
                            </a>
                          )}
                          {!row.morning_photo_url && !row.evening_photo_url && (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteDailyLog(row.id)
                              await loadAll()
                            }}
                            className="px-2.5 py-1 rounded-lg border border-red-200 text-xs text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            Видалити
                          </button>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'refuels' ? (
        <div className="space-y-5">
          <form
            onSubmit={handleAddRefuel}
            className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5 space-y-4"
          >
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Заправка по чеку / квитанції (дата, літри, вартість заправки)
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Авто *</span>
                <select
                  value={refuelVehicleId}
                  onChange={(e) => setRefuelVehicleId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.license_plate})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Дата заправки *</span>
                <input
                  type="date"
                  required
                  value={refuelDate}
                  onChange={(e) => setRefuelDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Кількість літрів *</span>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={refuelLiters}
                  onChange={(e) => setRefuelLiters(e.target.value)}
                  placeholder="Напр., 42.5"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Вартість заправки (чек) *</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={refuelCost}
                  onChange={(e) => setRefuelCost(e.target.value)}
                  placeholder="Напр., 72.50"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Хто заправляв</span>
                <select
                  value={refuelDriverId}
                  onChange={(e) => setRefuelDriverId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Об’єкт (опційно)</span>
                <select
                  value={refuelProjectId}
                  onChange={(e) => setRefuelProjectId(e.target.value)}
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

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Пробіг при заправці (км)</span>
                <input
                  type="number"
                  min="0"
                  value={refuelOdo}
                  onChange={(e) => setRefuelOdo(e.target.value)}
                  placeholder="Опційно"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>

              <PhotoUploadButton
                id="refuel-receipt-photo"
                label="Квитанція / чек заправки"
                buttonText="+ Додати фото чека"
                file={receiptPhotoFile}
                onChange={setReceiptPhotoFile}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
              <label className="block space-y-1 md:col-span-2">
                <span className="text-xs font-medium text-slate-700">Примітка (АЗС, номер чека)</span>
                <input
                  type="text"
                  value={refuelNotes}
                  onChange={(e) => setRefuelNotes(e.target.value)}
                  placeholder="АЗС / номер чека / примітка..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>

              <button
                type="submit"
                disabled={savingRefuel}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
              >
                {savingRefuel ? 'Збереження...' : '+ Додати заправку'}
              </button>
            </div>

            <div className="text-xs text-slate-600">
              Ціна за 1 л по чеку:{' '}
              <b>{liveRefuelPricePerLiter > 0 ? liveRefuelPricePerLiter.toFixed(3) : '—'}</b>
            </div>
          </form>

          <div className="overflow-x-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-3 font-semibold">Дата / Авто</th>
                  <th className="py-2.5 px-3 font-semibold">Водій</th>
                  <th className="py-2.5 px-3 font-semibold">Літри</th>
                  <th className="py-2.5 px-3 font-semibold">Вартість / Ціна за л</th>
                  <th className="py-2.5 px-3 font-semibold">Чек</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Дії</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {refuels.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Заправок за обраний місяць немає.
                    </td>
                  </tr>
                ) : (
                  refuels.map((r) => {
                    const v = vehicleMap.get(r.vehicle_id)
                    return (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{r.refuel_date}</div>
                          <div className="text-xs text-slate-600">
                            {v ? `${v.name} (${v.license_plate})` : 'Авто видалено'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-800">{r.driver_name}</td>
                        <td className="py-2.5 px-3 font-medium">
                          {Number(r.liters).toFixed(2)} л
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">
                            {Number(r.total_cost).toFixed(2)}
                          </div>
                          <div className="text-xs text-slate-500">
                            {Number(r.price_per_liter).toFixed(3)} / л
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-xs">
                          {r.receipt_photo_url ? (
                            <a
                              href={r.receipt_photo_url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-blue-600 underline"
                            >
                              Фото чека
                            </a>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteRefuel(r.id)
                              await loadAll()
                            }}
                            className="px-2.5 py-1 rounded-lg border border-red-200 text-xs text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            Видалити
                          </button>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'maintenance' ? (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  Планова заміна розходників за пробігом та часом
                </h3>
                <p className="text-xs text-slate-500">
                  Автоматичний прорахунок наступної заміни по поточному одометру та інтервалу
                </p>
              </div>

              <select
                value={inspectVehicleId}
                onChange={(e) => setInspectVehicleId(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm"
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.license_plate}) · {v.current_odometer.toLocaleString('uk-UA')} км
                  </option>
                ))}
              </select>
            </div>

            {inspectedVehicle ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {inspectedForecasts.map((fc) => {
                  const badgeClass =
                    fc.status === 'overdue'
                      ? 'bg-red-100 text-red-800 border-red-200'
                      : fc.status === 'soon'
                        ? 'bg-amber-100 text-amber-800 border-amber-200'
                        : fc.status === 'ok'
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'

                  return (
                    <div
                      key={fc.item.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-semibold text-xs sm:text-sm text-slate-900">
                          {fc.item.label}
                        </div>
                        <span
                          className={`shrink-0 text-[11px] px-2 py-0.5 rounded-full border font-medium ${badgeClass}`}
                        >
                          {fc.statusLabel}
                        </span>
                      </div>

                      <div className="text-xs text-slate-600 space-y-0.5">
                        <div>
                          Інтервал: <b>{fc.item.intervalKm.toLocaleString('uk-UA')} км</b> /{' '}
                          <b>{fc.item.intervalMonths} міс.</b>
                        </div>
                        <div>
                          Остання заміна:{' '}
                          <b>
                            {fc.item.lastServiceOdometer !== null
                              ? `${fc.item.lastServiceOdometer.toLocaleString('uk-UA')} км`
                              : 'не вказано'}
                          </b>
                          {fc.item.lastServiceDate ? ` (${fc.item.lastServiceDate})` : ''}
                        </div>
                        <div>
                          Наступна заміна:{' '}
                          <b>
                            {fc.nextDueKm !== null
                              ? `${fc.nextDueKm.toLocaleString('uk-UA')} км`
                              : '—'}
                          </b>
                          {fc.nextDueDate ? ` · до ${fc.nextDueDate}` : ''}
                        </div>
                        {fc.kmLeft !== null && (
                          <div>
                            Залишилось:{' '}
                            <b className={fc.kmLeft <= 0 ? 'text-red-700' : 'text-slate-900'}>
                              {fc.kmLeft.toLocaleString('uk-UA')} км
                            </b>
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="text-xs text-slate-500">Додайте авто у вкладці «Автопарк».</div>
            )}
          </div>

          <form
            onSubmit={handleAddMaintenance}
            className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5 space-y-4"
          >
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Зафіксувати заміну мастила / фільтрів / ременів або ремонт
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Авто *</span>
                <select
                  value={maintVehicleId}
                  onChange={(e) => handleSelectMaintVehicle(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.license_plate})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Тип роботи</span>
                <select
                  value={maintCategory}
                  onChange={(e) => setMaintCategory(e.target.value as MaintenanceCategory)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {(Object.keys(MAINTENANCE_CATEGORY_LABELS) as MaintenanceCategory[]).map(
                    (cat) => (
                      <option key={cat} value={cat}>
                        {MAINTENANCE_CATEGORY_LABELS[cat]}
                      </option>
                    )
                  )}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Дата заміни / ремонту *</span>
                <input
                  type="date"
                  required
                  value={maintDate}
                  onChange={(e) => setMaintDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Кілометраж (км) *</span>
                <input
                  type="number"
                  min="0"
                  required
                  value={maintOdo}
                  onChange={(e) => setMaintOdo(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="block space-y-1 lg:col-span-2">
                <span className="text-xs font-medium text-slate-700">Що замінено / відремонтовано *</span>
                <input
                  type="text"
                  required
                  value={maintTitle}
                  onChange={(e) => setMaintTitle(e.target.value)}
                  placeholder="Напр., Заміна мастила 5W-30 + масляний та повітряний фільтри"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Інтервал наступної (км)</span>
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={maintIntervalKm}
                  onChange={(e) => setMaintIntervalKm(e.target.value)}
                  placeholder="Напр., 12000"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Вартість робіт і запчастин</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={maintCost}
                  onChange={(e) => setMaintCost(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Інтервал часу (місяців)</span>
                <input
                  type="number"
                  min="0"
                  value={maintIntervalMonths}
                  onChange={(e) => setMaintIntervalMonths(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">СТО / Примітка</span>
                <input
                  type="text"
                  value={maintStation}
                  onChange={(e) => setMaintStation(e.target.value)}
                  placeholder="Назва СТО або деталі..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>

              <button
                type="submit"
                disabled={savingMaint}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
              >
                {savingMaint ? 'Збереження...' : '+ Зберегти запис ТО / ремонту'}
              </button>
            </div>
          </form>

          <div className="overflow-x-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-3 font-semibold">Дата / Пробіг</th>
                  <th className="py-2.5 px-3 font-semibold">Авто / Категорія</th>
                  <th className="py-2.5 px-3 font-semibold">Роботи / Заміна</th>
                  <th className="py-2.5 px-3 font-semibold">Наступна заміна</th>
                  <th className="py-2.5 px-3 font-semibold">Вартість</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Дії</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {inspectedMaintenance.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Записів ТО та ремонтів поки немає.
                    </td>
                  </tr>
                ) : (
                  inspectedMaintenance.map((m) => {
                    const v = vehicleMap.get(m.vehicle_id)
                    return (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{m.service_date}</div>
                          <div className="text-xs text-slate-600">
                            {Number(m.odometer_km).toLocaleString('uk-UA')} км
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-xs">
                          <div className="font-medium text-slate-800">
                            {v ? `${v.name} (${v.license_plate})` : 'Авто'}
                          </div>
                          <div className="text-slate-500">
                            {MAINTENANCE_CATEGORY_LABELS[m.category]}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900">{m.title}</div>
                          {m.service_station && (
                            <div className="text-xs text-slate-500">{m.service_station}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-xs">
                          {m.next_due_km ? (
                            <b>{Number(m.next_due_km).toLocaleString('uk-UA')} км</b>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                          {m.next_due_date ? ` · ${m.next_due_date}` : ''}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">
                          {Number(m.cost).toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteMaintenanceRecord(m.id)
                              await loadAll()
                            }}
                            className="px-2.5 py-1 rounded-lg border border-red-200 text-xs text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            Видалити
                          </button>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Вкладка 4: Автопарк, ЄС розходники, ITV та власне авто працівника */
        <div className="space-y-5">
          <form
            ref={fleetFormRef}
            onSubmit={handleSaveVehicle}
            className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${
              editingVehicleId
                ? 'border-blue-300 bg-blue-50/40'
                : 'border-slate-200 bg-slate-50/60'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                {editingVehicleId
                  ? `Редагування авто: ${vehName} (${vehPlate})`
                  : 'Додати авто (база ЄС + ITV + тариф за км для авто працівника)'}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 text-xs">
                  <span className="font-medium text-slate-700">Пресет / База авто:</span>
                  <select
                    value={selectedPresetId}
                    onChange={(e) => handleApplyPreset(e.target.value)}
                    className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  >
                    {allPresets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>

                {editingVehicleId && (
                  <button
                    type="button"
                    onClick={cancelEditVehicle}
                    className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Скасувати редагування
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Марка та модель *</span>
                <input
                  type="text"
                  required
                  value={vehName}
                  onChange={(e) => setVehName(e.target.value)}
                  placeholder="Напр., Opel Zafira 1.6"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Номер авто *</span>
                <input
                  type="text"
                  required
                  value={vehPlate}
                  onChange={(e) => setVehPlate(e.target.value)}
                  placeholder="Напр., 3463CLW"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm uppercase"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Тип палива *</span>
                <select
                  value={vehFuelType}
                  onChange={(e) => setVehFuelType(e.target.value as FuelType)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {(Object.keys(FUEL_TYPE_LABELS) as FuelType[]).map((ft) => (
                    <option key={ft} value={ft}>
                      {FUEL_TYPE_LABELS[ft]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Належність авто</span>
                <select
                  value={vehOwnership}
                  onChange={(e) => setVehOwnership(e.target.value as OwnershipType)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {(Object.keys(OWNERSHIP_LABELS) as OwnershipType[]).map((o) => (
                    <option key={o} value={o}>
                      {OWNERSHIP_LABELS[o]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Поточний пробіг (км)</span>
                <input
                  type="number"
                  min="0"
                  value={vehCurrentOdo}
                  onChange={(e) => setVehCurrentOdo(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>

            {vehOwnership === 'employee' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-800">
                    Власник авто (працівник)
                  </span>
                  <select
                    value={vehOwnerUserId}
                    onChange={(e) => setVehOwnerUserId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">— Оберіть працівника —</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.full_name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-800">
                    Ставка за 1 км (з урахуванням обслуговування)
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={vehRatePerKm}
                    onChange={(e) => setVehRatePerKm(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </label>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Клас ТЗ для ITV</span>
                <select
                  value={vehClass}
                  onChange={(e) => setVehClass(e.target.value as VehicleClass)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {(Object.keys(VEHICLE_CLASS_LABELS) as VehicleClass[]).map((c) => (
                    <option key={c} value={c}>
                      {VEHICLE_CLASS_LABELS[c]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Дата 1-ї реєстрації (ITV)</span>
                <input
                  type="date"
                  value={vehFirstRegDate}
                  onChange={(e) => setVehFirstRegDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Останнє ITV</span>
                <input
                  type="date"
                  value={vehLastItvDate}
                  onChange={(e) => setVehLastItvDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  Базовий розхід (л / 100 км)
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={vehConsumption}
                  onChange={(e) => setVehConsumption(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800">
                  Регламент розходників по пробігу (ЄС) — можна підлаштувати під авто
                </span>
                <span className="text-slate-600">
                  Прогноз наступного ITV: <b>{previewNextItv || 'вкажіть дату 1-ї реєстрації'}</b>
                </span>
              </div>

              <div className="divide-y divide-slate-100">
                {vehSchedules.map((s) => (
                  <div
                    key={s.id}
                    className="py-2 grid grid-cols-1 md:grid-cols-12 gap-2 items-center text-xs"
                  >
                    <div className="md:col-span-5 font-medium text-slate-800">{s.label}</div>
                    <label className="md:col-span-2 flex items-center gap-1">
                      <span className="text-slate-500">Кожні</span>
                      <input
                        type="number"
                        min="0"
                        step="500"
                        value={s.intervalKm}
                        onChange={(e) =>
                          handleScheduleChange(s.id, 'intervalKm', e.target.value)
                        }
                        className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs"
                      />
                      <span className="text-slate-500">км</span>
                    </label>
                    <label className="md:col-span-2 flex items-center gap-1">
                      <input
                        type="number"
                        min="0"
                        value={s.intervalMonths}
                        onChange={(e) =>
                          handleScheduleChange(s.id, 'intervalMonths', e.target.value)
                        }
                        className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs"
                      />
                      <span className="text-slate-500">міс.</span>
                    </label>
                    <label className="md:col-span-3 flex items-center gap-1">
                      <span className="text-slate-500">Ост. км:</span>
                      <input
                        type="number"
                        min="0"
                        value={s.lastServiceOdometer ?? ''}
                        onChange={(e) =>
                          handleScheduleChange(s.id, 'lastServiceOdometer', e.target.value)
                        }
                        placeholder="напр. 120000"
                        className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs"
                      />
                    </label>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
              <label className="block space-y-1 md:col-span-2">
                <span className="text-xs font-medium text-slate-700">Примітка по авто</span>
                <input
                  type="text"
                  value={vehNotes}
                  onChange={(e) => setVehNotes(e.target.value)}
                  placeholder="Напр., Двигун 1.6 бензин, власне авто..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </label>

              <button
                type="submit"
                disabled={savingVeh}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
              >
                {savingVeh
                  ? 'Збереження...'
                  : editingVehicleId
                    ? 'Зберегти зміни авто'
                    : '+ Додати авто'}
              </button>
            </div>
          </form>

          {/* Список авто */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {vehicles.map((v) => {
              const itv = getItvStatus(v.next_itv_date)
              const itvBadge =
                itv.tone === 'overdue'
                  ? 'bg-red-100 text-red-800'
                  : itv.tone === 'soon'
                    ? 'bg-amber-100 text-amber-800'
                    : itv.tone === 'ok'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-100 text-slate-600'

              return (
                <div
                  key={v.id}
                  className={`rounded-2xl border bg-white p-4 flex flex-col justify-between gap-3 ${
                    editingVehicleId === v.id
                      ? 'border-blue-400 ring-1 ring-blue-300'
                      : 'border-slate-200'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm sm:text-base text-slate-900">
                          {v.name}{' '}
                          <span className="ml-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 text-xs font-semibold">
                            {v.license_plate}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">
                          {OWNERSHIP_LABELS[v.ownership_type]} ·{' '}
                          <b>{FUEL_TYPE_LABELS[v.fuel_type]}</b> · База:{' '}
                          <b>{v.default_consumption_l_100km} л/100 км</b>
                        </div>
                      </div>

                      <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${itvBadge}`}>
                        {itv.label}
                      </span>
                    </div>

                    <div className="text-xs text-slate-700 space-y-0.5 pt-1">
                      <div>
                        Одометр: <b>{v.current_odometer.toLocaleString('uk-UA')} км</b> · Наступне
                        ITV: <b>{v.next_itv_date || '—'}</b>
                      </div>
                      {v.ownership_type === 'employee' && (
                        <div>
                          Власник: <b>{v.owner_name || '—'}</b> · Тариф:{' '}
                          <b>{Number(v.rate_per_km).toFixed(2)} / км</b>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEditVehicle(v)}
                        className="px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50/60 text-xs font-medium text-blue-800 hover:bg-blue-100 cursor-pointer"
                      >
                        Редагувати
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setInspectVehicleId(v.id)
                          setTab('maintenance')
                        }}
                        className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        ТО і заміна
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRecalcItv(v)}
                        className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Оновити ITV
                      </button>
                    </div>

                    {isAdmin && (
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteVehicle(v.id)
                          if (editingVehicleId === v.id) cancelEditVehicle()
                          await loadAll()
                        }}
                        className="px-2.5 py-1 rounded-lg border border-red-200 text-xs text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        Видалити
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}