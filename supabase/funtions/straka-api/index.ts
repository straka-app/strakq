// @ts-nocheck
// =====================================================================
//  STRAKA — server function (Supabase Edge Function name: straka-api)
//  Plain JavaScript saved as index.ts. In  Supabase Dashboard → Edge Functions →
//  "Deploy a new function" → "Via Editor":  name it  straka-api , DELETE the sample
//  code inside the existing index.ts and paste this whole file there (ONE file only —
//  do not add a second file). No CLI or build tools needed.
//
//  It does four jobs the browser can't safely do:
//    1. paystack_init    – prices the plan on the SERVER and opens a Paystack transaction
//    2. paystack_verify  – confirms a payment right after the popup closes
//    3. (webhook)        – Paystack calls this when money lands; activates the plan
//    4. notify           – emails the admin / instructor (via Resend)
//
//  Secrets to set (Dashboard → Edge Functions → Secrets):
//    PAYSTACK_SECRET_KEY   sk_test_…  (later sk_live_…)
//    RESEND_API_KEY        re_…        (optional – only for email alerts)
//    ADMIN_EMAIL           straka.app@gmail.com
//    FROM_EMAIL            Straka <onboarding@resend.dev>   (use your own domain once verified)
//    APP_URL               https://your-domain.com          (no trailing slash)
//  IMPORTANT: after deploying, open the function → Details and switch OFF
//  "Enforce JWT verification". Only Paystack's webhook needs this (it has no Straka login,
//  so the gateway would reject it). The function checks the user's login itself.
//  If something misbehaves, open  Edge Functions → straka-api → Logs  to see the real error.
// =====================================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const env = (k, d = "") => Deno.env.get(k) ?? d;
const PAYSTACK_SECRET = env("PAYSTACK_SECRET_KEY");
const RESEND_KEY = env("RESEND_API_KEY");
const ADMIN_EMAIL = env("ADMIN_EMAIL", "straka.app@gmail.com");
const FROM = env("FROM_EMAIL", "Straka <onboarding@resend.dev>");
const APP_URL = env("APP_URL").replace(/\/$/, "");

const BASE_HEADERS = "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version, x-region, accept, prefer";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": BASE_HEADERS,
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
class Fail extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
const naira = (n) => "₦" + Number(n || 0).toLocaleString("en-NG");
const pad = (n) => String(n).padStart(2, "0");
const todayISO = () => { const d = new Date(); return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); };
function addMonthsISO(iso, m) {
  const d = new Date(iso + "T12:00:00Z"); const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + m); if (d.getUTCDate() < day) d.setUTCDate(0);
  return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
}

// ---------- email (Resend) ----------
async function sendEmail(to, subject, html, replyTo) {
  if (!RESEND_KEY) return false;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + RESEND_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to: [to], subject, html, ...(replyTo ? { reply_to: replyTo } : {}) }),
    });
    if (!r.ok) console.error("Resend:", await r.text());
    return r.ok;
  } catch (e) { console.error("Resend failed:", e); return false; }
}
const shell = (title, body) => `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#132A21">
  <div style="background:#0E3B2E;color:#F3F7EF;padding:18px 22px;border-radius:12px 12px 0 0">
    <b style="font-size:18px">Straka</b> <span style="color:#F7C766;font-size:12px;letter-spacing:.1em">&nbsp;${esc(title)}</span></div>
  <div style="background:#fff;border:1px solid #dfe5da;border-top:0;padding:22px;border-radius:0 0 12px 12px;line-height:1.55">${body}</div></div>`;
const row = (k, v) => `<tr><td style="padding:6px 14px 6px 0;color:#5C6E63;font-size:13px">${esc(k)}</td><td style="padding:6px 0;font-weight:600">${v}</td></tr>`;
const adminLink = () => APP_URL ? `<p><a href="${esc(APP_URL)}/admin.html" style="background:#0E3B2E;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600">Open admin panel</a></p>` : "";

