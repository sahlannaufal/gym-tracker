// Panduan singkat cara memakai Coach. Ditampilkan setelah pembayaran berhasil
// dan saat pengguna Premium membuka Coach sebelum punya program.
const GUIDE_STEPS: { title: string; detail: string }[] = [
  {
    title: "Ceritakan tujuanmu",
    detail: "Pilih tujuan, otot yang ingin diprioritaskan, dan pengalaman latihanmu.",
  },
  {
    title: "Atur jadwal & alat",
    detail: "Tentukan berapa kali latihan per minggu, durasi, dan alat yang tersedia.",
  },
  {
    title: "Tinjau programmu",
    detail: "Ganti gerakan yang tidak cocok atau tekan Generate ulang, lalu tekan Gunakan Program.",
  },
  {
    title: "Latihan di menu Hari Ini",
    detail: "Tekan Pilih sesi berikutnya, buka tiap gerakan, lalu catat beban dan repetisi per set.",
  },
];

export default function CoachGuideSteps({ className = "" }: { className?: string }) {
  return (
    <ol className={`space-y-3 ${className}`}>
      {GUIDE_STEPS.map((step, index) => (
        <li key={step.title} className="flex gap-3">
          <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-lime-300/15 text-xs font-bold text-lime-200">
            {index + 1}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-100">{step.title}</p>
            <p className="mt-0.5 text-xs leading-5 text-gray-400">{step.detail}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
