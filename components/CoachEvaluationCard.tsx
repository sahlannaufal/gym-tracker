"use client";

import { useState } from "react";
import { trackEvent } from "@/lib/analytics";
import type { CoachAdviceKind, CoachProgress, CoachSessionEvaluation } from "@/lib/coachEvaluation";

const PROGRESS: Record<CoachProgress, { label: string; className: string }> = {
  record: { label: "Rekor baru", className: "bg-lime-400 text-gray-950" },
  up: { label: "Naik", className: "bg-lime-400/15 text-lime-300" },
  same: { label: "Setara", className: "bg-gray-800 text-gray-300" },
  down: { label: "Turun", className: "bg-amber-400/15 text-amber-200" },
  first: { label: "Pertama", className: "bg-gray-800 text-gray-300" },
};

const ADVICE_COLOR: Record<CoachAdviceKind, string> = {
  increase: "text-lime-200",
  hold: "text-gray-300",
  decrease: "text-amber-200",
};

export default function CoachEvaluationCard({ evaluation }: { evaluation: CoachSessionEvaluation }) {
  const [open, setOpen] = useState(false);
  const { exercises, missing } = evaluation;
  const total = exercises.length + missing.length;

  return (
    <section aria-label="Penilaian Coach" className="rounded-2xl border border-lime-400/20 bg-lime-400/5 p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-lime-200">Penilaian Coach</h2>
        <span className="shrink-0 rounded-full bg-gray-900 px-2.5 py-1 text-xs text-gray-400">
          {exercises.length}/{total} gerakan
        </span>
      </div>

      {!open ? (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            trackEvent("Coach Evaluation Viewed", { session_complete: missing.length === 0 });
          }}
          className="mt-3 w-full rounded-xl bg-lime-400 px-4 py-2.5 text-sm font-bold text-gray-950 hover:bg-lime-300"
        >
          Nilai Latihan Saya
        </button>
      ) : (
        <>
          <p className="mt-3 text-lg font-bold text-gray-100">{evaluation.headline}</p>
          <p className="mt-1 text-sm leading-6 text-gray-400">{evaluation.summary}</p>

          <ul className="mt-4 divide-y divide-gray-800 border-t border-gray-800">
            {exercises.map((exercise) => (
              <li key={exercise.name} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 break-words text-sm font-semibold text-gray-100">{exercise.name}</p>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${PROGRESS[exercise.progress].className}`}>
                    {PROGRESS[exercise.progress].label}
                  </span>
                </div>
                <p className="mt-1 text-xs text-gray-400">{exercise.today}</p>
                {exercise.previous && <p className="text-xs text-gray-500">Sebelumnya: {exercise.previous}</p>}
                <p className={`mt-1.5 text-sm leading-5 ${ADVICE_COLOR[exercise.advice]}`}>{exercise.message}</p>
              </li>
            ))}
          </ul>

          {missing.length > 0 && (
            <p className="border-t border-gray-800 pt-3 text-xs leading-5 text-gray-400">
              Belum dicatat: {missing.join(", ")}
            </p>
          )}
          <p className="mt-3 text-xs leading-5 text-gray-500">
            Pakai beban terdekat yang tersedia. Kalau terasa nyeri, hentikan gerakannya dan konsultasikan ke tenaga medis bila berlanjut.
          </p>
        </>
      )}
    </section>
  );
}