// ---------- profiles (select * so a missing optional column can never break a query) ----------
async function getProfile(db, id) {
  const { data } = await db.from("profiles").select("*").eq("id", id).maybeSingle();
  const p = data || {};
  if (!p.email) {
    try { const r = await db.auth.admin.getUserById(id); if (r && r.data && r.data.user) p.email = r.data.user.email; } catch (e) { /* ignore */ }
  }
  return p;
}

// ---------- crypto ----------
async function hmacSha512Hex(secret, text) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0;
}

// ---------- pricing (the ONLY place the real price is decided) ----------
const DEFAULT_BILLING = { first_min_months: 3, terms: [
  { months: 1, enabled: true, discount_pct: 0 }, { months: 3, enabled: true, discount_pct: 0 },
  { months: 6, enabled: true, discount_pct: 0 }, { months: 12, enabled: true, discount_pct: 0 } ] };
function normalizeBilling(v) {
  const b = v || {};
  return {
    first_min: Number(b.first_min_months) || 3,
    terms: ((b.terms && b.terms.length) ? b.terms : DEFAULT_BILLING.terms)
      .map((t) => ({ months: Number(t.months), enabled: t.enabled !== false, discount_pct: Number(t.discount_pct) || 0 })),
  };
}
async function computePrice(db, { tierId, months, code, instructorId }) {
  const { data: tier } = await db.from("platform_tiers").select("*").eq("id", tierId).maybeSingle();
  if (!tier) throw new Fail("That plan could not be found");
  if (!tier.active) throw new Fail("That plan is not available right now");
  if (tier.coming_soon) throw new Fail("That plan is coming soon");
  const price = Number(tier.price) || 0;
  if (price <= 0) throw new Fail("That plan has no price set yet");

  const { data: bs } = await db.from("platform_settings").select("value").eq("key", "billing").maybeSingle();
  const billing = normalizeBilling(bs && bs.value);
  const m = Number(months);
  const term = billing.terms.find((t) => t.months === m && t.enabled);
  if (!term) throw new Fail("That billing period is not available");

  const { data: prior } = await db.from("instructor_subscriptions").select("id").eq("instructor_id", instructorId).eq("paid", true).in("status", ["active", "expired"]).limit(1);
  if (!(prior && prior.length) && m < billing.first_min) throw new Fail("Your first subscription needs at least " + billing.first_min + " months");

  const base = price * m;
  const termDisc = Math.round(base * term.discount_pct / 100);
  const sub = base - termDisc;
  let couponDisc = 0, appliedCode = null;
  if (code) {
    const clean = String(code).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    const { data: all } = await db.from("discount_codes").select("*").eq("active", true);
    const d = (all || []).find((c) => String(c.code).toUpperCase() === clean);
    if (!d) throw new Fail("That discount code is not valid");
    if (d.expires_on && d.expires_on < todayISO()) throw new Fail("That discount code has expired");
    if (d.tier_id && String(d.tier_id) !== String(tier.id)) throw new Fail("That code does not apply to this plan");
    if (d.min_months && m < Number(d.min_months)) throw new Fail("That code needs at least " + d.min_months + " months");
    if (d.max_uses) {
      const { data: used } = await db.from("instructor_subscriptions").select("id").eq("discount_code", d.code).in("status", ["pending", "active", "expired"]).neq("instructor_id", instructorId);
      if ((used || []).length >= Number(d.max_uses)) throw new Fail("That discount code has been fully redeemed");
    }
    couponDisc = d.type === "percent" ? Math.round(sub * Number(d.value) / 100) : Math.min(Number(d.value) || 0, sub);
    appliedCode = d.code;
  }
  return { tier, months: m, base, termDisc, couponDisc, total: Math.max(0, sub - couponDisc), code: appliedCode };
}

