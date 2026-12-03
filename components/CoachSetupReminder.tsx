"use client";

import CoachIcon from "./CoachIcon";
import { useCoachGoal } from "@/lib/useCoachGoal";
import { requestCoachSetup, useCoachEntitlement } from "@/lib/useCoachEntitlement";
import { trackEvent } from "@/lib/analytics";

/**
 * Pengingat untuk akun Coach Premium yang belum menerapkan program pertama.
 * Hilang otomatis setelah program Coach diterapkan (goal.programIds terisi).
 */
export default function CoachSetupReminder() {
  const { entitled, loaded } = useCoachEntitlement();
  const { goal } = useCoachGoal();

  if (!loaded || !entitled || goal?.programIds.length) return null;

  return (
    <section className="flex items-center gap-3 rounded-2xl border border-lime-400/30 bg-lime-400/10 p-4">
      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lime-400/15 text-lime-300">
        <CoachIcon id="coach" className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-lime-100">Coach sudah aktif</p>
        <p className="mt-0.5 text-xs leading-5 text-gray-300">Buat program latihan personalmu, cukup 4 langkah.</p>
      </div>
      <button
        type="button"
        onClick={() => {
          trackEvent("Coach Guide Action", { action: "open_from_reminder", source: "dashboard_reminder" });
          requestCoachSetup();
        }}
        className="shrink-0 rounded-xl bg-lime-400 px-3.5 py-2.5 text-xs font-bold text-gray-950 transition-colors hover:bg-lime-300"
      >
        Buat Program
      </button>
    </section>
  );
}
