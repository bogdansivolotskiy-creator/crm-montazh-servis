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
  can_view_salaries?: boolean;
  can_approve_expenses?: boolean;
  can_delete_records?: boolean;
  can_export_data?: boolean;

  can_view_company_turnover?: boolean;
  can_view_company_profit?: boolean;
  can_view_project_profit?: boolean;
  can_view_project_budget?: boolean;
  can_view_project_actual_costs?: boolean;
  can_view_project_material_budget?: boolean;
  can_view_client_prices?: boolean;
  can_view_all_salaries?: boolean;
  can_view_own_salary?: boolean;
  can_view_fuel_expenses?: boolean;
  can_view_own_car_compensation?: boolean;

  requires_owner_finance_approval?: boolean;
  requires_exec_approval?: boolean;

  modules?: Partial<Record<CrmModuleKey, AccessLevel>>;
  blocked_modules?: CrmModuleKey[];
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

function isAccessLevel(value: unknown): value is AccessLevel {
  return value === "none" || value === "own" || value === "read" || value === "full";
}

const MODULE_KEYS: readonly CrmModuleKey[] = [
  "large_projects",
  "quick_requests",
  "clients",
  "calendar",
  "team",
  "vehicles",
  "warehouse",
  "finances",
  "documents",
  "photos",
  "staff",
];

const BOOL_OVERRIDE_KEYS = [
  "all_projects_access",
  "all_clients_access",
  "can_view_purchase_prices",
  "can_view_finances",
  "can_view_salaries",
  "can_approve_expenses",
  "can_delete_records",
  "can_export_data",
  "can_view_company_turnover",
  "can_view_company_profit",
  "can_view_project_profit",
  "can_view_project_budget",
  "can_view_project_actual_costs",
  "can_view_project_material_budget",
  "can_view_client_prices",
  "can_view_all_salaries",
  "can_view_own_salary",
  "can_view_fuel_expenses",
  "can_view_own_car_compensation",
  "requires_owner_finance_approval",
  "requires_exec_approval",
] as const satisfies readonly (keyof PermissionOverrides)[];

export function computeEffectivePermissions(
  primaryRole: SystemRole,
  additionalRoles: SystemRole[] = [],
  matrixByRole: Partial<Record<SystemRole, RolePermissions>> = {},
  overrides: PermissionOverrides = {}
): RolePermissions | null {
  const activeRoles = Array.from(new Set<SystemRole>([primaryRole, ...additionalRoles]));
  const rows = activeRoles
    .map((r) => matrixByRole[r] ?? DEFAULT_ROLE_PERMISSIONS[r])
    .filter((row): row is RolePermissions => Boolean(row));

  if (rows.length === 0) return null;

  const isOwner = activeRoles.includes("owner");
  const isDirector = activeRoles.includes("director");
  const base = rows[0];

  const mergedModules = MODULE_KEYS.reduce((acc, key) => {
    acc[key] = rows.reduce((level, r) => maxAccess(level, r[key]), "none" as AccessLevel);
    return acc;
  }, {} as Record<CrmModuleKey, AccessLevel>);

  const merged: RolePermissions = {
    ...base,
    ...mergedModules,
    role: primaryRole,
    title_uk:
      activeRoles.length > 1
        ? rows.map((r) => r.title_uk).join(" + ")
        : base.title_uk,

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

    can_edit_owner: isOwner,
    requires_owner_finance_approval: !isOwner && isDirector,
    requires_exec_approval: !isOwner && !isDirector && rows.some((r) => r.requires_exec_approval),
  };

  if (isOwner || isDirector) {
    merged.staff = "full";
    merged.can_view_salaries = true;
    merged.can_view_all_salaries = true;
    merged.can_view_finances = true;
  }

  const safeOverrides = overrides ?? {};

  for (const key of BOOL_OVERRIDE_KEYS) {
    const val = safeOverrides[key];
    if (typeof val === "boolean") {
      (merged as unknown as Record<string, boolean>)[key] = val;
    }
  }

  if (safeOverrides.modules && typeof safeOverrides.modules === "object") {
    for (const modKey of MODULE_KEYS) {
      const level = safeOverrides.modules[modKey];
      if (isAccessLevel(level)) {
        merged[modKey] = level;
      }
    }
  }

  if (Array.isArray(safeOverrides.blocked_modules)) {
    for (const modKey of MODULE_KEYS) {
      if (safeOverrides.blocked_modules.includes(modKey)) {
        merged[modKey] = "none";
      }
    }
  }

  // Жорсткі інваріанти безпеки (застосовуються після всіх overrides)
  if (!isOwner) {
    merged.can_edit_owner = false;
  }

  if (merged.can_view_finances === false) {
    merged.finances = "none";
    merged.can_approve_expenses = false;
    merged.can_view_company_turnover = false;
    merged.can_view_company_profit = false;
    merged.can_view_project_profit = false;
    merged.can_view_project_budget = false;
    merged.can_view_project_actual_costs = false;
    merged.can_view_project_material_budget = false;
    merged.can_view_client_prices = false;
    merged.can_view_fuel_expenses = false;
  }

  if (merged.can_view_salaries === false) {
    merged.can_view_all_salaries = false;
    merged.can_view_own_salary = false;
  }

  return merged;
}