// ---------- Paystack ----------
async function paystack(path, init) {
  if (!PAYSTACK_SECRET) throw new Fail("Paystack is not configured yet (missing PAYSTACK_SECRET_KEY)", 500);
  const r = await fetch("https://api.paystack.co" + path, { ...init, headers: { Authorization: "Bearer " + PAYSTACK_SECRET, "Content-Type": "application/json" } });
  let j = {}; try { j = await r.json(); } catch (e) { /* ignore */ }
  if (!r.ok || j.status === false) throw new Fail("Paystack: " + (j.message || r.status), 502);
  return j;
}

async function paystackInit(db, user, body) {
  const { data: methods } = await db.from("platform_settings").select("value").eq("key", "payment_methods").maybeSingle();
  if (methods && methods.value && methods.value.paystack === false) throw new Fail("Online payment is switched off");
  const { data: sub } = await db.from("instructor_subscriptions").select("*").eq("id", body.subscription_id).maybeSingle();
  if (!sub || sub.instructor_id !== user.id) throw new Fail("Request not found", 404);
  if (sub.status !== "pending") throw new Fail("This request is no longer pending");

  const p = await computePrice(db, { tierId: sub.tier_id, months: sub.months, code: body.code || sub.discount_code, instructorId: user.id });
  const prof = await getProfile(db, user.id);
  const email = prof.email || user.email;
  if (!email) throw new Fail("Your account has no email address");

  const reference = "STRK_" + crypto.randomUUID().replace(/-/g, "").slice(0, 20).toUpperCase();
  const kobo = Math.round(p.total * 100);
  await db.from("instructor_subscriptions").update({ months: p.months, amount: p.total, discount_code: p.code, discount_amount: p.termDisc + p.couponDisc }).eq("id", sub.id);
  const { data: attempt, error } = await db.from("payment_attempts").insert({
    reference, subscription_id: String(sub.id), instructor_id: user.id, tier_id: String(p.tier.id), months: p.months,
    amount_kobo: kobo, discount_code: p.code, discount_amount: p.termDisc + p.couponDisc, status: "initialized",
  }).select().single();
  if (error || !attempt) throw new Fail("Could not start the payment: " + (error && error.message), 500);

  if (kobo <= 0) { await activate(db, attempt, 0, "discount_code"); return { free: true, reference }; }

  const j = await paystack("/transaction/initialize", { method: "POST", body: JSON.stringify({
    email, amount: kobo, currency: "NGN", reference,
    callback_url: APP_URL ? APP_URL + "/index.html?paystack=1" : undefined,
    metadata: { subscription_id: String(sub.id), instructor_id: user.id, plan: p.tier.name, months: p.months,
      custom_fields: [{ display_name: "Plan", variable_name: "plan", value: p.tier.name + " · " + p.months + " mo" }] },
  }) });
  return { access_code: j.data.access_code, authorization_url: j.data.authorization_url, reference, amount: p.total };
}

async function paystackVerify(db, user, body) {
  const { data: attempt } = await db.from("payment_attempts").select("*").eq("reference", String(body.reference || "")).maybeSingle();
  if (!attempt) throw new Fail("Payment not found", 404);
  if (attempt.instructor_id !== user.id) {
    const { data: me } = await db.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (!me || me.role !== "admin") throw new Fail("Not allowed", 403);
  }
  if (attempt.status === "success") return { status: "success" };
  const j = await paystack("/transaction/verify/" + encodeURIComponent(attempt.reference), { method: "GET" });
  return { status: await settle(db, attempt, j.data) };
}

/** Compares what Paystack says was paid with what WE priced, then activates. */
async function settle(db, attempt, d) {
  if (d.status !== "success") return d.status || "pending";
  if (Number(d.amount) !== Number(attempt.amount_kobo) || String(d.currency || "NGN") !== "NGN") {
    await db.from("payment_attempts").update({ status: "failed", gateway_response: "AMOUNT MISMATCH: paid " + d.amount + " expected " + attempt.amount_kobo }).eq("id", attempt.id);
    await sendEmail(ADMIN_EMAIL, "⚠ Paystack amount mismatch — " + attempt.reference,
      shell("ADMIN ALERT", `<p>A payment did not match the price we expected, so <b>nothing was activated</b>.</p><table>${row("Reference", esc(attempt.reference))}${row("Paid", naira(Number(d.amount) / 100))}${row("Expected", naira(attempt.amount_kobo / 100))}</table>${adminLink()}`));
    return "mismatch";
  }
  await activate(db, attempt, Number(d.amount), d.channel || "paystack", d.gateway_response);
  return "success";
}

