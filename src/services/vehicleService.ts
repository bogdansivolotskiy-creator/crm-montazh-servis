import { supabase } from '../lib/supabase'

export type FuelType = 'diesel' | 'petrol' | 'lpg' | 'hybrid' | 'ev'
export type OwnershipType = 'company' | 'employee'
export type VehicleClass = 'n1_commercial' | 'm1_passenger'
export type MaintenanceCategory =
  | 'oil_filters'
  | 'timing_belt'
  | 'brakes'
  | 'tires'
  | 'repair'
  | 'other'

export interface ServiceScheduleItem {
  id: string
  category: MaintenanceCategory
  label: string
  intervalKm: number
  intervalMonths: number
  lastServiceDate: string | null
  lastServiceOdometer: number | null
}

export interface EuVehiclePreset {
  id: string
  label: string
  make: string
  model: string
  fuelType: FuelType
  vehicleClass: VehicleClass
  defaultConsumptionL100km: number
  schedules: Omit<ServiceScheduleItem, 'lastServiceDate' | 'lastServiceOdometer'>[]
}

export interface VehicleRecord {
  id: string
  name: string
  license_plate: string
  ownership_type: OwnershipType
  owner_user_id: string | null
  owner_name: string | null
  rate_per_km: number
  fuel_type: FuelType
  vehicle_class: VehicleClass
  first_registration_date: string | null
  last_itv_date: string | null
  next_itv_date: string | null
  default_consumption_l_100km: number
  current_odometer: number
  service_schedules: ServiceScheduleItem[]
  is_active: boolean
  notes: string | null
  created_at: string
}

export interface VehicleDailyLog {
  id: string
  vehicle_id: string
  driver_id: string | null
  driver_name: string
  project_id: string | null
  project_title: string | null
  log_date: string
  morning_odometer: number
  evening_odometer: number
  morning_photo_url: string | null
  evening_photo_url: string | null
  avg_consumption_l_100km: number
  fuel_price_per_liter: number
  rate_per_km: number
  notes: string | null
  created_at: string
}

export interface VehicleRefuel {
  id: string
  vehicle_id: string
  driver_id: string | null
  driver_name: string
  project_id: string | null
  refuel_date: string
  odometer_km: number | null
  liters: number
  total_cost: number
  price_per_liter: number
  receipt_photo_url: string | null
  notes: string | null
  created_at: string
}

export interface VehicleMaintenance {
  id: string
  vehicle_id: string
  category: MaintenanceCategory
  title: string
  service_date: string
  odometer_km: number
  cost: number
  interval_km: number | null
  interval_months: number | null
  next_due_km: number | null
  next_due_date: string | null
  service_station: string | null
  notes: string | null
  created_at: string
}

export const FUEL_TYPE_LABELS: Record<FuelType, string> = {
  diesel: 'Дизель',
  petrol: 'Бензин',
  lpg: 'Газ / Бензин (LPG)',
  hybrid: 'Гібрид',
  ev: 'Електро',
}

export const OWNERSHIP_LABELS: Record<OwnershipType, string> = {
  company: 'Авто фірми',
  employee: 'Власне авто працівника',
}

export const VEHICLE_CLASS_LABELS: Record<VehicleClass, string> = {
  n1_commercial: 'Фургон / Комерційний (N1 ≤ 3.5 т)',
  m1_passenger: 'Легкове авто / Мінівен (M1)',
}

export const MAINTENANCE_CATEGORY_LABELS: Record<MaintenanceCategory, string> = {
  oil_filters: 'Мастило та фільтри',
  timing_belt: 'Ремінь / ланцюг ГРМ',
  brakes: 'Гальмівна система',
  tires: 'Шини та розвал',
  repair: 'Ремонт вузла / агрегату',
  other: 'Інше ТО',
}

const DIESEL_EU_SCHEDULES: Omit<
  ServiceScheduleItem,
  'lastServiceDate' | 'lastServiceOdometer'
