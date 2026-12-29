import { NextResponse } from "next/server";
import { formatMayarError, getCoachPaymentConfig, getRequestUser } from "@/lib/coachPayments";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function profileName(user: { user_metadata?: Record<string, unknown> }): string {
  const metadata = user.user_metadata ?? {};
  const name = metadata.full_name ?? metadata.name;
  return typeof name === "string" ? name.trim() : "";
}

type PaymentOrder = {
  id: string;
  status: string;
  checkout_url: string | null;
  expires_at: string | null;
  paid_at: string | null;
  provider_transaction_id: string | null;
  amount_idr: number;
};

type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;
type ProviderPayment = { state: "paid"; customerId: string | null } | { state: "unpaid" } | { state: "unknown" };
type Reconciled = { status: string; activationFailed: boolean; verified: boolean };

const ORDER_COLUMNS = "id,status,checkout_url,expires_at,paid_at,provider_transaction_id,amount_idr";
// Status Mayar dapat terlambat beberapa menit; jangan tutup order tepat saat
// invoice berakhir karena pembayaran di menit terakhir mungkin belum terlihat.
const EXPIRY_GRACE_MS = 10 * 60 * 1000;
const EXPIRED_RECHECK_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_EXPIRED_RECHECKS = 3;

function isPastExpiry(order: Pick<PaymentOrder, "expires_at">, graceMs = 0): boolean {
  return Boolean(order.expires_at) && Date.parse(order.expires_at!) + graceMs <= Date.now();
}

