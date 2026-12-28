// Supabase Edge Function: straka-notify
// Emails the admin when an instructor requests a plan / reports payment / adds a receipt,
// and emails the instructor when the admin confirms or rejects.
//
// Deploy:   supabase functions deploy straka-notify
// Secrets:  supabase secrets set RESEND_API_KEY=re_xxx ADMIN_EMAIL=straka.app@gmail.com \
//             FROM_EMAIL="Straka <onboarding@resend.dev>" APP_URL=https://your-domain
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ADMIN_EMAIL = Deno.env.get("ADMIN_EMAIL") ?? "straka.app@gmail.com";
const FROM = Deno.env.get("FROM_EMAIL") ?? "Straka <onboarding@resend.dev>";
const RESEND_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const APP_URL = (Deno.env.get("APP_URL") ?? "").replace(/\/$/, "");

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]!));
const naira = (n: unknown) => "₦" + Number(n || 0).toLocaleString("en-NG");

async function sendEmail(to: string, subject: string, html: string, replyTo?: string) {
  if (!RESEND_KEY) throw new Error("RESEND_API_KEY is not set");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], subject, html, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  if (!r.ok) throw new Error("Resend: " + (await r.text()));
}

const shell = (title: string, body: string) => `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#132A21">
  <div style="background:#0E3B2E;color:#F3F7EF;padding:18px 22px;border-radius:12px 12px 0 0">
    <b style="font-size:18px">Straka</b> <span style="color:#F7C766;font-size:12px;letter-spacing:.1em">&nbsp;${esc(title)}</span>
  </div>
  <div style="background:#fff;border:1px solid #dfe5da;border-top:0;padding:22px;border-radius:0 0 12px 12px;line-height:1.55">${body}</div>
</div>`;
const row = (k: string, v: unknown) =>
  `<tr><td style="padding:6px 14px 6px 0;color:#5C6E63;font-size:13px">${esc(k)}</td><td style="padding:6px 0;font-weight:600">${v}</td></tr>`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(url, anon, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: "unauthorized" }, 401);

    const { event, subscription_id, reason } = await req.json();
    const db = createClient(url, service);

    if (event === "ping") {
      const { data: who } = await db.from("profiles").select("role").eq("id", user.id).maybeSingle();
      return json({ ok: true, resend_configured: !!RESEND_KEY, admin_email: ADMIN_EMAIL, is_admin: who?.role === "admin" });
    }

    const { data: sub } = await db.from("instructor_subscriptions").select("*").eq("id", subscription_id).maybeSingle();
    if (!sub) return json({ error: "not found" }, 404);
    const [{ data: me }, { data: inst }, { data: tier }] = await Promise.all([
      db.from("profiles").select("role").eq("id", user.id).maybeSingle(),
      db.from("profiles").select("full_name,username,email,phone").eq("id", sub.instructor_id).maybeSingle(),
      db.from("platform_tiers").select("name,price").eq("id", sub.tier_id).maybeSingle(),
    ]);
    const isAdmin = me?.role === "admin";
    const name = inst?.full_name || inst?.username || inst?.email || "An instructor";
    const planName = tier?.name ?? "plan";
    const adminLink = APP_URL ? `<p><a href="${esc(APP_URL)}/admin.html" style="background:#0E3B2E;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600">Open admin panel</a></p>` : "";

    if (["request", "payment_reported", "receipt_added"].includes(event)) {
      if (user.id !== sub.instructor_id && !isAdmin) return json({ error: "forbidden" }, 403);
      if (sub.status !== "pending") return json({ skipped: "not pending" });
      if (event === "payment_reported" && !sub.payment_claimed_at) return json({ skipped: "no claim" });

      let receiptLine = "—";
      if (sub.receipt_path) {
        const { data: signed } = await db.storage.from("payment-receipts").createSignedUrl(sub.receipt_path, 60 * 60 * 24 * 7);
        receiptLine = signed?.signedUrl ? `<a href="${esc(signed.signedUrl)}">View receipt</a> (link valid 7 days)` : "Attached";
      }
      const subject = {
        request: `New plan request — ${name} · ${planName}`,
        payment_reported: `Payment reported — ${name} · ${planName} (${naira(sub.amount ?? tier?.price)})`,
        receipt_added: `Receipt added — ${name} · ${planName}`,
      }[event as string]!;
      const lead = {
        request: "requested a new plan.",
        payment_reported: "says they have paid. Please check your bank and confirm.",
        receipt_added: "attached a payment receipt.",
      }[event as string]!;
      const html = shell("ADMIN ALERT", `
        <p><b>${esc(name)}</b> ${lead}</p>
        <table style="border-collapse:collapse">
          ${row("Plan", esc(planName))}
          ${row("Period", sub.months ? `${esc(sub.months)} month${sub.months === 1 ? "" : "s"}` : "—")}
          ${row("Amount expected", naira(sub.amount ?? tier?.price))}
          ${sub.discount_code ? row("Discount code", `${esc(sub.discount_code)} (−${naira(sub.discount_amount)})`) : ""}
          ${row("Reference", esc(sub.payment_reference || "—"))}
          ${row("Receipt", receiptLine)}
          ${row("Email", esc(inst?.email || "—"))}
          ${row("Phone", esc(inst?.phone || "—"))}
        </table>${adminLink}`);
      await sendEmail(ADMIN_EMAIL, subject, html, inst?.email ?? undefined);
      return json({ ok: true });
    }

    if (["confirmed", "rejected"].includes(event)) {
      if (!isAdmin) return json({ error: "forbidden" }, 403);
      if (!inst?.email) return json({ skipped: "no instructor email" });
      if (event === "confirmed") {
        if (sub.status !== "active") return json({ skipped: "not active" });
        const html = shell("PLAN ACTIVE", `
          <p>Hi ${esc(inst.full_name || inst.username || "there")},</p>
          <p>Your payment has been confirmed and your <b>${esc(planName)}</b> plan is now <b>active</b>${sub.ends_on ? ` until <b>${esc(sub.ends_on)}</b>` : ""}.</p>
          <p>Thank you for subscribing — enjoy the extra client slots!</p>`);
        await sendEmail(inst.email, `Your Straka ${planName} plan is active`, html);
      } else {
        if (sub.status !== "cancelled") return json({ skipped: "not cancelled" });
        const html = shell("PLAN REQUEST", `
          <p>Hi ${esc(inst.full_name || inst.username || "there")},</p>
          <p>We couldn't confirm your request for the <b>${esc(planName)}</b> plan.${reason ? ` Note from admin: <i>${esc(reason)}</i>` : ""}</p>
          <p>If you've already paid, please reply to this email with your receipt and we'll sort it out quickly.</p>`);
        await sendEmail(inst.email, `About your Straka ${planName} plan request`, html, ADMIN_EMAIL);
      }
      return json({ ok: true });
    }
    return json({ error: "unknown event" }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
