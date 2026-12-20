import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import type { StaffRole } from "../components/StaffManagement";

export function useCurrentProfile() {
  const [userId, setUserId] = useState<string | null>(null);
  const [role, setRole] = useState<StaffRole | null>(null);
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [blockedMessage, setBlockedMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const syncProfile = async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    const uid = session?.user?.id ?? null;
    setUserId(uid);

    if (!uid) {
      setRole(null);
      setCompanyId(null);
      setLoading(false);
      return;
    }

    const { data: profile, error } = await supabase
      .from("profiles")
      .select("role, company_id, is_active")
      .eq("id", uid)
      .single();

    if (error || !profile) {
      setRole(null);
      setCompanyId(null);
      setLoading(false);
      return;
    }

    if (profile.is_active === false) {
      await supabase.auth.signOut();
      setUserId(null);
      setRole(null);
      setCompanyId(null);
      setBlockedMessage("Ваш обліковий запис вимкнено власником CRM.");
      setLoading(false);
      return;
    }

    setBlockedMessage(null);
    setRole(profile.role as StaffRole);
    setCompanyId(profile.company_id);
    setLoading(false);
  };

  useEffect(() => {
    syncProfile();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      syncProfile();
    });

    const onFocus = () => {
      syncProfile();
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        syncProfile();
      }
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      subscription.unsubscribe();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return {
    userId,
    role,
    companyId,
    blockedMessage,
    loading,
    refreshProfile: syncProfile,
  };
}