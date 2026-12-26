export type SystemRole =
  | "owner"
  | "director"
  | "installation_manager"
  | "site_foreman"
  | "technician"
  | "sales_lead"
  | "sales_manager"
  | "warehouse_manager"
  | "warehouse_worker"
  | "purchasing_manager"
  | "finance_manager"
  | "accountant"
  | "fleet_manager"
  | "driver";

export type AccessLevel = "none" | "own" | "read" | "full";

export type CrmModuleKey =
  | "large_projects"
  | "quick_requests"
  | "clients"
  | "calendar"
  | "team"
  | "vehicles"
  | "warehouse"
  | "finances"
  | "documents"
  | "photos"
  | "staff";

export interface RolePermissions {
  role: SystemRole;
  title_uk: string;
  level_group: string;

  // Доступ до модулів CRM
  large_projects: AccessLevel;
  quick_requests: AccessLevel;
  clients: AccessLevel;
  calendar: AccessLevel;
  team: AccessLevel;
  vehicles: AccessLevel;
  warehouse: AccessLevel;
  finances: AccessLevel;
  documents: AccessLevel;
  photos: AccessLevel;
  staff: AccessLevel;

  // Ключові налаштування конструктора прав
  all_projects_access: boolean;
  all_clients_access: boolean;
  can_view_purchase_prices: boolean;
  can_view_finances: boolean;
  can_view_salaries: boolean;
  can_approve_expenses: boolean;
  can_delete_records: boolean;
  can_export_data: boolean;

  // Детальні фінансові прапорці
  can_view_company_turnover: boolean;
  can_view_company_profit: boolean;
  can_view_project_profit: boolean;
  can_view_project_budget: boolean;
  can_view_project_actual_costs: boolean;
  can_view_project_material_budget: boolean;
  can_view_client_prices: boolean;
  can_view_all_salaries: boolean;
  can_view_own_salary: boolean;
  can_view_fuel_expenses: boolean;
  can_view_own_car_compensation: boolean;

  // Контроль узгоджень та захист власника
  can_edit_owner: boolean;
  requires_owner_finance_approval: boolean;
  requires_exec_approval: boolean;
}

export interface RoleCatalogItem {
  code: string;
  value: SystemRole;
  label: string;
  subtitle: string;
  group: string;
}

export const SYSTEM_ROLES_CATALOG: readonly RoleCatalogItem[] = [
  { code: "01", value: "owner", label: "Власник", subtitle: "Повний контроль", group: "1. Керівництво" },
  { code: "02", value: "director", label: "Директор", subtitle: "Управління компанією", group: "1. Керівництво" },
  { code: "03", value: "installation_manager", label: "Керівник монтажного відділу", subtitle: "Великі монтажі та швидкі заявки", group: "2. Монтажний відділ" },
  { code: "04", value: "site_foreman", label: "Бригадир об'єкта", subtitle: "Контроль своїх об'єктів", group: "2. Монтажний відділ" },
  { code: "05", value: "technician", label: "Монтажник", subtitle: "Виконання робіт", group: "2. Монтажний відділ" },
  { code: "06", value: "sales_lead", label: "Керівник продажів", subtitle: "Управління продажами", group: "3. Продажі" },
  { code: "07", value: "sales_manager", label: "Менеджер продажів", subtitle: "Клієнти та кошториси", group: "3. Продажі" },
  { code: "08", value: "warehouse_manager", label: "Завідувач складу", subtitle: "Управління складом", group: "4. Склад та закупівлі" },
  { code: "09", value: "warehouse_worker", label: "Комірник", subtitle: "Рух матеріалів", group: "4. Склад та закупівлі" },
  { code: "10", value: "purchasing_manager", label: "Закупівельник", subtitle: "Постачальники та закупівлі", group: "4. Склад та закупівлі" },
  { code: "11", value: "finance_manager", label: "Фінансовий менеджер", subtitle: "Фінанси та рентабельність", group: "5. Фінанси" },
  { code: "12", value: "accountant", label: "Бухгалтер", subtitle: "Облік та документи", group: "5. Фінанси" },
  { code: "13", value: "fleet_manager", label: "Відповідальний за транспорт", subtitle: "Автомобілі та логістика", group: "6. Транспорт" },
  { code: "14", value: "driver", label: "Водій", subtitle: "Маршрути та автомобіль", group: "6. Транспорт" },
];