/** "unknown" = Mayar tidak dapat memastikan, sehingga status order tidak boleh ditutup. */
async function fetchProviderPayment(order: PaymentOrder): Promise<ProviderPayment> {
  if (!order.provider_transaction_id) return { state: "unpaid" };
  const { apiKey, apiBaseUrl } = getCoachPaymentConfig();
  if (!apiKey || !apiBaseUrl) return { state: "unknown" };
  try {
    const response = await fetch(`${apiBaseUrl}/transactions/${encodeURIComponent(order.provider_transaction_id)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 404) return { state: "unpaid" };
    const payload: unknown = response.ok ? await response.json() : null;
    const transaction = isRecord(payload) && isRecord(payload.data) ? payload.data : null;
    if (typeof transaction?.status !== "string") return { state: "unknown" };
    if (transaction.status.toLowerCase() !== "paid") return { state: "unpaid" };
    // Mayar's transaction-detail response may return extraData as null.
    // The saved transaction ID binds this verified payment to this order.
    if (transaction.id !== order.provider_transaction_id || Number(transaction.amount) !== order.amount_idr) {
      console.error("[coach-checkout] paid transaction does not match order", { orderId: order.id });
      return { state: "unknown" };
    }
    return {
      state: "paid",
      customerId: typeof transaction.customerId === "string"
        ? transaction.customerId
        : isRecord(transaction.customer) && typeof transaction.customer.id === "string"
          ? transaction.customer.id
          : null,
    };
  } catch {
    // A delayed provider response should not prevent the current state from being shown.
    return { state: "unknown" };
  }
}

/**
 * Cocokkan order dengan Mayar. Order hanya ditutup sebagai expired setelah Mayar
 * memastikan belum lunas; order expired yang ternyata lunas tetap diaktifkan.
 */
async function reconcileOrder(admin: Admin, order: PaymentOrder, graceMs = EXPIRY_GRACE_MS): Promise<Reconciled> {
  if (order.status !== "pending" && order.status !== "expired") {
    return { status: order.status, activationFailed: false, verified: true };
  }
  const payment = await fetchProviderPayment(order);
  if (payment.state === "paid") {
    const { error: activationError } = await admin.rpc("activate_coach_payment_order", {
      p_order_id: order.id,
      p_provider_customer_id: payment.customerId,
    });
    if (activationError) {
      console.error("[coach-checkout] entitlement activation failed", {
        orderId: order.id,
        code: activationError.code,
        message: activationError.message,
      });
      return { status: order.status, activationFailed: true, verified: true };
    }
    return { status: "paid", activationFailed: false, verified: true };
  }
  if (payment.state === "unpaid" && order.status === "pending" && isPastExpiry(order, graceMs)) {
    // Filter status mencegah menimpa order yang baru saja dilunaskan webhook.
    await admin.from("coach_payment_orders")
      .update({ status: "expired", updated_at: new Date().toISOString() })
      .eq("id", order.id)
      .eq("status", "pending");
    return { status: "expired", activationFailed: false, verified: true };
  }
  return { status: order.status, activationFailed: false, verified: payment.state !== "unknown" };
}

export async function GET(request: Request) {
  const user = await getRequestUser(request);
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const orderId = new URL(request.url).searchParams.get("orderId");
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "service_unavailable" }, { status: 503 });

  if (orderId) {
    const { data: order, error } = await admin
      .from("coach_payment_orders")
      .select(ORDER_COLUMNS)
      .eq("id", orderId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) return NextResponse.json({ error: "order_unavailable" }, { status: 503 });
    if (!order) return NextResponse.json({ error: "order_not_found" }, { status: 404 });
    const reconciled = await reconcileOrder(admin, order);
    if (reconciled.activationFailed) return NextResponse.json({ error: "entitlement_activation_failed" }, { status: 503 });
    return NextResponse.json({
      order: {
        id: order.id,
        status: reconciled.status,
        checkout_url: order.checkout_url,
        expires_at: order.expires_at,
        paid_at: order.paid_at,
      },
    }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const { amount, apiKey, apiBaseUrl } = getCoachPaymentConfig();
  const { data: recentOrders, error: recentOrdersError } = await admin
    .from("coach_payment_orders")
    .select(`${ORDER_COLUMNS},created_at`)
    .eq("user_id", user.id)
    .in("status", ["pending", "paid", "expired"])
    .order("created_at", { ascending: false })
    .limit(10);
  if (recentOrdersError) return NextResponse.json({ error: "order_lookup_failed" }, { status: 503 });

  let restoredOrder = null;
  const orders = recentOrders ?? [];
  const paidOrder = orders.find((order) => order.status === "paid");
  // Order expired ikut diperiksa agar pembayaran di menit terakhir dipulihkan.
  const recheckable = paidOrder ? [paidOrder] : [
    ...orders.filter((order) => order.status === "pending"),
    ...orders
      .filter((order) => order.status === "expired" && order.provider_transaction_id &&
        Date.parse(order.created_at) > Date.now() - EXPIRED_RECHECK_WINDOW_MS)
      .slice(0, MAX_EXPIRED_RECHECKS),
  ];
  const results = await Promise.all(recheckable.map(async (order) => ({
    order,
    reconciled: await reconcileOrder(admin, order),
  })));
  const current = results.find(({ reconciled }) => reconciled.status === "paid")
    ?? results.find(({ reconciled }) => reconciled.activationFailed)
    ?? results.find(({ reconciled }) => reconciled.status === "pending");
  if (current?.reconciled.activationFailed) {
    return NextResponse.json({ error: "entitlement_activation_failed" }, { status: 503 });
  }
  if (current) {
    restoredOrder = {
      id: current.order.id,
      status: current.reconciled.status,
      checkout_url: current.order.checkout_url,
      expires_at: current.order.expires_at,
      paid_at: current.order.paid_at,
    };
  }
  return NextResponse.json({
    available: Boolean(amount && apiKey && apiBaseUrl),
    amount,
    customerName: profileName(user),
    customerEmail: user.email ?? "",
    pendingOrder: restoredOrder,
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const user = await getRequestUser(request);
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const { amount, apiKey, apiBaseUrl } = getCoachPaymentConfig();
  const admin = getSupabaseAdmin();
  if (!amount || !apiKey || !apiBaseUrl || !admin) {
    return NextResponse.json({ error: "checkout_unavailable" }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }
  if (!isRecord(body) || typeof body.name !== "string" || typeof body.mobile !== "string") {
    return NextResponse.json({ error: "invalid_customer" }, { status: 400 });
  }
  const name = body.name.trim().slice(0, 120);
  const mobile = body.mobile.replace(/[\s()-]/g, "").slice(0, 24);
  const email = user.email?.trim();
  if (name.length < 2 || !/^\+?[0-9]{8,20}$/.test(mobile) || !email) {
    return NextResponse.json({ error: "invalid_customer" }, { status: 400 });
  }

  const { data: pendingOrder, error: pendingError } = await admin
    .from("coach_payment_orders")
    .select(ORDER_COLUMNS)
    .eq("user_id", user.id)
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (pendingError) return NextResponse.json({ error: "order_lookup_failed" }, { status: 503 });
  if (pendingOrder?.checkout_url && pendingOrder.expires_at && Date.parse(pendingOrder.expires_at) > Date.now()) {
    return NextResponse.json({ orderId: pendingOrder.id, checkoutUrl: pendingOrder.checkout_url, expiresAt: pendingOrder.expires_at });
  }
  if (pendingOrder) {
    if (!pendingOrder.expires_at || Date.parse(pendingOrder.expires_at) > Date.now()) {
      return NextResponse.json({ error: "checkout_in_progress" }, { status: 409 });
    }
    // Pastikan order lama benar-benar belum lunas sebelum menagih lagi.
    const reconciled = await reconcileOrder(admin, pendingOrder, 0);
    if (reconciled.activationFailed) return NextResponse.json({ error: "entitlement_activation_failed" }, { status: 503 });
    if (reconciled.status === "paid") {
      return NextResponse.json({ error: "already_paid", orderId: pendingOrder.id }, { status: 409 });
    }
    if (!reconciled.verified) return NextResponse.json({ error: "payment_check_unavailable" }, { status: 503 });
  }

  const { data: order, error: insertError } = await admin
    .from("coach_payment_orders")
    .insert({ user_id: user.id, amount_idr: amount })
    .select("id")
    .single();
  if (insertError || !order) return NextResponse.json({ error: "order_create_failed" }, { status: 503 });

  const invoiceExpiry = new Date(Date.now() + 2 * 60 * 60 * 1000);
  let invoicePayload: unknown;
  try {
    const response = await fetch(`${apiBaseUrl}/invoices/create`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name,
        email,
        mobile,
        redirectUrl: new URL(
          `/account?coach_payment=return&orderId=${encodeURIComponent(order.id)}`,
          process.env.APP_BASE_URL ?? new URL(request.url).origin,
        ).toString(),
        description: "Coach Personal — akses selamanya",
        expiredAt: invoiceExpiry.toISOString(),
        items: [{ quantity: 1, rate: amount, description: "Akses Coach Personal selamanya" }],
        extraData: { orderId: order.id },
      }),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    invoicePayload = await response.json();
    if (!response.ok) throw new Error(formatMayarError(invoicePayload));
  } catch {
    await admin.from("coach_payment_orders").update({ status: "failed", updated_at: new Date().toISOString() }).eq("id", order.id);
    return NextResponse.json({ error: "invoice_create_failed" }, { status: 502 });
  }

  const invoiceData = isRecord(invoicePayload) && isRecord(invoicePayload.data) ? invoicePayload.data : null;
  const invoiceId = invoiceData?.id;
  const transactionId = invoiceData?.transactionId;
  const checkoutUrl = invoiceData?.link ?? invoiceData?.paymentUrl;
  let parsedCheckoutUrl: URL | null = null;
  if (typeof checkoutUrl === "string") {
    try { parsedCheckoutUrl = new URL(checkoutUrl); } catch { parsedCheckoutUrl = null; }
  }
  if (
    !invoiceData || typeof invoiceId !== "string" || typeof transactionId !== "string" ||
    !parsedCheckoutUrl || parsedCheckoutUrl.protocol !== "https:"
  ) {
    await admin.from("coach_payment_orders").update({ status: "failed", updated_at: new Date().toISOString() }).eq("id", order.id);
    return NextResponse.json({ error: "invalid_invoice_response" }, { status: 502 });
  }

  const expiresAtMs = Number(invoiceData.expiredAt);
  const expiresAt = Number.isFinite(expiresAtMs) && expiresAtMs > 0
    ? new Date(expiresAtMs).toISOString()
    : invoiceExpiry.toISOString();
  const { error: updateError } = await admin
    .from("coach_payment_orders")
    .update({
      provider_invoice_id: invoiceId,
      provider_transaction_id: transactionId,
      checkout_url: parsedCheckoutUrl.toString(),
      expires_at: expiresAt,
      updated_at: new Date().toISOString(),
    })
    .eq("id", order.id);
  if (updateError) return NextResponse.json({ error: "order_save_failed" }, { status: 503 });

  return NextResponse.json({
    orderId: order.id,
    checkoutUrl: parsedCheckoutUrl.toString(),
    expiresAt,
  }, { headers: { "Cache-Control": "private, no-store" } });
}
