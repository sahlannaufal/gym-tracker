"use client";

import { useEffect, useRef, useState } from "react";
import CoachIcon from "./CoachIcon";
import CoachPurchaseOffer from "./CoachPurchaseOffer";
import CoachGuideSteps from "./CoachGuide";
import { supabase } from "@/lib/supabase/client";
import { trackEvent } from "@/lib/analytics";

type CoachPurchaseFlowProps = {
  open: boolean;
  onClose: () => void;
  onActivated?: () => void;
  /** Dipanggil dari layar sukses untuk langsung membuka setup program Coach. */
  onStartSetup?: () => void;
  returnOrderId?: string | null;
  placement?: "dashboard" | "profile" | "referral_link" | "session_start";
};

type PurchaseStep = "offer" | "checkout";
const COACH_REGULAR_PRICE_IDR = 95_000;
const INACTIVE_INVOICE_MESSAGE = "Invoice sudah tidak aktif. Jika kamu sudah membayar, jangan bayar lagi; periksa statusnya beberapa menit lagi. Jika belum, tutup lalu mulai transaksi baru.";
const COACH_OFFER_VERSION = "personal_trainer_v3";

type PurchaseConfig = {
  available: boolean;
  amount: number | null;
  customerName: string;
  customerEmail: string;
  pendingOrder?: PurchaseOrder | null;
};
type PurchaseOrder = { id: string; status: "pending" | "paid" | "failed" | "expired"; checkout_url: string | null };

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(amount);
}

function RegularPriceStrike({ className = "" }: { className?: string }) {
  return <del className={`text-xs text-red-400 line-through ${className}`}>{formatRupiah(COACH_REGULAR_PRICE_IDR)}</del>;
}