>[] = [
  {
    id: 'oil_main',
    category: 'oil_filters',
    label: 'Моторне мастило + масляний фільтр',
    intervalKm: 12000,
    intervalMonths: 12,
  },
  {
    id: 'air_filter',
    category: 'oil_filters',
    label: 'Повітряний та салонний фільтри',
    intervalKm: 15000,
    intervalMonths: 12,
  },
  {
    id: 'fuel_filter',
    category: 'oil_filters',
    label: 'Паливний фільтр (дизель)',
    intervalKm: 25000,
    intervalMonths: 24,
  },
  {
    id: 'timing_kit',
    category: 'timing_belt',
    label: 'Комплект ГРМ + ролики / помпа',
    intervalKm: 90000,
    intervalMonths: 60,
  },
  {
    id: 'brakes_kit',
    category: 'brakes',
    label: 'Гальмівні колодки та перевірка дисків',
    intervalKm: 35000,
    intervalMonths: 24,
  },
]

const PETROL_EU_SCHEDULES: Omit<
  ServiceScheduleItem,
  'lastServiceDate' | 'lastServiceOdometer'
>[] = [
  {
    id: 'oil_main',
    category: 'oil_filters',
    label: 'Моторне мастило + масляний фільтр',
    intervalKm: 10000,
    intervalMonths: 12,
  },
  {
    id: 'air_filter',
    category: 'oil_filters',
    label: 'Повітряний та салонний фільтри',
    intervalKm: 15000,
    intervalMonths: 12,
  },
  {
    id: 'spark_plugs',
    category: 'oil_filters',
    label: 'Свічки запалювання + паливний фільтр',
    intervalKm: 30000,
    intervalMonths: 24,
  },
  {
    id: 'timing_kit',
    category: 'timing_belt',
    label: 'Комплект ГРМ + ролики / помпа',
    intervalKm: 80000,
    intervalMonths: 60,
  },
  {
    id: 'brakes_kit',
    category: 'brakes',
    label: 'Гальмівні колодки та гальмівна рідина',
    intervalKm: 35000,
    intervalMonths: 24,
  },
]

