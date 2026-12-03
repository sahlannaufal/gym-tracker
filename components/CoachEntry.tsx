"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import CoachSheet from "./CoachSheet";
import { useCoachGoal } from "@/lib/useCoachGoal";
import { useTrainingPrograms } from "@/lib/useTrainingPrograms";
import { supabase } from "@/lib/supabase/client";
import {
  broadcastCoachEntitlementUpdated,
  COACH_OPEN_SETUP_EVENT,
  useCoachEntitlement,
  type CoachOpenSetupDetail,
} from "@/lib/useCoachEntitlement";
import type { CoachProgramRecommendation } from "@/lib/coachProgramRecommendation";
import type { CoachGoal } from "@/lib/types";
import CoachIcon from "./CoachIcon";
import CoachPurchaseFlow from "./CoachPurchaseFlow";

function createCoachProgramId(): string {
  return `p_${Date.now()}_${crypto.randomUUID()}`;
}

export default function CoachEntry({ placement = "profile" }: { placement?: "dashboard" | "profile" }) {
  const router = useRouter();
  const { goal, saveGoal } = useCoachGoal();
  const { activateCoachPrograms } = useTrainingPrograms();
  const [open, setOpen] = useState(false);
  const { entitled, loaded: membershipLoaded } = useCoachEntitlement();
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [returnOrderId, setReturnOrderId] = useState<string | null>(null);
  const [purchasePlacement, setPurchasePlacement] = useState<"dashboard" | "profile">(placement);
  // Panduan dilewati jika pengguna baru saja melihatnya di layar sukses pembayaran.
  const [skipGuide, setSkipGuide] = useState(false);
  const hasProgram = Boolean(goal?.programIds.length);

  const handleCoachActivated = useCallback(() => {
    broadcastCoachEntitlementUpdated();
  }, []);

  const openSetup = useCallback((options: CoachOpenSetupDetail = {}) => {
    setSkipGuide(Boolean(options.skipGuide));
    setOpen(true);
  }, []);

  // Kartu pengingat & popup penawaran sesi membuka setup lewat event/URL ini.
  useEffect(() => {
    if (!membershipLoaded || !entitled) return;
    const handleOpenSetup = (event: Event) => openSetup((event as CustomEvent<CoachOpenSetupDetail>).detail ?? {});
    window.addEventListener(COACH_OPEN_SETUP_EVENT, handleOpenSetup);

    const url = new URL(window.location.href);
    if (url.searchParams.get("coach_setup") === "1") {
      url.searchParams.delete("coach_setup");
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
      openSetup({ skipGuide: true });
    }
    return () => window.removeEventListener(COACH_OPEN_SETUP_EVENT, handleOpenSetup);
  }, [membershipLoaded, entitled, openSetup]);

  useEffect(() => {
    if (!membershipLoaded) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("coach_payment") !== "return") return;
    const orderId = url.searchParams.get("orderId");
    if (!orderId) return;

    setReturnOrderId(orderId);
    setPaywallOpen(true);
    url.searchParams.delete("coach_payment");
    url.searchParams.delete("orderId");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [membershipLoaded]);

  const openPurchase = useCallback(() => {
    setPurchasePlacement(placement);
    setPaywallOpen(true);
  }, [placement]);

  const startSetupAfterPurchase = useCallback(() => {
    setPaywallOpen(false);
    openSetup({ skipGuide: true });
  }, [openSetup]);

  async function acceptRecommendation(input: Parameters<typeof saveGoal>[0], recommendation: CoachProgramRecommendation): Promise<void> {
    if (!supabase) throw new Error("Coach memerlukan koneksi akun.");
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !session?.access_token) throw new Error("Sesi login berakhir. Silakan masuk kembali.");

    const previousProgramIds = goal?.programIds ?? [];
    const replacementIds = recommendation.programs.map(() => createCoachProgramId());
    const now = new Date().toISOString();
    const profile = {
      version: 1 as const,
      ...input,
      programId: replacementIds[0] ?? null,
      programIds: replacementIds,
      startedAt: goal?.startedAt ?? now,
      updatedAt: now,
    };

    const response = await fetch("/api/coach/program/apply", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ profile, recommendation }),
    });
    let payload: { error?: string } = {};
    try {
      payload = await response.json() as { error?: string };
    } catch {
      // Respons non-JSON tetap ditampilkan sebagai kegagalan simpan umum.
    }
    if (!response.ok) {
      if (response.status === 401) throw new Error("Sesi login berakhir. Silakan masuk kembali.");
      if (response.status === 403) throw new Error("Coach Premium tidak aktif. Program belum diterapkan.");
      throw new Error(payload.error === "recommendation_mismatch"
        ? "Rekomendasi berubah. Buat ulang program sebelum menerapkannya."
        : "Program belum tersimpan. Periksa koneksi lalu coba lagi.");
    }

    activateCoachPrograms(previousProgramIds, recommendation.programs, replacementIds);
    saveGoal(profile);
    router.push("/today");
  }

  return (
    <>
      {placement === "dashboard" ? (
        <button type="button" onClick={() => entitled ? openSetup() : openPurchase()} aria-label={entitled ? "Buka Coach saya" : "Lihat Coach Premium"} title={entitled ? "Coach Saya" : "Coach Premium"} className="relative grid h-11 w-11 place-items-center rounded-xl border border-lime-400/30 bg-lime-400/10 text-lime-300 transition-colors hover:border-lime-300/60 hover:bg-lime-400/20 focus:outline-none focus:ring-2 focus:ring-lime-400/50">
          <CoachIcon id="coach" className="h-6 w-6" />
          <span className={`absolute right-1 top-1 h-1.5 w-1.5 rounded-full ${entitled ? "bg-emerald-400" : "bg-lime-300"}`} />
        </button>
      ) : <section className="relative isolate overflow-hidden rounded-2xl border border-white/15 bg-gradient-to-br from-[#163d27] to-[#0a6b38] p-4 text-white shadow-lg shadow-black/10 sm:p-5">
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 -right-10 h-36 w-36 rounded-full border border-white/15">
          <span className="absolute inset-5 rounded-full border border-white/10" />
        </div>
        <div className="relative z-10 flex items-center gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/20 bg-white/10 text-lime-200">
            <CoachIcon id="coach" className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-bold text-white sm:text-lg">Coach Personal</h2>
            <span className={`mt-1 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${entitled ? "bg-emerald-300/15 text-emerald-100" : "bg-lime-300/15 text-lime-100"}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${entitled ? "bg-emerald-300" : "bg-lime-300"}`} />
              {entitled ? "Aktif" : "Nonaktif"}
            </span>
          </div>
          <button type="button" onClick={() => entitled ? openSetup() : openPurchase()} className="shrink-0 rounded-xl border border-lime-200/70 bg-lime-300 px-3.5 py-2.5 text-xs font-extrabold text-[#142019] shadow-sm transition-colors hover:bg-lime-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a6b38]">
            {entitled ? (hasProgram ? "Kelola" : "Buat Program") : "Lihat Coach"}
          </button>
        </div>
      </section>}
      {membershipLoaded && <CoachPurchaseFlow open={paywallOpen} onClose={() => setPaywallOpen(false)} onActivated={handleCoachActivated} onStartSetup={startSetupAfterPurchase} returnOrderId={returnOrderId} placement={purchasePlacement} />}
      <CoachSheet open={open} goal={goal as CoachGoal | null} onClose={() => setOpen(false)} onUseRecommendation={acceptRecommendation} placement={placement} showGuideFirst={!skipGuide} />
    </>
  );
}
