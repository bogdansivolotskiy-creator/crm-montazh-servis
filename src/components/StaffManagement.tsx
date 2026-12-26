import React, { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import {
  ASSIGNABLE_ROLES,
  ROLE_LABELS,
  SYSTEM_ROLES_CATALOG,
  type AccessLevel,
  type CrmModuleKey,
  type RolePermissions,
  type SystemRole,
} from "../constants/roles";
import type { PermissionOverrides } from "../utils/effectivePermissions";

export type StaffRole = SystemRole;

export interface StaffMember {
  id: string;
  email: string;
  full_name: string | null;
  role: SystemRole;
  additional_roles?: SystemRole[] | null;
  permission_overrides?: PermissionOverrides | null;
  company_id: string | null;
  is_active: boolean;
  created_at?: string;
}

interface RoleChangeRequest {
  id: string;
  company_id: string;
  target_user_id: string;
  requested_by: string;
  proposed_role: SystemRole;
  proposed_additional_roles: SystemRole[];
  proposed_overrides: PermissionOverrides;
  status: "pending" | "approved" | "rejected";
  created_at: string;
}

interface StaffManagementProps {
  currentUserRole: SystemRole;
  currentUserId: string;
  companyId?: string;
}

type StaffTab = "members" | "roles" | "matrix";

const OVERRIDE_FLAGS: { key: keyof PermissionOverrides; label: string }[] = [
  { key: "all_projects_access", label: "Доступ до всіх об'єктів (вимк. = тільки призначені)" },
  { key: "all_clients_access", label: "Доступ до всіх клієнтів (вимк. = тільки свої)" },
  { key: "can_view_purchase_prices", label: "Доступ до закупівельних цін" },
  { key: "can_view_finances", label: "Доступ до фінансових показників" },
  { key: "can_view_salaries", label: "Доступ до зарплат працівників" },
  { key: "can_approve_expenses", label: "Дозвіл на затвердження витрат" },
  { key: "can_delete_records", label: "Дозвіл на видалення або скасування записів" },
  { key: "can_export_data", label: "Дозвіл на експорт інформації" },
  { key: "requires_owner_finance_approval", label: "Фінанси потребують узгодження власника" },
  { key: "requires_exec_approval", label: "Витрати/видалення потребують узгодження керівництва" },
];

const CONSTRUCTOR_MODULES: { key: CrmModuleKey; label: string }[] = [
  { key: "large_projects", label: "Великі монтажі" },
  { key: "quick_requests", label: "Швидкі заявки" },
  { key: "clients", label: "Клієнти" },
  { key: "calendar", label: "Календар" },
  { key: "team", label: "Команда" },
  { key: "vehicles", label: "Транспорт" },
  { key: "warehouse", label: "Склад" },
  { key: "finances", label: "Фінанси" },
  { key: "documents", label: "Документи" },
  { key: "photos", label: "Фото" },
  { key: "staff", label: "Персонал" },
];

export const StaffManagement: React.FC<StaffManagementProps> = ({
  currentUserRole,
  currentUserId,
  companyId,
}) => {
  const [activeTab, setActiveTab] = useState<StaffTab>("members");
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [pendingRequests, setPendingRequests] = useState<RoleChangeRequest[]>([]);
  const [matrix, setMatrix] = useState<RolePermissions[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [creating, setCreating] = useState<boolean>(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [fullName, setFullName] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [role, setRole] = useState<SystemRole>("technician");

  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [draftPrimaryRole, setDraftPrimaryRole] = useState<SystemRole>("technician");
  const [draftAdditionalRoles, setDraftAdditionalRoles] = useState<SystemRole[]>([]);
  const [draftOverrides, setDraftOverrides] = useState<PermissionOverrides>({});

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [credentialsBox, setCredentialsBox] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const isOwner = currentUserRole === "owner";
  const isDirector = currentUserRole === "director";
  const canManage = isOwner || isDirector;

  const canModifyMember = (member: StaffMember): boolean => {
    if (!canManage) return false;
    if (member.id === currentUserId) return false;
    if (member.role === "owner") return false;
    if (isDirector && member.role === "director") return false;
    return true;
  };

  const loadStaff = async () => {
    setLoading(true);
    setErrorMsg(null);

    let query = supabase
      .from("profiles")
      .select(
        "id, email, full_name, role, additional_roles, permission_overrides, company_id, is_active, created_at"
      )
      .order("created_at", { ascending: true });

    if (companyId) {
      query = query.eq("company_id", companyId);
    }

    const { data, error } = await query;

    if (error) {
      setErrorMsg("Не вдалося завантажити список персоналу: " + error.message);
      setStaff([]);
    } else {
      setStaff((data as StaffMember[]) || []);
    }

    if (canManage) {
      let reqQuery = supabase
        .from("role_change_requests")
        .select("*")
        .eq("status", "pending")
        .order("created_at", { ascending: false });

      if (companyId) {
        reqQuery = reqQuery.eq("company_id", companyId);
      }

      const { data: reqData } = await reqQuery;
      setPendingRequests((reqData as RoleChangeRequest[]) || []);
    }

    const { data: matrixData } = await supabase.from("role_permissions").select("*");
    if (Array.isArray(matrixData)) {
      const ordered = SYSTEM_ROLES_CATALOG.map((item) =>
        (matrixData as RolePermissions[]).find((m) => m.role === item.value)
      ).filter((x): x is RolePermissions => Boolean(x));
      setMatrix(ordered);
    }

    setLoading(false);
  };

  useEffect(() => {
    void loadStaff();
  }, [companyId]);

  const handleGeneratePassword = () => {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
    let generated = "";
    for (let i = 0; i < 10; i++) {
      generated += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    setPassword(generated);
  };

  const handleCreateWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) {
      setErrorMsg("Недостатньо прав для створення акаунтів працівників.");
      return;
    }

    setCreating(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setCredentialsBox(null);
    setCopied(false);

    const normalizedEmail = email.trim().toLowerCase();
    const roleToCreate: SystemRole = isDirector && role === "director" ? "installation_manager" : role;

    const { data, error } = await supabase.functions.invoke("rapid-processor", {
      body: {
        email: normalizedEmail,
        password,
        full_name: fullName.trim(),
        role: roleToCreate,
      },
    });

    setCreating(false);

    if (error || data?.error) {
      let detail = data?.error || error?.message || "Не вдалося створити працівника";
      if (error && typeof error === "object" && "context" in error && error.context) {
        try {
          const ctx = error.context as Response;
          if (typeof ctx.json === "function") {
            const parsed = await ctx.json();
            if (parsed?.error) detail = parsed.error;
          }
        } catch {
          // ігноруємо помилку парсингу
        }
      }
      setErrorMsg(detail);
      return;
    }

    const shareText = [
      "Вхід до CRM:",
      `Посилання: ${window.location.origin}`,
      `Email: ${normalizedEmail}`,
      `Пароль: ${password}`,
      `Роль: ${ROLE_LABELS[roleToCreate] || roleToCreate}`,
    ].join("\n");

    setCredentialsBox(shareText);
    setSuccessMsg(`Акаунт для ${normalizedEmail} створено.`);
    setFullName("");
    setEmail("");
    setPassword("");
    setRole("technician");

    await loadStaff();
  };

  const submitDirectorProposal = async (
    member: StaffMember,
    proposedRole: SystemRole,
    proposedAdditionalRoles: SystemRole[],
    proposedOverrides: PermissionOverrides
  ) => {
    const resolvedCompanyId = member.company_id || companyId;
    if (!resolvedCompanyId) {
      setErrorMsg("Не визначено company_id для створення заявки на узгодження.");
      return;
    }

    const cleanedAdditional = proposedAdditionalRoles.filter((r) => r !== proposedRole);

    const { error: delErr } = await supabase
      .from("role_change_requests")
      .delete()
      .eq("target_user_id", member.id)
      .eq("status", "pending");

    if (delErr) {
      setErrorMsg("Не вдалося оновити чергу заявок: " + delErr.message);
      return;
    }

    const { error } = await supabase.from("role_change_requests").insert({
      company_id: resolvedCompanyId,
      target_user_id: member.id,
      requested_by: currentUserId,
      proposed_role: proposedRole,
      proposed_additional_roles: cleanedAdditional,
      proposed_overrides: proposedOverrides,
      status: "pending",
    });

    if (error) {
      setErrorMsg("Не вдалося надіслати заявку на узгодження власнику: " + error.message);
      return;
    }

    setSuccessMsg(
      `Заявку на зміну ролі/прав для ${member.full_name || member.email} надіслано власнику на узгодження.`
    );
    await loadStaff();
  };

  const handleRoleChange = async (member: StaffMember, nextRole: SystemRole) => {
    if (!canModifyMember(member)) return;
    if (member.role === nextRole) return;

    setBusyId(member.id);
    setErrorMsg(null);
    setSuccessMsg(null);

    if (isDirector) {
      await submitDirectorProposal(
        member,
        nextRole,
        Array.isArray(member.additional_roles) ? member.additional_roles : [],
        member.permission_overrides && typeof member.permission_overrides === "object"
          ? member.permission_overrides
          : {}
      );
      setBusyId(null);
      return;
    }

    const { error } = await supabase
      .from("profiles")
      .update({ role: nextRole })
      .eq("id", member.id);

    setBusyId(null);

    if (error) {
      setErrorMsg("Не вдалося змінити роль: " + error.message);
      return;
    }

    setStaff((prev) =>
      prev.map((item) => (item.id === member.id ? { ...item, role: nextRole } : item))
    );
    setSuccessMsg(
      `Роль для ${member.email} змінено на ${ROLE_LABELS[nextRole] || nextRole}.`
    );
  };

  const handleToggleActive = async (member: StaffMember) => {
    if (!canModifyMember(member)) return;

    const nextActive = !member.is_active;
    setBusyId(member.id);
    setErrorMsg(null);
    setSuccessMsg(null);

    const { error } = await supabase
      .from("profiles")
      .update({ is_active: nextActive })
      .eq("id", member.id);

    setBusyId(null);

    if (error) {
      setErrorMsg("Не вдалося оновити статус доступу: " + error.message);
      return;
    }

    setStaff((prev) =>
      prev.map((item) => (item.id === member.id ? { ...item, is_active: nextActive } : item))
    );
    setSuccessMsg(
      nextActive
        ? `Доступ для ${member.email} відновлено.`
        : `Доступ для ${member.email} заблоковано.`
    );
  };

  const openConstructor = (member: StaffMember) => {
    if (editingMemberId === member.id) {
      setEditingMemberId(null);
      return;
    }
    const existingPending = pendingRequests.find((r) => r.target_user_id === member.id);

    setEditingMemberId(member.id);
    setDraftPrimaryRole(existingPending ? existingPending.proposed_role : member.role);
    setDraftAdditionalRoles(
      existingPending
        ? existingPending.proposed_additional_roles
        : Array.isArray(member.additional_roles)
        ? member.additional_roles
        : []
    );
    setDraftOverrides(
      existingPending
        ? { ...existingPending.proposed_overrides }
        : member.permission_overrides && typeof member.permission_overrides === "object"
        ? { ...member.permission_overrides }
        : {}
    );
  };

  const toggleAdditionalRole = (r: SystemRole) => {
    setDraftAdditionalRoles((prev) =>
      prev.includes(r) ? prev.filter((item) => item !== r) : [...prev, r]
    );
  };

  const cycleOverrideFlag = (key: keyof PermissionOverrides) => {
    setDraftOverrides((prev) => {
      const current = prev[key];
      const next: PermissionOverrides = { ...prev };
      if (current === undefined) {
        (next as Record<string, boolean>)[key] = false;
      } else if (current === false) {
        (next as Record<string, boolean>)[key] = true;
      } else {
        delete (next as Record<string, unknown>)[key];
      }
      return next;
    });
  };

  const setModuleOverride = (modKey: CrmModuleKey, value: AccessLevel | "default") => {
    setDraftOverrides((prev) => {
      const nextModules = { ...(prev.modules || {}) };
      if (value === "default") {
        delete nextModules[modKey];
      } else {
        nextModules[modKey] = value;
      }
      return {
        ...prev,
        modules: nextModules,
      };
    });
  };

  const toggleBlockedModule = (modKey: CrmModuleKey) => {
    setDraftOverrides((prev) => {
      const current = Array.isArray(prev.blocked_modules) ? prev.blocked_modules : [];
      const nextBlocked = current.includes(modKey)
        ? current.filter((k) => k !== modKey)
        : [...current, modKey];
      return {
        ...prev,
        blocked_modules: nextBlocked,
      };
    });
  };

  const handleSaveConstructor = async (member: StaffMember) => {
    if (!canModifyMember(member)) return;
    setBusyId(member.id);
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanedAdditional = draftAdditionalRoles.filter((r) => r !== draftPrimaryRole);

    if (isDirector) {
      await submitDirectorProposal(
        member,
        draftPrimaryRole,
        cleanedAdditional,
        draftOverrides
      );
      setBusyId(null);
      setEditingMemberId(null);
      return;
    }

    const { error } = await supabase
      .from("profiles")
      .update({
        role: draftPrimaryRole,
        additional_roles: cleanedAdditional,
        permission_overrides: draftOverrides,
      })
      .eq("id", member.id);

    setBusyId(null);

    if (error) {
      setErrorMsg("Не вдалося зберегти налаштування доступу: " + error.message);
      return;
    }

    setStaff((prev) =>
      prev.map((item) =>
        item.id === member.id
          ? {
              ...item,
              role: draftPrimaryRole,
              additional_roles: cleanedAdditional,
              permission_overrides: draftOverrides,
            }
          : item
      )
    );
    setEditingMemberId(null);
    setSuccessMsg(`Індивідуальні права для ${member.full_name || member.email} збережено.`);
  };

  const handleReviewRequest = async (
    reqItem: RoleChangeRequest,
    decision: "approved" | "rejected"
  ) => {
    if (!isOwner) return;
    setBusyId(reqItem.target_user_id);
    setErrorMsg(null);
    setSuccessMsg(null);

    if (decision === "approved") {
      const { error: profileErr } = await supabase
        .from("profiles")
        .update({
          role: reqItem.proposed_role,
          additional_roles: reqItem.proposed_additional_roles || [],
          permission_overrides: reqItem.proposed_overrides || {},
        })
        .eq("id", reqItem.target_user_id);

      if (profileErr) {
        setBusyId(null);
        setErrorMsg("Не вдалося застосувати узгоджену роль: " + profileErr.message);
        return;
      }
    }

    const { error: reqErr } = await supabase
      .from("role_change_requests")
      .update({
        status: decision,
        reviewed_by: currentUserId,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", reqItem.id);

    setBusyId(null);

    if (reqErr) {
      setErrorMsg("Не вдалося оновити статус заявки: " + reqErr.message);
      return;
    }

    setSuccessMsg(
      decision === "approved"
        ? "Зміну ролі та прав узгоджено і застосовано."
        : "Запит директора на зміну ролі відхилено."
    );
    await loadStaff();
  };

  const handleCopyCredentials = async () => {
    if (!credentialsBox) return;
    try {
      await navigator.clipboard.writeText(credentialsBox);
      setCopied(true);
    } catch {
      setErrorMsg("Не вдалося скопіювати в буфер обміну — скопіюйте текст вручну.");
    }
  };

  const selectedRoleMeta = ASSIGNABLE_ROLES.find((r) => r.value === role);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("members")}
          className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium cursor-pointer ${
            activeTab === "members"
              ? "bg-slate-900 text-white"
              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
          }`}
        >
          Працівники компанії ({staff.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("roles")}
          className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium cursor-pointer ${
            activeTab === "roles"
              ? "bg-slate-900 text-white"
              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
          }`}
        >
          Ролі та посади (14)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("matrix")}
          className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium cursor-pointer ${
            activeTab === "matrix"
              ? "bg-slate-900 text-white"
              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
          }`}
        >
          Матриця прав доступу
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg border border-red-300 bg-red-50 text-red-700 text-sm">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="p-3 rounded-lg border border-green-300 bg-green-50 text-green-800 text-sm">
          {successMsg}
        </div>
      )}

      {activeTab === "members" && pendingRequests.length > 0 && (
        <div className="p-4 rounded-xl border border-amber-300 bg-amber-50 space-y-3">
          <div className="text-sm font-bold text-amber-900">
            Очікують узгодження власника ({pendingRequests.length})
          </div>
          <div className="space-y-2">
            {pendingRequests.map((reqItem) => {
              const target = staff.find((s) => s.id === reqItem.target_user_id);
              const requester = staff.find((s) => s.id === reqItem.requested_by);
              const isReqBusy = busyId === reqItem.target_user_id;

              return (
                <div
                  key={reqItem.id}
                  className="p-3 rounded-lg bg-white border border-amber-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-900">
                      Працівник: {target?.full_name || target?.email || reqItem.target_user_id}
                    </div>
                    <div className="text-slate-600">
                      Запропонована роль:{" "}
                      <span className="font-bold text-slate-900">
                        {ROLE_LABELS[reqItem.proposed_role] || reqItem.proposed_role}
                      </span>
                      {reqItem.proposed_additional_roles?.length > 0 && (
                        <span>
                          {" "}
                          · Суміщення:{" "}
                          {reqItem.proposed_additional_roles
                            .map((r) => ROLE_LABELS[r] || r)
                            .join(", ")}
                        </span>
                      )}
                    </div>
                    <div className="text-slate-400">
                      Ініціатор: {requester?.full_name || requester?.email || "Директор"}
                    </div>
                  </div>

                  {isOwner ? (
                    <div className="flex gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isReqBusy}
                        onClick={() => void handleReviewRequest(reqItem, "approved")}
                        className="px-3 py-1.5 rounded-lg bg-green-700 hover:bg-green-800 text-white font-medium cursor-pointer"
                      >
                        Узгодити
                      </button>
                      <button
                        type="button"
                        disabled={isReqBusy}
                        onClick={() => void handleReviewRequest(reqItem, "rejected")}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-medium cursor-pointer"
                      >
                        Відхилити
                      </button>
                    </div>
                  ) : (
                    <span className="px-2.5 py-1 rounded bg-amber-100 text-amber-800 font-medium">
                      На розгляді у власника
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeTab === "members" && (
        <>
          {canManage && (
            <div className="p-5 rounded-xl border border-slate-200 bg-white shadow-2xs space-y-4">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Новий працівник
              </h2>

              <form onSubmit={handleCreateWorker} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ім'я та прізвище *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Олександр Коваленко"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Основна посада (роль) *
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as SystemRole)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-sm"
                  >
                    {ASSIGNABLE_ROLES.filter((r) => !(isDirector && r.value === "director")).map(
                      (r) => (
                        <option key={r.value} value={r.value}>
                          {r.code}. {r.label} — {r.subtitle}
                        </option>
                      )
                    )}
                  </select>
                  {selectedRoleMeta && (
                    <p className="text-xs text-slate-500 mt-1">
                      Відділ: {selectedRoleMeta.group} · {selectedRoleMeta.subtitle}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="worker@company.com"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Пароль (мін. 6 символів) *
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Пароль для входу"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                    <button
                      type="button"
                      onClick={handleGeneratePassword}
                      className="px-3 py-2 border border-slate-300 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium whitespace-nowrap cursor-pointer"
                    >
                      Згенерувати
                    </button>
                  </div>
                </div>

                <div className="md:col-span-2">
                  <button
                    type="submit"
                    disabled={creating}
                    className="px-5 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium disabled:opacity-50 cursor-pointer"
                  >
                    {creating ? "Створення..." : "Створити акаунт працівника"}
                  </button>
                </div>
              </form>

              {credentialsBox && (
                <div className="p-4 rounded-xl border border-green-300 bg-green-50 space-y-2">
                  <div className="text-sm font-semibold text-green-900">
                    Дані для входу (передайте працівнику):
                  </div>
                  <pre className="p-3 rounded-lg bg-white border border-green-200 text-xs whitespace-pre-wrap select-all">
                    {credentialsBox}
                  </pre>
                  <button
                    type="button"
                    onClick={() => void handleCopyCredentials()}
                    className="px-3 py-1.5 rounded-lg bg-green-700 text-white text-xs font-medium cursor-pointer"
                  >
                    {copied ? "Скопійовано" : "Скопіювати текст"}
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="p-5 rounded-xl border border-slate-200 bg-white shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Працівники компанії ({staff.length})
              </h2>
              <button
                type="button"
                onClick={() => void loadStaff()}
                disabled={loading}
                className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-medium hover:bg-slate-50 cursor-pointer"
              >
                Оновити список
              </button>
            </div>

            {loading ? (
              <div className="text-sm text-slate-500">Завантаження...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <th className="py-2.5 pr-3">Ім'я</th>
                      <th className="py-2.5 pr-3">Email</th>
                      <th className="py-2.5 pr-3">Роль та суміщення</th>
                      <th className="py-2.5 pr-3">Статус</th>
                      {canManage && <th className="py-2.5 text-right">Керування</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {staff.map((member) => {
                      const isRowBusy = busyId === member.id;
                      const canModify = canModifyMember(member);
                      const extraRoles = Array.isArray(member.additional_roles)
                        ? member.additional_roles
                        : [];
                      const isEditingThis = editingMemberId === member.id;
                      const memberPending = pendingRequests.find(
                        (r) => r.target_user_id === member.id
                      );

                      return (
                        <React.Fragment key={member.id}>
                          <tr>
                            <td className="py-3 pr-3 font-medium text-slate-900">
                              {member.full_name || member.email}
                            </td>
                            <td className="py-3 pr-3 text-slate-600 text-xs sm:text-sm">
                              {member.email}
                            </td>
                            <td className="py-3 pr-3 space-y-1">
                              {!canModify ? (
                                <span className="inline-block px-2.5 py-1 rounded-md bg-slate-100 text-slate-800 text-xs font-semibold">
                                  {ROLE_LABELS[member.role] || member.role}
                                </span>
                              ) : (
                                <select
                                  value={member.role}
                                  disabled={isRowBusy || !member.is_active}
                                  onChange={(e) =>
                                    void handleRoleChange(member, e.target.value as SystemRole)
                                  }
                                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs font-medium disabled:opacity-50"
                                >
                                  {ASSIGNABLE_ROLES.filter(
                                    (r) => !(isDirector && r.value === "director")
                                  ).map((r) => (
                                    <option key={r.value} value={r.value}>
                                      {r.code}. {r.label}
                                    </option>
                                  ))}
                                </select>
                              )}

                              {extraRoles.length > 0 && (
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {extraRoles.map((er) => (
                                    <span
                                      key={er}
                                      className="text-[11px] px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200"
                                    >
                                      + {ROLE_LABELS[er] || er}
                                    </span>
                                  ))}
                                </div>
                              )}

                              {memberPending && (
                                <div className="text-[11px] px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 inline-block">
                                  Запит на:{" "}
                                  {ROLE_LABELS[memberPending.proposed_role] ||
                                    memberPending.proposed_role}
                                </div>
                              )}
                            </td>
                            <td className="py-3 pr-3 text-xs">
                              {member.is_active ? (
                                <span className="text-green-700 font-semibold">Активний</span>
                              ) : (
                                <span className="text-red-700 font-semibold">Заблокований</span>
                              )}
                            </td>
                            {canManage && (
                              <td className="py-3 text-right space-x-1.5 whitespace-nowrap">
                                {canModify ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isRowBusy}
                                      onClick={() => openConstructor(member)}
                                      className="px-2.5 py-1 border border-slate-300 rounded-lg text-xs font-medium hover:bg-slate-50 cursor-pointer"
                                    >
                                      {isEditingThis ? "Закрити права" : "Права / суміщення"}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isRowBusy}
                                      onClick={() => void handleToggleActive(member)}
                                      className="px-2.5 py-1 border border-slate-300 rounded-lg text-xs font-medium hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                                    >
                                      {member.is_active ? "Заблокувати" : "Розблокувати"}
                                    </button>
                                  </>
                                ) : (
                                  <span className="text-xs text-slate-400">Захищено</span>
                                )}
                              </td>
                            )}
                          </tr>

                          {isEditingThis && canModify && (
                            <tr>
                              <td colSpan={5} className="p-4 bg-slate-50 border-y border-slate-200">
                                <div className="space-y-4">
                                  <div>
                                    <div className="text-xs font-bold uppercase text-slate-600 mb-2">
                                      1. Основна посада
                                    </div>
                                    <select
                                      value={draftPrimaryRole}
                                      onChange={(e) => setDraftPrimaryRole(e.target.value as SystemRole)}
                                      className="px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-medium"
                                    >
                                      {ASSIGNABLE_ROLES.filter(
                                        (r) => !(isDirector && r.value === "director")
                                      ).map((r) => (
                                        <option key={r.value} value={r.value}>
                                          {r.code}. {r.label}
                                        </option>
                                      ))}
                                    </select>
                                  </div>

                                  <div>
                                    <div className="text-xs font-bold uppercase text-slate-600 mb-2">
                                      2. Суміщення ролей
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                      {ASSIGNABLE_ROLES.filter(
                                        (r) =>
                                          r.value !== draftPrimaryRole &&
                                          !(isDirector && r.value === "director")
                                      ).map((r) => {
                                        const active = draftAdditionalRoles.includes(r.value);
                                        return (
                                          <button
                                            key={r.value}
                                            type="button"
                                            onClick={() => toggleAdditionalRole(r.value)}
                                            className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
                                              active
                                                ? "bg-blue-600 text-white border-blue-600"
                                                : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                                            }`}
                                          >
                                            {active ? "✓ " : "+ "}
                                            {r.code}. {r.label}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>

                                  <div>
                                    <div className="text-xs font-bold uppercase text-slate-600 mb-2">
                                      3. Перевизначення прапорців (клік: авто → вимк → увімк)
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                      {OVERRIDE_FLAGS.map((flag) => {
                                        const val = draftOverrides[flag.key];
                                        const badge =
                                          val === true
                                            ? "УВІМК"
                                            : val === false
                                            ? "ВИМК"
                                            : "АВТО";
                                        const cls =
                                          val === true
                                            ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                                            : val === false
                                            ? "bg-red-50 border-red-300 text-red-900"
                                            : "bg-white border-slate-300 text-slate-700";

                                        return (
                                          <button
                                            key={String(flag.key)}
                                            type="button"
                                            onClick={() => cycleOverrideFlag(flag.key)}
                                            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs text-left cursor-pointer ${cls}`}
                                          >
                                            <span>{flag.label}</span>
                                            <span className="font-bold shrink-0">{badge}</span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>

                                  <div>
                                    <div className="text-xs font-bold uppercase text-slate-600 mb-2">
                                      4. Модулі та блокування
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                      {CONSTRUCTOR_MODULES.map((mod) => {
                                        const currentMod =
                                          draftOverrides.modules?.[mod.key] ?? "default";
                                        const isBlocked = Boolean(
                                          draftOverrides.blocked_modules?.includes(mod.key)
                                        );

                                        return (
                                          <div
                                            key={mod.key}
                                            className="p-2.5 rounded-lg border border-slate-200 bg-white flex items-center justify-between gap-2 text-xs"
                                          >
                                            <span className="font-medium text-slate-800 truncate">
                                              {mod.label}
                                            </span>
                                            <div className="flex items-center gap-1.5 shrink-0">
                                              <select
                                                value={currentMod}
                                                onChange={(e) =>
                                                  setModuleOverride(
                                                    mod.key,
                                                    e.target.value as AccessLevel | "default"
                                                  )
                                                }
                                                className="px-1.5 py-1 border border-slate-300 rounded bg-white text-[11px]"
                                              >
                                                <option value="default">Авто</option>
                                                <option value="none">none</option>
                                                <option value="own">own</option>
                                                <option value="read">read</option>
                                                <option value="full">full</option>
                                              </select>
                                              <button
                                                type="button"
                                                onClick={() => toggleBlockedModule(mod.key)}
                                                className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                                                  isBlocked
                                                    ? "bg-red-600 text-white"
                                                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                                                }`}
                                              >
                                                {isBlocked ? "Блок" : "OK"}
                                              </button>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2 pt-1">
                                    <button
                                      type="button"
                                      disabled={isRowBusy}
                                      onClick={() => void handleSaveConstructor(member)}
                                      className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                                    >
                                      {isDirector
                                        ? "Надіслати на узгодження власнику"
                                        : "Зберегти права"}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingMemberId(null)}
                                      className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium cursor-pointer"
                                    >
                                      Скасувати
                                    </button>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {activeTab === "roles" && (
        <div className="p-5 rounded-xl border border-slate-200 bg-white shadow-2xs space-y-3">
          <h2 className="text-base sm:text-lg font-bold text-slate-900">
            Каталог ролей системи (14)
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {SYSTEM_ROLES_CATALOG.map((r) => (
              <div
                key={r.value}
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1"
              >
                <div className="text-xs font-semibold text-slate-400">{r.group}</div>
                <div className="text-sm font-bold text-slate-900">
                  {r.code} · {r.label}
                </div>
                <div className="text-xs text-slate-600">{r.subtitle}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === "matrix" && (
        <div className="p-5 rounded-xl border border-slate-200 bg-white shadow-2xs space-y-3 overflow-x-auto">
          <h2 className="text-base sm:text-lg font-bold text-slate-900">
            Матриця прав доступу (з БД)
          </h2>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3">Роль</th>
                <th className="py-2 px-2">Проєкти</th>
                <th className="py-2 px-2">Заявки</th>
                <th className="py-2 px-2">Клієнти</th>
                <th className="py-2 px-2">Склад</th>
                <th className="py-2 px-2">Фінанси</th>
                <th className="py-2 px-2">Документи</th>
                <th className="py-2 px-2">Узгодження</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {matrix.map((row) => (
                <tr key={row.role}>
                  <td className="py-2 pr-3 font-semibold text-slate-900">{row.title_uk}</td>
                  <td className="py-2 px-2">{row.large_projects}</td>
                  <td className="py-2 px-2">{row.quick_requests}</td>
                  <td className="py-2 px-2">{row.clients}</td>
                  <td className="py-2 px-2">{row.warehouse}</td>
                  <td className="py-2 px-2">{row.finances}</td>
                  <td className="py-2 px-2">{row.documents}</td>
                  <td className="py-2 px-2">
                    {row.requires_owner_finance_approval
                      ? "Власник (фін.)"
                      : row.requires_exec_approval
                      ? "Керівництво"
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
