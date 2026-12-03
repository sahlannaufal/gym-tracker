"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase/client";

export const COACH_ENTITLEMENT_UPDATED_EVENT = "coach-entitlement-updated";
export const COACH_ENTITLEMENT_UPDATED_STORAGE_KEY = "coach-entitlement-updated";
/** Event global untuk membuka setup Coach dari komponen lain (mis. kartu pengingat). */
export const COACH_OPEN_SETUP_EVENT = "coach-open-setup";
export type CoachOpenSetupDetail = { skipGuide?: boolean };

export function isCoachEntitlementActive(
  data: { status?: string | null; current_period_end?: string | null } | null | undefined,
): boolean {
  return data?.status === "active" &&
    (!data.current_period_end || data.current_period_end > new Date().toISOString());
}

/** Beri tahu tab ini dan tab lain bahwa akses Coach baru saja aktif. */
export function broadcastCoachEntitlementUpdated(): void {
  window.dispatchEvent(new Event(COACH_ENTITLEMENT_UPDATED_EVENT));
  try {
    window.localStorage.setItem(COACH_ENTITLEMENT_UPDATED_STORAGE_KEY, String(Date.now()));
  } catch {
    // Pembaruan entitlement tetap berlaku meski storage browser tidak tersedia.
  }
}

export function requestCoachSetup(detail: CoachOpenSetupDetail = {}): void {
  window.dispatchEvent(new CustomEvent<CoachOpenSetupDetail>(COACH_OPEN_SETUP_EVENT, { detail }));
}

/**
 * Status Coach Premium akun aktif. Gagal membaca dianggap tidak aktif (fail
 * closed) dan `loaded` tetap true agar UI tidak menunggu selamanya.
 */
export function useCoachEntitlement() {
  const [entitled, setEntitled] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    if (!supabase) { setLoaded(true); return; }
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setEntitled(false); return; }
      const { data, error } = await supabase
        .from("coach_entitlements")
        .select("status,current_period_end")
        .eq("user_id", user.id)
        .maybeSingle();
      if (!error) setEntitled(isCoachEntitlementActive(data));
    } catch {
      // Biarkan status terakhir; jaringan bisa sedang offline.
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const run = () => { if (active) void refresh(); };
    const markActive = () => { if (active) { setEntitled(true); setLoaded(true); } };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === COACH_ENTITLEMENT_UPDATED_STORAGE_KEY) markActive();
    };
    run();
    window.addEventListener(COACH_ENTITLEMENT_UPDATED_EVENT, markActive);
    window.addEventListener("storage", handleStorage);
    return () => {
      active = false;
      window.removeEventListener(COACH_ENTITLEMENT_UPDATED_EVENT, markActive);
      window.removeEventListener("storage", handleStorage);
    };
  }, [refresh]);

  return { entitled, loaded };
}