export const ASSIGNABLE_ROLES: readonly RoleCatalogItem[] = SYSTEM_ROLES_CATALOG.filter(
  (r) => r.value !== "owner"
);

export const ROLE_LABELS: Record<SystemRole, string> = Object.fromEntries(
  SYSTEM_ROLES_CATALOG.map((r) => [r.value, `${r.code} · ${r.label}`])
) as Record<SystemRole, string>;

const FULL_ACCESS_PERMISSIONS: Omit<RolePermissions, "role" | "title_uk" | "level_group"> = {
  large_projects: "full",
  quick_requests: "full",
  clients: "full",
  calendar: "full",
  team: "full",
  vehicles: "full",
  warehouse: "full",
  finances: "full",
  documents: "full",
  photos: "full",
  staff: "full",

  all_projects_access: true,
  all_clients_access: true,
  can_view_purchase_prices: true,
  can_view_finances: true,
  can_view_salaries: true,
  can_approve_expenses: true,
  can_delete_records: true,
  can_export_data: true,

  can_view_company_turnover: true,
  can_view_company_profit: true,
  can_view_project_profit: true,
  can_view_project_budget: true,
  can_view_project_actual_costs: true,
  can_view_project_material_budget: true,
  can_view_client_prices: true,
  can_view_all_salaries: true,
  can_view_own_salary: true,
  can_view_fuel_expenses: true,
  can_view_own_car_compensation: true,

  can_edit_owner: true,
  requires_owner_finance_approval: false,
  requires_exec_approval: false,
};

const BASE_RESTRICTED_PERMISSIONS: Omit<RolePermissions, "role" | "title_uk" | "level_group"> = {
  large_projects: "none",
  quick_requests: "none",
  clients: "none",
  calendar: "none",
  team: "none",
  vehicles: "none",
  warehouse: "none",
  finances: "none",
  documents: "none",
  photos: "none",
  staff: "none",

  all_projects_access: false,
  all_clients_access: false,
  can_view_purchase_prices: false,
  can_view_finances: false,
  can_view_salaries: false,
  can_approve_expenses: false,
  can_delete_records: false,
  can_export_data: false,

  can_view_company_turnover: false,
  can_view_company_profit: false,
  can_view_project_profit: false,
  can_view_project_budget: false,
  can_view_project_actual_costs: false,
  can_view_project_material_budget: false,
  can_view_client_prices: false,
  can_view_all_salaries: false,
  can_view_own_salary: false,
  can_view_fuel_expenses: false,
  can_view_own_car_compensation: false,

  can_edit_owner: false,
  requires_owner_finance_approval: false,
  requires_exec_approval: false,
};

function makeRole(
  role: SystemRole,
  title_uk: string,
  level_group: string,
  overrides: Partial<Omit<RolePermissions, "role" | "title_uk" | "level_group">>
): RolePermissions {
  return Object.freeze({
    ...BASE_RESTRICTED_PERMISSIONS,
    ...overrides,
    role,
    title_uk,
    level_group,
    can_edit_owner: role === "owner" ? (overrides.can_edit_owner ?? true) : false,
  });
}