export const EU_VEHICLE_PRESETS: EuVehiclePreset[] = [
  // Комерційні фургони N1
  {
    id: 'renault_kangoo_diesel',
    label: 'Renault Kangoo 1.5 dCi (Дизель · N1)',
    make: 'Renault',
    model: 'Kangoo 1.5 dCi',
    fuelType: 'diesel',
    vehicleClass: 'n1_commercial',
    defaultConsumptionL100km: 6.2,
    schedules: DIESEL_EU_SCHEDULES,
  },
  {
    id: 'renault_trafic_diesel',
    label: 'Renault Trafic / Opel Vivaro 2.0 dCi (Дизель · N1)',
    make: 'Renault / Opel',
    model: 'Trafic / Vivaro 2.0 dCi',
    fuelType: 'diesel',
    vehicleClass: 'n1_commercial',
    defaultConsumptionL100km: 7.8,
    schedules: DIESEL_EU_SCHEDULES,
  },
  {
    id: 'renault_master_diesel',
    label: 'Renault Master / Opel Movano 2.3 dCi (Дизель · N1)',
    make: 'Renault / Opel',
    model: 'Master / Movano 2.3 dCi',
    fuelType: 'diesel',
    vehicleClass: 'n1_commercial',
    defaultConsumptionL100km: 9.2,
    schedules: DIESEL_EU_SCHEDULES,
  },
  {
    id: 'vw_caddy_diesel',
    label: 'VW Caddy 2.0 TDI (Дизель · N1)',
    make: 'Volkswagen',
    model: 'Caddy 2.0 TDI',
    fuelType: 'diesel',
    vehicleClass: 'n1_commercial',
    defaultConsumptionL100km: 6.5,
    schedules: DIESEL_EU_SCHEDULES,
  },
  {
    id: 'vw_transporter_diesel',
    label: 'VW Transporter T5/T6 2.0 TDI (Дизель · N1)',
    make: 'Volkswagen',
    model: 'Transporter 2.0 TDI',
    fuelType: 'diesel',
    vehicleClass: 'n1_commercial',
    defaultConsumptionL100km: 8.0,
    schedules: DIESEL_EU_SCHEDULES,
  },
  {
    id: 'peugeot_partner_berlingo',
    label: 'Peugeot Partner / Citroen Berlingo 1.5/1.6 HDi (Дизель · N1)',
    make: 'Peugeot / Citroen',
    model: 'Partner / Berlingo HDi',
    fuelType: 'diesel',
    vehicleClass: 'n1_commercial',
    defaultConsumptionL100km: 6.0,
    schedules: DIESEL_EU_SCHEDULES,
  },
  {
    id: 'peugeot_expert_jumpy',
    label: 'Peugeot Expert / Citroen Jumpy 2.0 HDi (Дизель · N1)',
    make: 'Peugeot / Citroen',
    model: 'Expert / Jumpy 2.0 HDi',
    fuelType: 'diesel',
    vehicleClass: 'n1_commercial',
    defaultConsumptionL100km: 7.5,
    schedules: DIESEL_EU_SCHEDULES,
  },
  {
    id: 'ford_transit_connect',
    label: 'Ford Transit Connect 1.5 TDCi (Дизель · N1)',
    make: 'Ford',
    model: 'Transit Connect 1.5 TDCi',
    fuelType: 'diesel',
    vehicleClass: 'n1_commercial',
    defaultConsumptionL100km: 6.3,
    schedules: DIESEL_EU_SCHEDULES,
  },
  {
    id: 'ford_transit_custom',
    label: 'Ford Transit Custom 2.0 EcoBlue (Дизель · N1)',
    make: 'Ford',
    model: 'Transit Custom 2.0 EcoBlue',
    fuelType: 'diesel',
    vehicleClass: 'n1_commercial',
    defaultConsumptionL100km: 8.2,
    schedules: DIESEL_EU_SCHEDULES,
  },
  {
    id: 'fiat_doblo_ducato',
    label: 'Fiat Doblo / Ducato MultiJet (Дизель · N1)',
    make: 'Fiat',
    model: 'Doblo / Ducato MultiJet',
    fuelType: 'diesel',
    vehicleClass: 'n1_commercial',
    defaultConsumptionL100km: 7.6,
    schedules: DIESEL_EU_SCHEDULES,
  },
  {
    id: 'mercedes_vito_sprinter',
    label: 'Mercedes Vito / Sprinter CDI (Дизель · N1)',
    make: 'Mercedes-Benz',
    model: 'Vito / Sprinter CDI',
    fuelType: 'diesel',
    vehicleClass: 'n1_commercial',
    defaultConsumptionL100km: 8.5,
    schedules: DIESEL_EU_SCHEDULES,
  },
  {
    id: 'dacia_dokker_lpg',
    label: 'Dacia Dokker 1.6 / TCe (Бензин / LPG · N1)',
    make: 'Dacia',
    model: 'Dokker',
    fuelType: 'lpg',
    vehicleClass: 'n1_commercial',
    defaultConsumptionL100km: 7.8,
    schedules: PETROL_EU_SCHEDULES,
  },

  // Легкові та мінівени M1 (Бензин / Дизель / Гібрид)
  {
    id: 'opel_zafira_petrol',
    label: 'Opel Zafira 1.6 / 1.8 (Бензин · M1)',
    make: 'Opel',
    model: 'Zafira 1.6',
    fuelType: 'petrol',
    vehicleClass: 'm1_passenger',
    defaultConsumptionL100km: 8.0,
    schedules: PETROL_EU_SCHEDULES,
  },
  {
    id: 'opel_zafira_diesel',
    label: 'Opel Zafira 1.7 / 1.9 / 2.0 CDTI (Дизель · M1)',
    make: 'Opel',
    model: 'Zafira CDTI',
    fuelType: 'diesel',
    vehicleClass: 'm1_passenger',
    defaultConsumptionL100km: 6.4,
    schedules: DIESEL_EU_SCHEDULES,
  },
  {
    id: 'skoda_octavia_petrol',
    label: 'Skoda Octavia / VW Golf 1.4 / 1.5 TSI (Бензин · M1)',
    make: 'Skoda / VW',
    model: 'Octavia / Golf TSI',
    fuelType: 'petrol',
    vehicleClass: 'm1_passenger',
    defaultConsumptionL100km: 6.8,
    schedules: PETROL_EU_SCHEDULES,
  },
  {
    id: 'skoda_octavia_diesel',
    label: 'Skoda Octavia / VW Passat 1.6 / 2.0 TDI (Дизель · M1)',
    make: 'Skoda / VW',
    model: 'Octavia / Passat TDI',
    fuelType: 'diesel',
    vehicleClass: 'm1_passenger',
    defaultConsumptionL100km: 5.5,
    schedules: DIESEL_EU_SCHEDULES,
  },
  {
    id: 'toyota_hybrid_m1',
    label: 'Toyota Corolla / Auris / RAV4 Hybrid (Гібрид · M1)',
    make: 'Toyota',
    model: 'Hybrid M1',
    fuelType: 'hybrid',
    vehicleClass: 'm1_passenger',
    defaultConsumptionL100km: 5.2,
    schedules: PETROL_EU_SCHEDULES,
  },
  {
    id: 'universal_petrol_m1',
    label: 'Інше легкове авто (Бензин · M1)',
    make: '',
    model: '',
    fuelType: 'petrol',
    vehicleClass: 'm1_passenger',
    defaultConsumptionL100km: 7.5,
    schedules: PETROL_EU_SCHEDULES,
  },
]

