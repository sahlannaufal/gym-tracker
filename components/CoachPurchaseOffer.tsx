"use client";

import type { ReactNode } from "react";

type CoachPurchaseOfferProps = {
  price: ReactNode;
  loading: boolean;
  unavailable: boolean;
  onRetry: () => void;
  onContinue: () => void;
};

// Short display labels for the generator's beginner, full-gym example.
const sampleExercises = [
  "Deadlift",
  "Bench Press",
  "Pull-Up / Chin-Up",
  "Overhead Press",
  "Barbell Bicep Curl",
];

function ExerciseRow({ name, number }: { name: string; number: number }) {
  return (
    <li className="flex items-center gap-2.5 py-1.5 text-sm text-gray-200">
      <span aria-hidden="true" className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white/5 text-[10px] font-semibold text-gray-400">
        {number}
      </span>
      <span>{name}</span>
    </li>
  );
}

function Benefit({ children }: { children: ReactNode }) {
  return (
    <li className="flex items-start gap-2 text-xs leading-4 text-gray-300">
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="mt-px h-3.5 w-3.5 shrink-0 text-lime-300">
        <path d="m4 10 4 4 8-8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>{children}</span>
    </li>
  );
}

export default function CoachPurchaseOffer({ price, loading, unavailable, onRetry, onContinue }: CoachPurchaseOfferProps) {
  return (
    <>
      <div className="space-y-4 px-5 py-4 sm:px-6">
        <div>
          <h2 id="coach-purchase-title" className="text-xl font-bold leading-tight text-white">
            Buka Akses Personal Trainer
          </h2>
          <ul className="mt-2.5 space-y-1.5">
            <Benefit>Program Otomatis &amp; Adaptif</Benefit>
            <Benefit>Bebas Kustomisasi Gerakan</Benefit>
            <Benefit>Analisis &amp; Tracker Lengkap</Benefit>
          </ul>
        </div>

        <section aria-labelledby="coach-offer-sample-title" className="rounded-xl border border-lime-300/20 bg-lime-300/5 px-3.5 pt-3.5 pb-1">
          <div className="flex items-center justify-between gap-2">
            <h3 id="coach-offer-sample-title" className="text-sm font-semibold text-white">Full Body · Sesi A</h3>
            <span className="rounded-md bg-lime-300/10 px-2 py-1 text-[10px] font-semibold text-lime-300">Contoh</span>
          </div>
          <p className="mt-1 text-xs leading-5 text-gray-400">Pemula · Gym · 3×/minggu · 45 menit</p>

          <ol className="mt-2">
            {sampleExercises.slice(0, 3).map((name, index) => (
              <ExerciseRow key={name} name={name} number={index + 1} />
            ))}
          </ol>
          <details>
            <summary aria-label="Lihat dua gerakan lainnya" className="min-h-11 cursor-pointer content-center rounded-lg text-xs font-semibold text-lime-300 marker:text-lime-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-300">
              +2 gerakan
            </summary>
            <ol start={4} className="border-t border-white/5 py-1">
              {sampleExercises.slice(3).map((name, index) => (
                <ExerciseRow key={name} name={name} number={index + 4} />
              ))}
            </ol>
          </details>
        </section>
      </div>

      <div className="sticky bottom-0 z-10 border-t border-gray-800 bg-gray-950/95 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:px-6">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
          <p className="text-xs leading-5 text-gray-400">Sekali bayar · Akses selamanya</p>
          <div aria-live="polite" className="flex flex-col items-end text-lg font-bold text-white">{price}</div>
        </div>
        {unavailable && !loading && (
          <div className="mt-2 flex items-center justify-between gap-3">
            <p role="alert" className="text-xs leading-5 text-gray-400">Pembayaran belum tersedia.</p>
            <button type="button" onClick={onRetry} className="min-h-11 shrink-0 rounded-lg px-3 text-xs font-semibold text-lime-300 transition hover:bg-lime-300/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-300">
              Coba lagi
            </button>
          </div>
        )}
        <button type="button" onClick={onContinue} disabled={loading || unavailable} className="mt-2 min-h-11 w-full rounded-xl bg-lime-300 px-4 py-3 text-sm font-bold text-gray-950 transition hover:bg-lime-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-200 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-950 disabled:cursor-not-allowed disabled:bg-gray-800 disabled:text-gray-500">
          {loading ? "Memuat harga…" : "Buat Program Latihanku"}
        </button>
      </div>
    </>
  );
}
