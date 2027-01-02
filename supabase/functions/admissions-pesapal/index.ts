import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const consumerKey = Deno.env.get("PESAPAL_CONSUMER_KEY") || "";
const consumerSecret = Deno.env.get("PESAPAL_CONSUMER_SECRET") || "";
const base = (Deno.env.get("PESAPAL_BASE_URL") || "https://cybqa.pesapal.com/pesapalv3").replace(/\/$/, "");
const callbackUrl = Deno.env.get("PESAPAL_CALLBACK_URL") || "https://mlameka.github.io/mclass/applicant.html";
const ipnUrl = Deno.env.get("PESAPAL_IPN_URL") || `${supabaseUrl}/functions/v1/admissions-pesapal?action=ipn`;
const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

async function pesapalToken() {
  if (!consumerKey || !consumerSecret) throw new Error("Pesapal credentials are not configured in Supabase Edge Function secrets.");
  const r = await fetch(base + "/api/Auth/RequestToken", {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ consumer_key: consumerKey, consumer_secret: consumerSecret }),
  });
  const d = await r.json();
  if (!r.ok || !d.token) throw new Error("Pesapal authentication failed.");
  return d.token as string;
}

async function handleIpn(req: Request) {
  const u = new URL(req.url);
  const tracking = u.searchParams.get("OrderTrackingId");
  const merchant = u.searchParams.get("OrderMerchantReference");
  if (!tracking || !merchant) return json({ status: "error", message: "Missing Pesapal order identifiers." }, 400);
  const { data: order, error } = await admin.from("admissions_payment_gateway_orders")
    .select("*,payment:admissions_fee_payments(id,application_id,fee_type,payment_reference,amount,currency,status)")
    .eq("merchant_reference", merchant).maybeSingle();
  if (error || !order || order.order_tracking_id !== tracking) return json({ status: "error", message: "Order not found." }, 404);
  if (order.provider_status === "completed") return json({ status: "ok", duplicate: true });
  if (!order.payment || order.payment.status !== "prn_issued") {
    await admin.from("admissions_payment_gateway_orders").update({ provider_status: "payment_state_changed", updated_at: new Date().toISOString() }).eq("id", order.id);
    return json({ status: "ok", ignored: true });
  }
  const token = await pesapalToken();
  const vr = await fetch(base + "/api/Transactions/GetTransactionStatus?orderTrackingId=" + encodeURIComponent(tracking), {
    headers: { Accept: "application/json", Authorization: "Bearer " + token },
  });
  const result = await vr.json();
  if (!vr.ok) return json({ status: "error", message: "Could not verify payment with Pesapal." }, 502);
  const statusCode = Number(result.status_code);
  const amountMatches = Number(result.amount) === Number(order.amount);
  const currencyMatches = String(result.currency || "").toUpperCase() === "UGX";
  const referenceMatches = result.merchant_reference === merchant;
  if (statusCode === 1 && amountMatches && currencyMatches && referenceMatches) {
    const confirmation = String(result.confirmation_code || "").trim();
    if (!confirmation) return json({ status: "error", message: "Completed transaction did not include a confirmation code." }, 502);
    const { error: upOrder } = await admin.from("admissions_payment_gateway_orders").update({
      provider_status: "completed", provider_payload: result, provider_confirmed_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }).eq("id", order.id);
    if (upOrder) return json({ status: "error", message: "Could not record provider confirmation." }, 500);
    const { error: upPay } = await admin.from("admissions_fee_payments").update({
      status: "awaiting_verification", payment_method: "pesapal", provider_transaction_id: confirmation,
      bursar_note: "Pesapal reports completed; awaiting Bursar reconciliation and approval.",
    }).eq("id", order.payment_id).eq("status", "prn_issued");
    if (upPay) return json({ status: "error", message: "Could not update MCLASS payment record." }, 500);
    const appId = order.payment.application_id;
    await admin.from("admissions_notifications").insert({
      recipient_auth_id: (await admin.from("admissions_applications").select("applicant_auth_id").eq("id", appId).single()).data?.applicant_auth_id,
      application_id: appId, title: "Online payment received",
      message: "Pesapal has confirmed payment for PRN " + order.payment.payment_reference + ". The Bursar will reconcile and approve it before the admissions process continues.",
    });
    await admin.rpc("mclass_admissions_notify_role", {
      p_roles: ["bursar"], p_application_id: appId, p_title: "Pesapal payment awaiting reconciliation",
      p_message: "Pesapal confirmed payment against PRN " + order.payment.payment_reference + ". Verify the provider confirmation and approve the payment in MCLASS.",
    });
  } else {
    const state = statusCode === 0 ? "pending" : "not_completed";
    await admin.from("admissions_payment_gateway_orders").update({
      provider_status: state, provider_payload: result, updated_at: new Date().toISOString(),
    }).eq("id", order.id);
  }
  return json({ status: "ok" });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const u = new URL(req.url);
  if (req.method === "GET" && u.searchParams.get("action") === "ipn") {
    try { return await handleIpn(req); }
    catch (e) { return json({ status: "error", message: e instanceof Error ? e.message : "IPN processing failed." }, 500); }
  }
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  try {
    const authHeader = req.headers.get("Authorization") || "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "");
    if (!jwt) return json({ error: "Sign in is required." }, 401);
    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: "Bearer " + jwt } }, auth: { persistSession: false } });
    const { data: authData, error: authError } = await userClient.auth.getUser(jwt);
    if (authError || !authData.user) return json({ error: "Invalid session." }, 401);
    const body = await req.json();
    const paymentId = String(body.payment_id || "");
    if (!paymentId) return json({ error: "payment_id is required." }, 400);
    const { data: payment, error: paymentError } = await admin.from("admissions_fee_payments")
      .select("id,application_id,fee_type,payment_reference,amount,currency,status")
      .eq("id", paymentId).maybeSingle();
    if (paymentError || !payment) return json({ error: "Payment PRN not found." }, 404);
    const { data: app, error: appError } = await admin.from("admissions_applications")
      .select("id,applicant_auth_id,email,full_name,phone").eq("id", payment.application_id).maybeSingle();
    if (appError || !app || app.applicant_auth_id !== authData.user.id) return json({ error: "You cannot pay another applicant's PRN." }, 403);
    if (payment.status !== "prn_issued") return json({ error: "This PRN is not awaiting payment." }, 409);
    if (String(payment.currency || "UGX").toUpperCase() !== "UGX") return json({ error: "Only UGX admissions payments are supported." }, 400);
    const token = await pesapalToken();
    const ipnReg = await fetch(base + "/api/URLSetup/RegisterIPN", {
      method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ url: ipnUrl, ipn_notification_type: "GET" }),
    });
    const ipnData = await ipnReg.json();
    if (!ipnReg.ok || !ipnData.ipn_id) return json({ error: "Pesapal IPN registration failed. Check the configured public HTTPS IPN URL." }, 502);
    const merchant = "MCL-" + crypto.randomUUID().replace(/-/g, "").slice(0, 20).toUpperCase();
    const names = String(app.full_name || "MCLASS Applicant").trim().split(/\s+/);
    const orderResponse = await fetch(base + "/api/Transactions/SubmitOrderRequest", {
      method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({
        id: merchant, currency: "UGX", amount: Number(payment.amount),
        description: "MCLASS " + payment.fee_type + " fee PRN " + payment.payment_reference,
        callback_url: callbackUrl, notification_id: ipnData.ipn_id,
        billing_address: { email_address: app.email || authData.user.email, phone_number: app.phone || "", country_code: "UG", first_name: names[0] || "Applicant", last_name: names.slice(1).join(" ") || "MCLASS" },
      }),
    });
    const orderData = await orderResponse.json();
    if (!orderResponse.ok || !orderData.redirect_url || !orderData.order_tracking_id) return json({ error: "Pesapal could not create the checkout. Please retry or use the manual payment route." }, 502);
    const { error: saveError } = await admin.from("admissions_payment_gateway_orders").insert({
      payment_id: payment.id, merchant_reference: merchant, order_tracking_id: orderData.order_tracking_id,
      redirect_url: orderData.redirect_url, provider_status: "checkout_created", amount: payment.amount, currency: "UGX",
      provider_payload: { status: orderData.status, message: orderData.message },
    });
    if (saveError) return json({ error: "Checkout was created but MCLASS could not save its tracking record. Contact the Bursar before retrying." }, 500);
    return json({ redirect_url: orderData.redirect_url, merchant_reference: merchant });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Payment checkout failed." }, 500);
  }
});
