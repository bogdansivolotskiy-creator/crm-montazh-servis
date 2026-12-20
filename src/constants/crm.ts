export interface WorkSphereOption {
  id: string
  label: string
}

export const WORK_SPHERES: WorkSphereOption[] = [
  { id: 'general', label: 'Загальний' },
  { id: 'hvac', label: 'Кондиціювання' },
  { id: 'ventilation', label: 'Вентиляція' },
  { id: 'heat_pump', label: 'Тепловий насос' },
  { id: 'boiler_room', label: 'Котельня' },
  { id: 'solar_panels', label: 'Сонячні панелі' },
  { id: 'refrigeration', label: 'Холодильна техніка' },
  { id: 'electrical', label: 'Електрика' },
  { id: 'plumbing', label: 'Сантехніка' },
]

export const BOILER_HEAT_SOURCES: WorkSphereOption[] = [
  { id: 'heat_pump', label: 'Тепловий насос' },
  { id: 'gas_boiler', label: 'Газовий котел' },
  { id: 'electric_boiler', label: 'Електрокотел' },
  { id: 'solar_collector', label: 'Сонячний колектор' },
  { id: 'wood_boiler', label: "Дров'яний котел" },
]

export const BOILER_EQUIPMENT_OPTIONS: WorkSphereOption[] = [
  { id: 'buffer_tank', label: 'Буферна ємність' },
  { id: 'dhw_boiler', label: 'Бойлер ГВП' },
  { id: 'hydraulic_separator', label: 'Гідрострілка / колектор' },
  { id: 'pump_groups', label: 'Насосні групи' },
  { id: 'safety_expansion', label: 'Група безпеки / розширювальний бак' },
  { id: 'mixing_automation', label: 'Змішувальний вузол / автоматика' },
  { id: 'flue_piping', label: 'Димохід / теплоізоляція' },
]

export const REFRIGERATION_WORK_MODES: WorkSphereOption[] = [
  { id: 'cold_mount', label: 'Монтаж промхолоду' },
  { id: 'cold_service', label: 'Сервісне обслуговування (ТО)' },
  { id: 'cold_repair', label: 'Аварійний ремонт / витік фреону' },
  { id: 'cold_commissioning', label: 'Пусконалагодження / автоматика' },
]

export const REFRIGERATION_SYSTEMS: WorkSphereOption[] = [
  { id: 'cold_chambers', label: 'Холодильні та морозильні камери' },
  { id: 'chillers', label: 'Чилери та системи охолодження рідини' },
  { id: 'compressor_racks', label: 'Компресорні централі / агрегати' },
  { id: 'condensers_drycoolers', label: 'Конденсатори / драйкулери' },
  { id: 'display_lines', label: 'Торговельний холод / лінії' },
  { id: 'shock_freezing', label: 'Камери шокової заморозки' },
]

const SPHERE_LABELS_MAP = new Map<string, string>(
  WORK_SPHERES.map((item) => [item.id, item.label])
)

export function getSphereLabel(sphereId: string): string {
  return SPHERE_LABELS_MAP.get(sphereId) || sphereId
}