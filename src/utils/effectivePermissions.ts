import {
  DEFAULT_ROLE_PERMISSIONS,
  type AccessLevel,
  type CrmModuleKey,
  type RolePermissions,
  type SystemRole,
} from "../constants/roles";

export interface PermissionOverrides {
  all_projects_access?: boolean;
  all_clients_access?: boolean;
  can_view_purchase_prices?: boolean;
  can_view_finances?: boolean;
  can_view_project_profit?: boolean;
  can_view_project_budget?: boolean;
  can_view_project_actual_costs?: boolean;
  can_view_salaries?: boolean;
  can_approve_expenses?: boolean;
  can_delete_records?: boolean;
  can_export_data?: boolean;
  modules?: Partial<Record<CrmModuleKey, AccessLevel>>;
}

const ACCESS_RANK: Record<AccessLevel, number> = {
  none: 0,
  own: 1,
  read: 2,
  full: 3,
};

function maxAccess(a: AccessLevel, b: AccessLevel): AccessLevel {
  return ACCESS_RANK[a] >= ACCESS_RANK[b] ? a : b;
}

export function computeEffectivePermissions(
  primaryRole: SystemRole,
  additionalRoles: SystemRole[] = [],
  matrixByRole: Partial<Record<SystemRole, RolePermissions>>,
  overrides: PermissionOverrides = {}
): RolePermissions | null {
  const activeRoles = Array.from(new Set<SystemRole>([primaryRole, ...additionalRoles]));
  const rows = activeRoles
    .map((r) => matrixByRole[r] ?? DEFAULT_ROLE_PERMISSIONS[r])
    .filter((row): row is RolePermissions => Boolean(row));

  if (rows.length === 0) return null;

  const base = rows[0];
  const merged: RolePermissions = {
    ...base,
    large_projects: rows.reduce((acc, r) => maxAccess(acc, r.large_projects), "none" as AccessLevel),
    quick_requests: rows.reduce((acc, r) => maxAccess(acc, r.quick_requests), "none" as AccessLevel),
    clients: rows.reduce((acc, r) => maxAccess(acc, r.clients), "none" as AccessLevel),
    calendar: rows.reduce((acc, r) => maxAccess(acc, r.calendar), "none" as AccessLevel),
    team: rows.reduce((acc, r) => maxAccess(acc, r.team), "none" as AccessLevel),
    vehicles: rows.reduce((acc, r) => maxAccess(acc, r.vehicles), "none" as AccessLevel),
    warehouse: rows.reduce((acc, r) => maxAccess(acc, r.warehouse), "none" as AccessLevel),
    finances: rows.reduce((acc, r) => maxAccess(acc, r.finances), "none" as AccessLevel),
    documents: rows.reduce((acc, r) => maxAccess(acc, r.documents), "none" as AccessLevel),
    photos: rows.reduce((acc, r) => maxAccess(acc, r.photos), "none" as AccessLevel),
    staff: rows.reduce((acc, r) => maxAccess(acc, r.staff), "none" as AccessLevel),

    all_projects_access: rows.some((r) => r.all_projects_access),
    all_clients_access: rows.some((r) => r.all_clients_access),
    can_view_purchase_prices: rows.some((r) => r.can_view_purchase_prices),
    can_view_finances: rows.some((r) => r.can_view_finances),
    can_view_salaries: rows.some((r) => r.can_view_salaries),
    can_approve_expenses: rows.some((r) => r.can_approve_expenses),
    can_delete_records: rows.some((r) => r.can_delete_records),
    can_export_data: rows.some((r) => r.can_export_data),

    can_view_company_turnover: rows.some((r) => r.can_view_company_turnover),
    can_view_company_profit: rows.some((r) => r.can_view_company_profit),
    can_view_project_profit: rows.some((r) => r.can_view_project_profit),
    can_view_project_budget: rows.some((r) => r.can_view_project_budget),
    can_view_project_actual_costs: rows.some((r) => r.can_view_project_actual_costs),
    can_view_project_material_budget: rows.some((r) => r.can_view_project_material_budget),
    can_view_client_prices: rows.some((r) => r.can_view_client_prices),
    can_view_all_salaries: rows.some((r) => r.can_view_all_salaries),
    can_view_own_salary: rows.some((r) => r.can_view_own_salary),
    can_view_fuel_expenses: rows.some((r) => r.can_view_fuel_expenses),
    can_view_own_car_compensation: rows.some((r) => r.can_view_own_car_compensation),
  };

  if (typeof overrides.all_projects_access === "boolean") {
    merged.all_projects_access = overrides.all_projects_access;
  }
  if (typeof overrides.all_clients_access === "boolean") {
    merged.all_clients_access = overrides.all_clients_access;
  }
  if (typeof overrides.can_view_purchase_prices === "boolean") {
    merged.can_view_purchase_prices = overrides.can_view_purchase_prices;
  }
  if (typeof overrides.can_view_finances === "boolean") {
    merged.can_view_finances = overrides.can_view_finances;
    if (!overrides.can_view_finances) {
      merged.can_view_company_turnover = false;
      merged.can_view_company_profit = false;
      merged.can_view_project_profit = false;
      merged.can_view_project_budget = false;
      merged.can_view_project_actual_costs = false;
    }
  }
  if (typeof overrides.can_view_project_profit === "boolean") {
    merged.can_view_project_profit = overrides.can_view_project_profit;
  }
  if (typeof overrides.can_view_project_budget === "boolean") {
    merged.can_view_project_budget = overrides.can_view_project_budget;
  }
  if (typeof overrides.can_view_project_actual_costs === "boolean") {
    merged.can_view_project_actual_costs = overrides.can_view_project_actual_costs;
  }
  if (typeof overrides.can_view_salaries === "boolean") {
    merged.can_view_salaries = overrides.can_view_salaries;
    merged.can_view_all_salaries = overrides.can_view_salaries;
  }
  if (typeof overrides.can_approve_expenses === "boolean") {
    merged.can_approve_expenses = overrides.can_approve_expenses;
  }
  if (typeof overrides.can_delete_records === "boolean") {
    merged.can_delete_records = overrides.can_delete_records;
  }
  if (typeof overrides.can_export_data === "boolean") {
    merged.can_export_data = overrides.can_export_data;
  }

  if (overrides.modules) {
    for (const [modKey, level] of Object.entries(overrides.modules)) {
      if (level) {
        merged[modKey as CrmModuleKey] = level;
      }
    }
  }

  return merged;
}