export function buildSchedulesFromPreset(
  presetId: string,
  baseOdometer = 0,
  baseDate?: string | null
): ServiceScheduleItem[] {
  const preset = EU_VEHICLE_PRESETS.find((p) => p.id === presetId) || EU_VEHICLE_PRESETS[0]
  return preset.schedules.map((s) => ({
    ...s,
    lastServiceOdometer: baseOdometer > 0 ? baseOdometer : null,
    lastServiceDate: baseDate || null,
  }))
}

export function addMonthsToIsoDate(isoDate: string, months: number): string {
  const parts = isoDate.split('-').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate
  const [year, month, day] = parts
  const dt = new Date(Date.UTC(year, month - 1 + months, day))
  return dt.toISOString().slice(0, 10)
}

export function calculateNextItvDate(
  firstRegistrationDate: string | null | undefined,
  vehicleClass: VehicleClass,
  lastItvDate?: string | null
): string | null {
  const anchor = lastItvDate || firstRegistrationDate
  if (!anchor || !firstRegistrationDate) return null

  const regYear = Number(firstRegistrationDate.slice(0, 4))
  if (Number.isNaN(regYear)) return null

  const anchorYear = Number(anchor.slice(0, 4))
  const ageAtAnchor = Math.max(0, anchorYear - regYear)

  if (vehicleClass === 'n1_commercial') {
    if (lastItvDate) {
      if (ageAtAnchor < 2) return addMonthsToIsoDate(lastItvDate, 24)
      if (ageAtAnchor < 6) return addMonthsToIsoDate(lastItvDate, 12)
      return addMonthsToIsoDate(lastItvDate, 6)
    }
    return addMonthsToIsoDate(firstRegistrationDate, 24)
  }

  if (!lastItvDate) {
    return addMonthsToIsoDate(firstRegistrationDate, 48)
  }
  if (ageAtAnchor < 10) {
    return addMonthsToIsoDate(lastItvDate, 24)
  }
  return addMonthsToIsoDate(lastItvDate, 12)
}

export function getItvStatus(nextItvDate: string | null): {
  label: string
  tone: 'overdue' | 'soon' | 'ok' | 'none'
  daysLeft: number | null
} {
  if (!nextItvDate) {
    return { label: 'Не вказано дату реєстрації', tone: 'none', daysLeft: null }
  }
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const target = new Date(`${nextItvDate}T00:00:00`)
  const daysLeft = Math.round((target.getTime() - today.getTime()) / 86_400_000)

  if (daysLeft < 0) {
    return { label: `Прострочено (${Math.abs(daysLeft)} дн.)`, tone: 'overdue', daysLeft }
  }
  if (daysLeft <= 30) {
    return { label: `Скоро ITV (за ${daysLeft} дн.)`, tone: 'soon', daysLeft }
  }
  return { label: `Дійсне (ще ${daysLeft} дн.)`, tone: 'ok', daysLeft }
}

export interface ScheduleForecast {
  item: ServiceScheduleItem
  nextDueKm: number | null
  kmLeft: number | null
  nextDueDate: string | null
  daysLeft: number | null
  status: 'overdue' | 'soon' | 'ok' | 'unscheduled'
  statusLabel: string
}