/** Marks the attempt paid (once only) and switches the plan on. Safe to call twice. */
async function activate(db, attempt, paidKobo, channel, gateway) {
  const now = new Date().toISOString();
  const { data: claimed } = await db.from("payment_attempts").update({ status: "success", paid_at: now, channel: channel || null, gateway_response: gateway || null }).eq("id", attempt.id).neq("status", "success").select();
  if (!claimed || !claimed.length) return { already: true };

  const today = todayISO();
  const { data: sub } = await db.from("instructor_subscriptions").select("*").eq("id", attempt.subscription_id).maybeSingle();
  const { data: actives } = await db.from("instructor_subscriptions").select("*").eq("instructor_id", attempt.instructor_id).eq("status", "active");
  const prev = (actives || []).find((x) => String(x.tier_id) === String(attempt.tier_id) && x.ends_on && x.ends_on >= today);
  const start = prev ? prev.ends_on : today;
  const end = addMonthsISO(start, attempt.months);
  const patch = {
    status: "active", paid: true, tier_id: attempt.tier_id, months: attempt.months, amount: paidKobo / 100,
    discount_code: attempt.discount_code, discount_amount: attempt.discount_amount,
    starts_on: start, ends_on: end, payment_confirmed_at: now, payment_reference: attempt.reference,
  };
  let subId;
  if (sub && sub.status === "pending") { await db.from("instructor_subscriptions").update(patch).eq("id", sub.id); subId = sub.id; }
  else { const { data: r } = await db.from("instructor_subscriptions").insert({ instructor_id: attempt.instructor_id, ...patch }).select().single(); subId = r && r.id; }
  await db.from("instructor_subscriptions").update({ status: "expired" }).eq("instructor_id", attempt.instructor_id).eq("status", "active").neq("id", subId);
  await db.from("instructor_subscriptions").update({ status: "cancelled" }).eq("instructor_id", attempt.instructor_id).eq("status", "pending").neq("id", subId);

  // emails (best effort)
  const [inst, { data: tier }] = await Promise.all([
    getProfile(db, attempt.instructor_id),
    db.from("platform_tiers").select("name").eq("id", attempt.tier_id).maybeSingle(),
  ]);
  const name = (inst && (inst.full_name || inst.username || inst.email)) || "An instructor";
  const plan = (tier && tier.name) || "plan";
  await sendEmail(ADMIN_EMAIL, "Paystack payment received — " + name + " · " + plan + " (" + naira(paidKobo / 100) + ")",
    shell("PAYMENT RECEIVED", `<p><b>${esc(name)}</b> paid online and their plan was <b>activated automatically</b>.</p><table>${row("Plan", esc(plan))}${row("Period", attempt.months + " month" + (attempt.months === 1 ? "" : "s"))}${row("Amount", naira(paidKobo / 100))}${attempt.discount_code ? row("Code", esc(attempt.discount_code)) : ""}${row("Active until", esc(end))}${row("Reference", esc(attempt.reference))}</table>${adminLink()}`));
  if (inst && inst.email) {
    await sendEmail(inst.email, "Your Straka " + plan + " plan is active",
      shell("PLAN ACTIVE", `<p>Hi ${esc(inst.full_name || inst.username || "there")},</p><p>Thanks — your payment of <b>${naira(paidKobo / 100)}</b> was received and your <b>${esc(plan)}</b> plan is now <b>active until ${esc(end)}</b>.</p>`), ADMIN_EMAIL);
  }
  return { activated: true, ends_on: end };
}