export default function CoachPurchaseFlow({ open, onClose, onActivated, onStartSetup, returnOrderId = null, placement = "profile" }: CoachPurchaseFlowProps) {
  const [step, setStep] = useState<PurchaseStep>("offer");
  const [config, setConfig] = useState<PurchaseConfig | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [configError, setConfigError] = useState<string | null>(null);
  const [configAttempt, setConfigAttempt] = useState(0);
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [orderId, setOrderId] = useState("");
  const [checkoutUrl, setCheckoutUrl] = useState("");
  const [orderStatus, setOrderStatus] = useState<PurchaseOrder["status"] | "" >("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const completedOrders = useRef(new Set<string>());
  const onActivatedRef = useRef(onActivated);

  useEffect(() => {
    onActivatedRef.current = onActivated;
  }, [onActivated]);

  function closePurchase(closeSource: "close_button" | "backdrop") {
    if (step === "offer") {
      trackEvent("Coach Purchase Offer Closed", {
        placement,
        offer_version: COACH_OFFER_VERSION,
        close_source: closeSource,
      });
    }
    onClose();
  }

  function trackPurchaseCompleted(completedOrderId: string) {
    if (!completedOrderId || completedOrders.current.has(completedOrderId)) return;
    completedOrders.current.add(completedOrderId);
    trackEvent("Coach Purchase Completed", {
      provider: "mayar",
      access_type: "lifetime",
      amount_idr: config?.amount ?? undefined,
      currency: "IDR",
    });
  }

  useEffect(() => {
    if (!open) return;
    if (returnOrderId) {
      trackEvent("Coach Checkout Resumed", { placement, resume_source: "payment_return" });
    } else {
      trackEvent("Coach Purchase Offer Viewed", { placement, offer_version: COACH_OFFER_VERSION });
    }
    setStep(returnOrderId ? "checkout" : "offer");
    setMessage("");
    setStatusMessage(returnOrderId ? "Memeriksa pembayaran…" : "");
    setOrderId(returnOrderId ?? "");
    setCheckoutUrl("");
    setOrderStatus(returnOrderId ? "pending" : "");
    setConfig(null);
    setConfigLoading(true);
    setConfigError(null);
  }, [open, returnOrderId, placement]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 15_000);
    setConfigLoading(true);
    setConfigError(null);

    async function loadConfig() {
      try {
        if (!supabase) throw new Error("account_unavailable");
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) throw new Error("session_unavailable");
        const response = await fetch("/api/coach/checkout", {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("config_unavailable");
        const result = await response.json() as PurchaseConfig;
        if (!active) return;
        setConfig(result);
        setName((currentName) => currentName || result.customerName);
        if (result.pendingOrder) {
          const pendingOrder = result.pendingOrder;
          if (pendingOrder.id !== returnOrderId) {
            trackEvent("Coach Checkout Resumed", {
              placement,
              resume_source: "app_reopen",
              payment_status: pendingOrder.status,
            });
          }
          setStep("checkout");
          setOrderId(pendingOrder.id);
          setCheckoutUrl(pendingOrder.checkout_url ?? "");
          setOrderStatus(pendingOrder.status);
          if (pendingOrder.status === "paid") {
            trackPurchaseCompleted(pendingOrder.id);
            setStatusMessage("Pembayaran berhasil. Coach Personal aktif selamanya.");
            onActivatedRef.current?.();
          } else if (pendingOrder.status === "pending") {
            setStatusMessage("Pesanan sebelumnya ditemukan. Lanjutkan pembayaran atau periksa statusnya.");
          }
        }
      } catch {
        if (active) {
          setConfig(null);
          setConfigError("Harga belum dapat dimuat. Periksa koneksi lalu coba lagi.");
        }
      } finally {
        window.clearTimeout(timeoutId);
        if (active) setConfigLoading(false);
      }
    }
    void loadConfig();
    // Retrying price loading must preserve the current checkout step and form.
    // Callback updates must not restart a purchase that is already in progress.
    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timeoutId);
    };
  }, [open, returnOrderId, placement, configAttempt]);

  async function createInvoice() {
    if (!supabase || !config?.available) return;
    setBusy(true);
    setMessage("");
    setStatusMessage("");
    trackEvent("Coach Checkout Submitted", { placement, provider: "mayar" });
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("Sesi login berakhir. Silakan masuk kembali.");
      const response = await fetch("/api/coach/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ name, mobile }),
      });
      const result = await response.json() as { error?: string; orderId?: string; checkoutUrl?: string };
      if (result.error === "already_paid" && result.orderId) {
        // Order sebelumnya ternyata lunas: aktifkan, jangan membuat tagihan baru.
        setOrderId(result.orderId);
        setOrderStatus("paid");
        trackPurchaseCompleted(result.orderId);
        setStatusMessage("Pembayaran berhasil. Coach Personal aktif selamanya.");
        onActivatedRef.current?.();
        return;
      }
      if (!response.ok || !result.orderId || !result.checkoutUrl) {
        throw new Error(result.error === "invalid_customer" ? "Periksa nama dan nomor ponsel." : "Invoice belum dapat dibuat. Coba lagi.");
      }
      setOrderId(result.orderId);
      setCheckoutUrl(result.checkoutUrl);
      setOrderStatus("pending");
      setStatusMessage("Mengalihkan ke halaman pembayaran Mayar…");
      trackEvent("Coach Invoice Created", {
        provider: "mayar",
        access_type: "lifetime",
        amount_idr: config.amount ?? undefined,
        currency: "IDR",
      });
      window.location.assign(result.checkoutUrl);
    } catch (error) {
      trackEvent("Coach Invoice Creation Failed", {
        failure_reason: error instanceof Error && error.message.includes("Periksa nama") ? "invalid_customer" : "request_failed",
      });
      setMessage(error instanceof Error ? error.message : "Invoice belum dapat dibuat. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  async function checkPaymentStatus() {
    if (!supabase || !orderId) return;
    setBusy(true);
    setMessage("");
    setStatusMessage("Memeriksa status pembayaran…");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("Sesi login berakhir. Silakan masuk kembali.");
      const response = await fetch(`/api/coach/checkout?orderId=${encodeURIComponent(orderId)}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: "no-store",
      });
      const result = await response.json() as { order?: PurchaseOrder };
      if (!response.ok || !result.order) throw new Error("Status pembayaran belum dapat diperiksa.");
      setOrderStatus(result.order.status);
      setCheckoutUrl(result.order.checkout_url ?? "");
      trackEvent("Coach Payment Status Checked", {
        provider: "mayar",
        payment_status: result.order.status,
        check_source: "manual",
      });
      if (result.order.status === "paid") {
        trackPurchaseCompleted(result.order.id);
        setStatusMessage("Pembayaran berhasil. Coach Personal aktif selamanya.");
        onActivatedRef.current?.();
      } else if (result.order.status === "pending") {
        setStatusMessage("Pembayaran masih menunggu. Jika sudah membayar, tunggu sebentar lalu periksa kembali.");
      } else {
        setStatusMessage("");
      }
      if (result.order.status === "expired" || result.order.status === "failed") {
        setMessage(INACTIVE_INVOICE_MESSAGE);
      }
    } catch (error) {
      trackEvent("Coach Payment Status Checked", {
        provider: "mayar",
        payment_status: "unavailable",
        check_source: "manual",
      });
      setStatusMessage("");
      setMessage(error instanceof Error ? error.message : "Status pembayaran belum dapat diperiksa.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const client = supabase;
    const orderIdToCheck = returnOrderId;
    if (!open || !orderIdToCheck || !client) return;
    let active = true;
    async function loadReturnedPayment() {
      setBusy(true);
      try {
        const { data: { session } } = await client!.auth.getSession();
        if (!session?.access_token) throw new Error("Sesi login berakhir. Silakan masuk kembali.");
        // The customer may return before Mayar's transaction API has updated
        // or before its webhook has arrived. Recheck briefly so the common
        // successful-payment path activates without asking for a manual click.
        for (let attempt = 0; attempt < 5; attempt += 1) {
          const response = await fetch(`/api/coach/checkout?orderId=${encodeURIComponent(orderIdToCheck!)}`, {
            headers: { Authorization: `Bearer ${session.access_token}` },
            cache: "no-store",
          });
          const result = await response.json() as { order?: PurchaseOrder };
          if (!response.ok || !result.order) throw new Error("Status pembayaran belum dapat diperiksa.");
          if (!active) return;
          setOrderStatus(result.order.status);
          setCheckoutUrl(result.order.checkout_url ?? "");
          if (result.order.status === "paid") {
            trackEvent("Coach Payment Status Checked", {
              provider: "mayar",
              payment_status: "paid",
              check_source: "payment_return",
            });
            trackPurchaseCompleted(result.order.id);
            setStatusMessage("Pembayaran berhasil. Coach Personal aktif selamanya.");
            onActivatedRef.current?.();
            return;
          }
          if (result.order.status !== "pending") {
            trackEvent("Coach Payment Status Checked", {
              provider: "mayar",
              payment_status: result.order.status,
              check_source: "payment_return",
            });
            setStatusMessage("");
            setMessage(INACTIVE_INVOICE_MESSAGE);
            return;
          }
          setStatusMessage(attempt < 4
            ? "Pembayaran diterima. Sedang menunggu konfirmasi dari Mayar…"
            : "Pembayaran masih menunggu. Jika sudah membayar, coba periksa status kembali.");
          if (attempt === 4) {
            trackEvent("Coach Payment Status Checked", {
              provider: "mayar",
              payment_status: "pending",
              check_source: "payment_return",
            });
          }
          if (attempt < 4) await new Promise((resolve) => window.setTimeout(resolve, 3000));
        }
      } catch (error) {
        if (active) {
          trackEvent("Coach Payment Status Checked", {
            provider: "mayar",
            payment_status: "unavailable",
            check_source: "payment_return",
          });
          setStatusMessage("");
          setMessage(error instanceof Error ? error.message : "Status pembayaran belum dapat diperiksa.");
        }
      } finally {
        if (active) setBusy(false);
      }
    }
    void loadReturnedPayment();
    return () => { active = false; };
  }, [open, returnOrderId]);

  if (!open) return null;

  const price = configLoading ? (
    <span role="status" className="text-sm font-medium text-gray-400">Memuat harga…</span>
  ) : config?.amount ? (
    <>
      {config.amount < COACH_REGULAR_PRICE_IDR && <RegularPriceStrike />}
      <span className="font-bold text-white">{formatRupiah(config.amount)}</span>
    </>
  ) : (
    <span className="text-sm font-medium text-gray-400">Harga belum tersedia</span>
  );

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-gray-950/80 p-0 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="coach-purchase-title">
      <button type="button" className="absolute inset-0" onClick={() => closePurchase("backdrop")} aria-label="Tutup" />
      <section className="relative max-h-[92svh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-gray-800 bg-gray-950 shadow-2xl shadow-black/40 sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-gray-800 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl border border-lime-300/20 bg-lime-300/10 text-lime-300"><CoachIcon id="coach" className="h-5 w-5" /></span>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-lime-300">Abadikan Coach</p>
              <p className="text-xs text-gray-500">Akses Coach Personal</p>
            </div>
          </div>
          <button type="button" onClick={() => closePurchase("close_button")} className="grid h-9 w-9 place-items-center rounded-full text-gray-400 transition hover:bg-gray-800 hover:text-white" aria-label="Tutup dialog">
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-5 w-5"><path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
        </div>

        {step === "offer" ? (
          <CoachPurchaseOffer
            price={price}
            loading={configLoading}
            unavailable={!configLoading && !config?.available}
            onRetry={() => setConfigAttempt((attempt) => attempt + 1)}
            onContinue={() => {
              trackEvent("Coach Checkout Details Viewed", { placement, offer_version: COACH_OFFER_VERSION });
              setStep("checkout");
            }}
          />
        ) : (
          <div className="p-5 sm:p-6">
            {!orderId && <button type="button" onClick={() => setStep("offer")} className="inline-flex items-center gap-2 text-xs font-medium text-gray-400 transition hover:text-white">
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4"><path d="M12.5 4.5 7 10l5.5 5.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
              Kembali
            </button>}
            <h2 id="coach-purchase-title" className="mt-4 text-2xl font-bold text-white">
              {orderId ? (orderStatus === "paid" ? "Pembayaran berhasil" : "Status pembayaran") : "Ringkasan pesanan"}
            </h2>

            <div className="mt-6 divide-y divide-gray-800 rounded-2xl border border-gray-800 bg-gray-900/70 px-4">
              <div className="flex items-center justify-between gap-4 py-4">
                <div><p className="text-sm font-semibold text-white">Coach Personal</p><p className="mt-1 text-xs text-gray-500">Akses selamanya</p></div>
                <span className="text-xs font-semibold text-lime-300">Digital</span>
              </div>
              <div className="flex items-center justify-between gap-4 py-4 text-sm"><span className="text-gray-400">Total pembayaran</span><span className="flex flex-col items-end font-semibold text-white">{price}</span></div>
            </div>

            {!orderId ? (
              <div className="mt-5 space-y-4">
                <label className="block text-sm text-gray-300">Nama lengkap
                  <input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={120} className="mt-1.5 w-full rounded-xl border border-gray-700 bg-gray-900 px-3.5 py-3 text-white outline-none focus:border-lime-300" />
                </label>
                <label className="block text-sm text-gray-300">Nomor ponsel
                  <input value={mobile} onChange={(event) => setMobile(event.target.value)} type="tel" autoComplete="tel" inputMode="tel" placeholder="08xxxxxxxxxx" maxLength={24} className="mt-1.5 w-full rounded-xl border border-gray-700 bg-gray-900 px-3.5 py-3 text-white outline-none focus:border-lime-300" />
                </label>
              </div>
            ) : (
              <div className="mt-5 space-y-3 rounded-xl border border-gray-800 bg-gray-900/60 p-4">
                <p className={`text-sm font-semibold ${orderStatus === "paid" ? "text-emerald-300" : orderStatus === "pending" ? "text-amber-200" : "text-gray-300"}`}>
                  {orderStatus === "paid" ? "Pembayaran terverifikasi. Coach aktif selamanya." : `Status: ${orderStatus === "pending" ? "Menunggu pembayaran" : orderStatus}`}
                </p>
                {statusMessage && orderStatus !== "paid" && <p role="status" className="text-sm leading-5 text-gray-300">{statusMessage}</p>}
                {orderStatus === "pending" && checkoutUrl && <a href={checkoutUrl} className="block w-full rounded-lg bg-lime-300 px-4 py-3 text-center text-sm font-bold text-gray-950 transition hover:bg-lime-200">Buka halaman pembayaran lagi</a>}
                {orderStatus !== "paid" && <button type="button" onClick={() => void checkPaymentStatus()} disabled={busy} className="w-full rounded-lg border border-gray-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Memeriksa…" : "Periksa status pembayaran"}</button>}
                {(orderStatus === "expired" || orderStatus === "failed") && <button type="button" onClick={() => { setOrderId(""); setCheckoutUrl(""); setOrderStatus(""); setMessage(""); setStatusMessage(""); }} className="w-full rounded-lg bg-lime-300 px-4 py-3 text-sm font-bold text-gray-950">Buat invoice baru</button>}
              </div>
            )}

            {orderStatus !== "paid" && <div className="mt-4 flex gap-3 rounded-xl border border-gray-800 bg-gray-900/50 p-3.5">
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="mt-0.5 h-4 w-4 shrink-0 text-gray-400"><path d="M10 2.5 3.5 5v4.7c0 3.7 2.6 6.2 6.5 7.8 3.9-1.6 6.5-4.1 6.5-7.8V5L10 2.5Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /><path d="m7.3 9.8 1.8 1.8 3.7-3.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
              <p className="text-xs leading-5 text-gray-400">Akses aktif setelah pembayaran terverifikasi.</p>
            </div>}

            {!orderId && <button type="button" onClick={() => void createInvoice()} disabled={busy || !config?.available || name.trim().length < 2 || mobile.trim().length < 8} className="mt-6 w-full rounded-xl bg-lime-300 px-4 py-3.5 text-sm font-bold text-gray-950 disabled:cursor-not-allowed disabled:bg-gray-800 disabled:text-gray-500">{busy ? "Menyiapkan pembayaran…" : "Lanjutkan ke pembayaran"}</button>}
            {message && <p role="alert" className="mt-3 text-center text-sm text-rose-300">{message}</p>}
            {!configLoading && !config?.available && !orderId && (
              <div className="mt-3 text-center">
                <p role="alert" className="text-xs text-gray-400">{configError ?? "Pembayaran sedang belum tersedia. Coba lagi sebentar."}</p>
                <button type="button" onClick={() => setConfigAttempt((attempt) => attempt + 1)} className="mt-1 min-h-11 px-3 text-sm font-semibold text-lime-300 underline underline-offset-4">Coba lagi</button>
              </div>
            )}
            {orderStatus === "paid" && (
              <>
                <div className="mt-5 rounded-2xl border border-lime-300/20 bg-lime-300/5 p-4">
                  <p className="text-sm font-bold text-lime-200">Cara memakai Coach</p>
                  <p className="mt-1 text-xs leading-5 text-gray-400">Buat program pertamamu dalam sekitar 2 menit.</p>
                  <CoachGuideSteps className="mt-4" />
                </div>
                <button type="button" onClick={() => { trackEvent("Coach Guide Action", { action: "start_setup", source: "payment_success" }); (onStartSetup ?? onClose)(); }} className="mt-4 w-full rounded-xl bg-lime-300 px-4 py-3.5 text-sm font-bold text-gray-950 transition hover:bg-lime-200">Buat Program Sekarang</button>
                <button type="button" onClick={() => { trackEvent("Coach Guide Action", { action: "later", source: "payment_success" }); onClose(); }} className="mt-2 min-h-11 w-full text-sm font-semibold text-gray-400 transition hover:text-white">Nanti saja</button>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