export function evaluateScheduleItem(
  item: ServiceScheduleItem,
  currentOdometer: number
): ScheduleForecast {
  const hasKm = item.lastServiceOdometer !== null && item.intervalKm > 0
  const nextDueKm = hasKm ? Number(item.lastServiceOdometer) + Number(item.intervalKm) : null
  const kmLeft = nextDueKm !== null ? nextDueKm - currentOdometer : null

  const hasDate = Boolean(item.lastServiceDate) && item.intervalMonths > 0
  const nextDueDate =
    hasDate && item.lastServiceDate
      ? addMonthsToIsoDate(item.lastServiceDate, item.intervalMonths)
      : null

  let daysLeft: number | null = null
  if (nextDueDate) {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const target = new Date(`${nextDueDate}T00:00:00`)
    daysLeft = Math.round((target.getTime() - today.getTime()) / 86_400_000)
  }

  if (!hasKm && !hasDate) {
    return {
      item,
      nextDueKm,
      kmLeft,
      nextDueDate,
      daysLeft,
      status: 'unscheduled',
      statusLabel: 'Вкажіть пробіг або дату заміни',
    }
  }

  const isOverdueKm = kmLeft !== null && kmLeft <= 0
  const isOverdueDate = daysLeft !== null && daysLeft < 0
  if (isOverdueKm || isOverdueDate) {
    return {
      item,
      nextDueKm,
      kmLeft,
      nextDueDate,
      daysLeft,
      status: 'overdue',
      statusLabel: 'Прострочена заміна',
    }
  }

  const isSoonKm = kmLeft !== null && kmLeft <= 1500
  const isSoonDate = daysLeft !== null && daysLeft <= 30
  if (isSoonKm || isSoonDate) {
    return {
      item,
      nextDueKm,
      kmLeft,
      nextDueDate,
      daysLeft,
      status: 'soon',
      statusLabel: 'Скоро заміна',
    }
  }

  return {
    item,
    nextDueKm,
    kmLeft,
    nextDueDate,
    daysLeft,
    status: 'ok',
    statusLabel: 'В нормі',
  }
}