export const DEFAULT_ROLE_PERMISSIONS: Readonly<Record<SystemRole, RolePermissions>> = Object.freeze({
  owner: makeRole("owner", "Власник", "1. Керівництво", FULL_ACCESS_PERMISSIONS),
  director: makeRole("director", "Директор", "1. Керівництво", {
    ...FULL_ACCESS_PERMISSIONS,
    can_edit_owner: false,
    requires_owner_finance_approval: true,
  }),
  installation_manager: makeRole("installation_manager", "Керівник монтажного відділу", "2. Монтажний відділ", {
    large_projects: "full",
    quick_requests: "full",
    clients: "read",
    calendar: "full",
    team: "read",
    vehicles: "read",
    warehouse: "full",
    documents: "read",
    photos: "full",
    all_projects_access: true,
    all_clients_access: true,
    can_view_project_material_budget: true,
  }),
  site_foreman: makeRole("site_foreman", "Бригадир об'єкта", "2. Монтажний відділ", {
    large_projects: "own",
    quick_requests: "own",
    clients: "own",
    calendar: "own",
    team: "own",
    documents: "own",
    photos: "own",
  }),
  technician: makeRole("technician", "Монтажник", "2. Монтажний відділ", {
    large_projects: "own",
    quick_requests: "own",
    calendar: "own",
    photos: "own",
  }),
  sales_lead: makeRole("sales_lead", "Керівник продажів", "3. Продажі", {
    large_projects: "read",
    quick_requests: "full",
    clients: "full",
    calendar: "read",
    warehouse: "read",
    documents: "full",
    photos: "read",
    all_clients_access: true,
    can_export_data: true,
    can_view_client_prices: true,
  }),
  sales_manager: makeRole("sales_manager", "Менеджер продажів", "3. Продажі", {
    quick_requests: "own",
    clients: "own",
    calendar: "own",
    warehouse: "read",
    documents: "own",
    photos: "read",
    can_view_client_prices: true,
  }),
  warehouse_manager: makeRole("warehouse_manager", "Завідувач складу", "4. Склад та закупівлі", {
    large_projects: "read",
    quick_requests: "read",
    vehicles: "read",
    warehouse: "full",
    photos: "read",
    all_projects_access: true,
    can_view_purchase_prices: true,
    can_export_data: true,
    can_view_project_material_budget: true,
  }),
  warehouse_worker: makeRole("warehouse_worker", "Комірник", "4. Склад та закупівлі", {
    warehouse: "own",
    photos: "own",
  }),
  purchasing_manager: makeRole("purchasing_manager", "Закупівельник", "4. Склад та закупівлі", {
    large_projects: "read",
    quick_requests: "read",
    warehouse: "full",
    all_projects_access: true,
    can_view_purchase_prices: true,
    can_view_project_material_budget: true,
  }),
  finance_manager: makeRole("finance_manager", "Фінансовий менеджер", "5. Фінанси", {
    large_projects: "read",
    quick_requests: "read",
    clients: "read",
    warehouse: "read",
    finances: "full",
    documents: "full",
    all_projects_access: true,
    all_clients_access: true,
    can_view_purchase_prices: true,
    can_view_finances: true,
    can_view_salaries: true,
    can_export_data: true,
    can_view_company_turnover: true,
    can_view_company_profit: true,
    can_view_project_profit: true,
    can_view_project_budget: true,
    can_view_project_actual_costs: true,
    can_view_project_material_budget: true,
    can_view_client_prices: true,
    can_view_all_salaries: true,
    can_view_own_salary: true,
    can_view_fuel_expenses: true,
    requires_exec_approval: true,
  }),
  accountant: makeRole("accountant", "Бухгалтер", "5. Фінанси", {
    large_projects: "read",
    quick_requests: "read",
    clients: "read",
    warehouse: "read",
    finances: "read",
    documents: "full",
    all_projects_access: true,
    all_clients_access: true,
    can_view_purchase_prices: true,
    can_view_finances: true,
    can_view_salaries: true,
    can_export_data: true,
    can_view_company_turnover: true,
    can_view_project_budget: true,
    can_view_project_actual_costs: true,
    can_view_project_material_budget: true,
    can_view_client_prices: true,
    can_view_all_salaries: true,
    can_view_own_salary: true,
    can_view_fuel_expenses: true,
  }),
  fleet_manager: makeRole("fleet_manager", "Відповідальний за транспорт", "6. Транспорт", {
    large_projects: "read",
    quick_requests: "read",
    calendar: "read",
    vehicles: "full",
    all_projects_access: true,
    can_view_fuel_expenses: true,
    can_view_own_car_compensation: true,
  }),
  driver: makeRole("driver", "Водій", "6. Транспорт", {
    quick_requests: "own",
    calendar: "own",
    vehicles: "own",
    photos: "own",
    can_view_own_car_compensation: true,
  }),
});