async function paystackWebhook(db, raw, sig) {
  if (!PAYSTACK_SECRET) return json({ error: "not configured" }, 500);
  const expected = await hmacSha512Hex(PAYSTACK_SECRET, raw);
  if (!safeEqual(expected, String(sig))) return json({ error: "bad signature" }, 401);
  let evt = {}; try { evt = JSON.parse(raw); } catch (e) { return json({ error: "bad body" }, 400); }
  const ref = evt.data && evt.data.reference;
  if (!ref) return json({ ok: true, ignored: true });
  const { data: attempt } = await db.from("payment_attempts").select("*").eq("reference", ref).maybeSingle();
  if (!attempt) return json({ ok: true, ignored: "unknown reference" });
  if (evt.event === "charge.success") {
    // double-check with Paystack itself rather than trusting the payload alone
    const j = await paystack("/transaction/verify/" + encodeURIComponent(ref), { method: "GET" });
    await settle(db, attempt, j.data);
  } else if (evt.event === "charge.failed" && attempt.status === "initialized") {
    await db.from("payment_attempts").update({ status: "failed", gateway_response: (evt.data && evt.data.gateway_response) || "failed" }).eq("id", attempt.id);
  }
  return json({ ok: true });
}

// ---------- email notifications (manual-payment flow + extras) ----------
async function notify(db, user, body) {
  const { event, subscription_id, reason } = body;
  const { data: sub } = await db.from("instructor_subscriptions").select("*").eq("id", subscription_id).maybeSingle();
  if (!sub) throw new Fail("Not found", 404);
  const [{ data: me }, inst, { data: tier }] = await Promise.all([
    db.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    getProfile(db, sub.instructor_id),
    db.from("platform_tiers").select("name,price").eq("id", sub.tier_id).maybeSingle(),
  ]);
  const isAdmin = me && me.role === "admin";
  const name = (inst && (inst.full_name || inst.username || inst.email)) || "An instructor";
  const planName = (tier && tier.name) || "plan";

  if (["request", "payment_reported", "receipt_added"].includes(event)) {
    if (user.id !== sub.instructor_id && !isAdmin) throw new Fail("Forbidden", 403);
    if (sub.status !== "pending") return { skipped: "not pending" };
    if (event === "payment_reported" && !sub.payment_claimed_at) return { skipped: "no claim" };
    let receiptLine = "—";
    if (sub.receipt_path) {
      const { data: signed } = await db.storage.from("payment-receipts").createSignedUrl(sub.receipt_path, 60 * 60 * 24 * 7);
      receiptLine = signed && signed.signedUrl ? `<a href="${esc(signed.signedUrl)}">View receipt</a> (link valid 7 days)` : "Attached";
    }
    const subject = { request: `New plan request — ${name} · ${planName}`, payment_reported: `Payment reported — ${name} · ${planName} (${naira(sub.amount ?? (tier && tier.price))})`, receipt_added: `Receipt added — ${name} · ${planName}` }[event];
    const lead = { request: "requested a new plan.", payment_reported: "says they have paid by bank transfer. Please check your bank and confirm.", receipt_added: "attached a payment receipt." }[event];
    await sendEmail(ADMIN_EMAIL, subject, shell("ADMIN ALERT", `<p><b>${esc(name)}</b> ${lead}</p><table>${row("Plan", esc(planName))}${row("Period", sub.months ? esc(sub.months) + " month" + (sub.months === 1 ? "" : "s") : "—")}${row("Amount expected", naira(sub.amount ?? (tier && tier.price)))}${sub.discount_code ? row("Discount code", esc(sub.discount_code)) : ""}${row("Reference", esc(sub.payment_reference || "—"))}${row("Receipt", receiptLine)}${row("Email", esc((inst && inst.email) || "—"))}${row("Phone", esc((inst && inst.phone) || "—"))}</table>${adminLink()}`), inst && inst.email);
    return { ok: true };
  }
  if (["confirmed", "rejected"].includes(event)) {
    if (!isAdmin) throw new Fail("Forbidden", 403);
    if (!inst || !inst.email) return { skipped: "no instructor email" };
    if (event === "confirmed") {
      if (sub.status !== "active") return { skipped: "not active" };
      await sendEmail(inst.email, `Your Straka ${planName} plan is active`, shell("PLAN ACTIVE", `<p>Hi ${esc(inst.full_name || inst.username || "there")},</p><p>Your payment has been confirmed and your <b>${esc(planName)}</b> plan is now <b>active</b>${sub.ends_on ? ` until <b>${esc(sub.ends_on)}</b>` : ""}.</p><p>Thank you for subscribing!</p>`));
    } else {
      if (sub.status !== "cancelled") return { skipped: "not cancelled" };
      await sendEmail(inst.email, `About your Straka ${planName} plan request`, shell("PLAN REQUEST", `<p>Hi ${esc(inst.full_name || inst.username || "there")},</p><p>We couldn't confirm your request for the <b>${esc(planName)}</b> plan.${reason ? ` Note from admin: <i>${esc(reason)}</i>` : ""}</p><p>If you've already paid, reply to this email with your receipt and we'll sort it out.</p>`), ADMIN_EMAIL);
    }
    return { ok: true };
  }
  throw new Fail("Unknown event");
}