export async function uploadVehiclePhoto(file: File, folder: string): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
  const safeName = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`

  const { error: uploadErr } = await supabase.storage
    .from('vehicle-photos')
    .upload(safeName, file, { upsert: false })

  if (uploadErr) {
    throw new Error(uploadErr.message || 'Не вдалося завантажити фото')
  }

  const { data } = supabase.storage.from('vehicle-photos').getPublicUrl(safeName)
  return data.publicUrl
}

export async function fetchVehicles(): Promise<VehicleRecord[]> {
  const { data, error } = await supabase
    .from('vehicles')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) throw new Error(error.message || 'Не вдалося завантажити автопарк')

  return (data || []).map((row) => ({
    ...row,
    ownership_type: row.ownership_type === 'employee' ? 'employee' : 'company',
    rate_per_km: Number(row.rate_per_km) || 0,
    fuel_type: (row.fuel_type as FuelType) || 'diesel',
    vehicle_class: row.vehicle_class === 'm1_passenger' ? 'm1_passenger' : 'n1_commercial',
    default_consumption_l_100km: Number(row.default_consumption_l_100km) || 0,
    current_odometer: Number(row.current_odometer) || 0,
    service_schedules: Array.isArray(row.service_schedules) ? row.service_schedules : [],
    is_active: row.is_active !== false,
  }))
}

export async function createVehicle(input: {
  name: string
  license_plate: string
  ownership_type: OwnershipType
  owner_user_id?: string | null
  owner_name?: string | null
  rate_per_km?: number
  fuel_type: FuelType
  vehicle_class: VehicleClass
  first_registration_date?: string | null
  last_itv_date?: string | null
  default_consumption_l_100km: number
  current_odometer: number
  service_schedules: ServiceScheduleItem[]
  notes?: string | null
}): Promise<VehicleRecord> {
  const nextItv = calculateNextItvDate(
    input.first_registration_date,
    input.vehicle_class,
    input.last_itv_date
  )

  const { data, error } = await supabase
    .from('vehicles')
    .insert({
      name: input.name.trim(),
      license_plate: input.license_plate.trim().toUpperCase(),
      ownership_type: input.ownership_type,
      owner_user_id: input.ownership_type === 'employee' ? input.owner_user_id || null : null,
      owner_name: input.ownership_type === 'employee' ? input.owner_name?.trim() || null : null,
      rate_per_km:
        input.ownership_type === 'employee' ? Math.max(0, Number(input.rate_per_km) || 0) : 0,
      fuel_type: input.fuel_type,
      vehicle_class: input.vehicle_class,
      first_registration_date: input.first_registration_date || null,
      last_itv_date: input.last_itv_date || null,
      next_itv_date: nextItv,
      default_consumption_l_100km: Math.max(0, Number(input.default_consumption_l_100km) || 0),
      current_odometer: Math.max(0, Math.round(Number(input.current_odometer) || 0)),
      service_schedules: input.service_schedules,
      is_active: true,
      notes: input.notes?.trim() || null,
    })
    .select('*')
    .single()

  if (error) throw new Error(error.message || 'Не вдалося додати авто')
  return data as VehicleRecord
}

export async function updateVehicle(
  id: string,
  updates: Partial<{
    name: string
    license_plate: string
    ownership_type: OwnershipType
    owner_user_id: string | null
    owner_name: string | null
    rate_per_km: number
    fuel_type: FuelType
    vehicle_class: VehicleClass
    first_registration_date: string | null
    last_itv_date: string | null
    next_itv_date: string | null
    default_consumption_l_100km: number
    current_odometer: number
    service_schedules: ServiceScheduleItem[]
    is_active: boolean
    notes: string | null
  }>
): Promise<void> {
  const payload: Record<string, unknown> = { ...updates }
  if (typeof updates.name === 'string') payload.name = updates.name.trim()
  if (typeof updates.license_plate === 'string') {
    payload.license_plate = updates.license_plate.trim().toUpperCase()
  }
  if (updates.ownership_type === 'company') {
    payload.owner_user_id = null
    payload.owner_name = null
    payload.rate_per_km = 0
  }

  const { error } = await supabase.from('vehicles').update(payload).eq('id', id)
  if (error) throw new Error(error.message || 'Не вдалося оновити авто')
}

export async function deleteVehicle(id: string): Promise<void> {
  const { error } = await supabase.from('vehicles').delete().eq('id', id)
  if (error) throw new Error(error.message || 'Не вдалося видалити авто')
}

export async function fetchDailyLogsByMonth(monthKey: string): Promise<VehicleDailyLog[]> {
  const startDate = `${monthKey}-01`
  const [y, m] = monthKey.split('-').map(Number)
  const endDate = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)

  const { data, error } = await supabase
    .from('vehicle_daily_logs')
    .select('*')
    .gte('log_date', startDate)
    .lte('log_date', endDate)
    .order('log_date', { ascending: false })
    .order('created_at', { ascending: false })

  if (error) throw new Error(error.message || 'Не вдалося завантажити пробіг')
  return (data || []) as VehicleDailyLog[]
}

export async function createDailyLog(input: {
  vehicle_id: string
  driver_id?: string | null
  driver_name: string
  project_id?: string | null
  project_title?: string | null
  log_date: string
  morning_odometer: number
  evening_odometer: number
  morning_photo_url?: string | null
  evening_photo_url?: string | null
  avg_consumption_l_100km: number
  fuel_price_per_liter: number
  rate_per_km: number
  notes?: string | null
}): Promise<void> {
  const morning = Math.max(0, Math.round(Number(input.morning_odometer) || 0))
  const evening = Math.max(0, Math.round(Number(input.evening_odometer) || 0))
  if (evening < morning) {
    throw new Error('Вечірній пробіг не може бути меншим за ранковий')
  }

  const { error } = await supabase.from('vehicle_daily_logs').insert({
    vehicle_id: input.vehicle_id,
    driver_id: input.driver_id || null,
    driver_name: input.driver_name.trim(),
    project_id: input.project_id || null,
    project_title: input.project_title || null,
    log_date: input.log_date,
    morning_odometer: morning,
    evening_odometer: evening,
    morning_photo_url: input.morning_photo_url || null,
    evening_photo_url: input.evening_photo_url || null,
    avg_consumption_l_100km: Math.max(0, Number(input.avg_consumption_l_100km) || 0),
    fuel_price_per_liter: Math.max(0, Number(input.fuel_price_per_liter) || 0),
    rate_per_km: Math.max(0, Number(input.rate_per_km) || 0),
    notes: input.notes?.trim() || null,
  })

  if (error) throw new Error(error.message || 'Не вдалося записати пробіг')

  const { data: veh } = await supabase
    .from('vehicles')
    .select('current_odometer')
    .eq('id', input.vehicle_id)
    .maybeSingle()

  if (veh && evening > Number(veh.current_odometer || 0)) {
    await supabase
      .from('vehicles')
      .update({ current_odometer: evening })
      .eq('id', input.vehicle_id)
  }
}

export async function deleteDailyLog(id: string): Promise<void> {
  const { error } = await supabase.from('vehicle_daily_logs').delete().eq('id', id)
  if (error) throw new Error(error.message || 'Не вдалося видалити запис пробігу')
}

export async function fetchRefuelsByMonth(monthKey: string): Promise<VehicleRefuel[]> {
  const startDate = `${monthKey}-01`
  const [y, m] = monthKey.split('-').map(Number)
  const endDate = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)

  const { data, error } = await supabase
    .from('vehicle_refuels')
    .select('*')
    .gte('refuel_date', startDate)
    .lte('refuel_date', endDate)
    .order('refuel_date', { ascending: false })
    .order('created_at', { ascending: false })

  if (error) throw new Error(error.message || 'Не вдалося завантажити заправки')
  return (data || []) as VehicleRefuel[]
}

export async function createRefuel(input: {
  vehicle_id: string
  driver_id?: string | null
  driver_name: string
  project_id?: string | null
  refuel_date: string
  odometer_km?: number | null
  liters: number
  total_cost: number
  receipt_photo_url?: string | null
  notes?: string | null
}): Promise<void> {
  const liters = Number(input.liters) || 0
  const totalCost = Number(input.total_cost) || 0
  if (liters <= 0) throw new Error('Вкажіть кількість літрів більше 0')
  if (totalCost < 0) throw new Error('Вартість заправки не може бути від’ємною')

  const pricePerLiter = Number((totalCost / liters).toFixed(3))
  const odo =
    input.odometer_km !== undefined && input.odometer_km !== null && input.odometer_km > 0
      ? Math.round(Number(input.odometer_km))
      : null

  const { error } = await supabase.from('vehicle_refuels').insert({
    vehicle_id: input.vehicle_id,
    driver_id: input.driver_id || null,
    driver_name: input.driver_name.trim(),
    project_id: input.project_id || null,
    refuel_date: input.refuel_date,
    odometer_km: odo,
    liters,
    total_cost: totalCost,
    price_per_liter: pricePerLiter,
    receipt_photo_url: input.receipt_photo_url || null,
    notes: input.notes?.trim() || null,
  })

  if (error) throw new Error(error.message || 'Не вдалося записати заправку')

  if (odo !== null) {
    const { data: veh } = await supabase
      .from('vehicles')
      .select('current_odometer')
      .eq('id', input.vehicle_id)
      .maybeSingle()
    if (veh && odo > Number(veh.current_odometer || 0)) {
      await supabase
        .from('vehicles')
        .update({ current_odometer: odo })
        .eq('id', input.vehicle_id)
    }
  }
}

export async function deleteRefuel(id: string): Promise<void> {
  const { error } = await supabase.from('vehicle_refuels').delete().eq('id', id)
  if (error) throw new Error(error.message || 'Не вдалося видалити заправку')
}

export async function fetchMaintenanceByVehicle(
  vehicleId?: string
): Promise<VehicleMaintenance[]> {
  let query = supabase
    .from('vehicle_maintenance')
    .select('*')
    .order('service_date', { ascending: false })
    .order('created_at', { ascending: false })

  if (vehicleId) {
    query = query.eq('vehicle_id', vehicleId)
  }

  const { data, error } = await query
  if (error) throw new Error(error.message || 'Не вдалося завантажити історію ТО і ремонтів')
  return (data || []) as VehicleMaintenance[]
}

export async function createMaintenanceRecord(input: {
  vehicle_id: string
  category: MaintenanceCategory
  title: string
  service_date: string
  odometer_km: number
  cost: number
  interval_km?: number | null
  interval_months?: number | null
  service_station?: string | null
  notes?: string | null
  schedule_id?: string | null
}): Promise<void> {
  const odo = Math.max(0, Math.round(Number(input.odometer_km) || 0))
  const cost = Math.max(0, Number(input.cost) || 0)
  const intKm =
    input.interval_km && input.interval_km > 0 ? Math.round(Number(input.interval_km)) : null
  const intMonths =
    input.interval_months && input.interval_months > 0
      ? Math.round(Number(input.interval_months))
      : null

  const nextDueKm = intKm ? odo + intKm : null
  const nextDueDate = intMonths ? addMonthsToIsoDate(input.service_date, intMonths) : null

  const { error } = await supabase.from('vehicle_maintenance').insert({
    vehicle_id: input.vehicle_id,
    category: input.category,
    title: input.title.trim(),
    service_date: input.service_date,
    odometer_km: odo,
    cost,
    interval_km: intKm,
    interval_months: intMonths,
    next_due_km: nextDueKm,
    next_due_date: nextDueDate,
    service_station: input.service_station?.trim() || null,
    notes: input.notes?.trim() || null,
  })

  if (error) throw new Error(error.message || 'Не вдалося зберегти запис ТО/ремонту')

  const { data: veh } = await supabase
    .from('vehicles')
    .select('current_odometer, service_schedules')
    .eq('id', input.vehicle_id)
    .maybeSingle()

  if (veh) {
    const nextOdo = Math.max(Number(veh.current_odometer || 0), odo)
    const schedules: ServiceScheduleItem[] = Array.isArray(veh.service_schedules)
      ? veh.service_schedules
      : []

    const updatedSchedules = schedules.map((s) => {
      const matchById = input.schedule_id && s.id === input.schedule_id
      const matchByCat = !input.schedule_id && s.category === input.category
      if (!matchById && !matchByCat) return s
      return {
        ...s,
        lastServiceOdometer: odo,
        lastServiceDate: input.service_date,
        intervalKm: intKm ?? s.intervalKm,
        intervalMonths: intMonths ?? s.intervalMonths,
      }
    })

    await supabase
      .from('vehicles')
      .update({
        current_odometer: nextOdo,
        service_schedules: updatedSchedules,
      })
      .eq('id', input.vehicle_id)
  }
}

export async function deleteMaintenanceRecord(id: string): Promise<void> {
  const { error } = await supabase.from('vehicle_maintenance').delete().eq('id', id)
  if (error) throw new Error(error.message || 'Не вдалося видалити запис ТО/ремонту')
}
const CUSTOM_PRESETS_STORAGE_KEY = 'crm_custom_eu_vehicle_presets_v1'

export function getCustomVehiclePresets(): EuVehiclePreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function getAllVehiclePresets(): EuVehiclePreset[] {
  return [...getCustomVehiclePresets(), ...EU_VEHICLE_PRESETS]
}

export function saveCustomVehiclePreset(input: {
  name: string
  fuelType: FuelType
  vehicleClass: VehicleClass
  defaultConsumptionL100km: number
  schedules: ServiceScheduleItem[]
}): EuVehiclePreset | null {
  const cleanName = input.name.trim()
  if (!cleanName) return null

  const current = getCustomVehiclePresets()
  const normalized = cleanName.toLowerCase()
  const exists = current.some((p) => p.label.toLowerCase() === normalized)
  if (exists) return null

  const newPreset: EuVehiclePreset = {
    id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label: `${cleanName} (Моє авто · ${FUEL_TYPE_LABELS[input.fuelType]})`,
    make: cleanName,
    model: '',
    fuelType: input.fuelType,
    vehicleClass: input.vehicleClass,
    defaultConsumptionL100km: Math.max(0, Number(input.defaultConsumptionL100km) || 0),
    schedules: input.schedules.map(({ lastServiceDate: _d, lastServiceOdometer: _o, ...rest }) => rest),
  }

  try {
    localStorage.setItem(CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify([newPreset, ...current]))
  } catch {
    // ігноруємо помилки квоти сховища
  }
  return newPreset
}