// ---------- entry point ----------
async function handle(req) {
  if (req.method === "OPTIONS") {
    // Echo back whatever headers the browser asked to send, so a newer supabase-js can never be blocked.
    const asked = req.headers.get("access-control-request-headers");
    return new Response("ok", { status: 200, headers: { ...CORS, "Access-Control-Allow-Headers": asked ? asked + ", " + BASE_HEADERS : BASE_HEADERS, "Access-Control-Max-Age": "86400" } });
  }
  const url = env("SUPABASE_URL"), anon = env("SUPABASE_ANON_KEY"), service = env("SUPABASE_SERVICE_ROLE_KEY");
  const db = createClient(url, service);
  const raw = await req.text();

  // Paystack → us (signed, no login token)
  const sig = req.headers.get("x-paystack-signature");
  if (sig) return await paystackWebhook(db, raw, sig);

  // Browser → us (must be logged in)
  const userClient = createClient(url, anon, { global: { headers: { Authorization: req.headers.get("Authorization") || "" } } });
  const { data: u } = await userClient.auth.getUser();
  const user = u && u.user;
  if (!user) return json({ error: "Please sign in again" }, 401);
  let body = {}; try { body = raw ? JSON.parse(raw) : {}; } catch (e) { return json({ error: "Bad request" }, 400); }

  switch (body.action) {
    case "ping": {
      const { data: me } = await db.from("profiles").select("role").eq("id", user.id).maybeSingle();
      const admin = !!(me && me.role === "admin");
      return json({ ok: true, is_admin: admin, resend_configured: !!RESEND_KEY, paystack_configured: !!PAYSTACK_SECRET,
        paystack_mode: admin ? (PAYSTACK_SECRET.startsWith("sk_live") ? "live" : PAYSTACK_SECRET.startsWith("sk_test") ? "test" : "unknown") : undefined,
        webhook_url: admin ? url + "/functions/v1/straka-api" : undefined, admin_email: admin ? ADMIN_EMAIL : undefined, app_url: admin ? APP_URL : undefined });
    }
    case "paystack_init": return json(await paystackInit(db, user, body));
    case "paystack_verify": return json(await paystackVerify(db, user, body));
    case "notify": return json(await notify(db, user, body));
    default: return json({ error: "Unknown action" }, 400);
  }
}

Deno.serve(async (req) => {
  try { return await handle(req); }
  catch (e) {
    if (e instanceof Fail) return json({ error: e.message }, e.status);
    console.error(e); return json({ error: "Something went wrong on the server" }, 500);
  }
});
