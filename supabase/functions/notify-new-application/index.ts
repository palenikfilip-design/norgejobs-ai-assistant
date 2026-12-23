import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { appOrigin } from "../_shared/appOrigin.ts";
import { getSignedInUser, serviceClient } from "../_shared/auth.ts";
import { applicationNotification } from "./template.ts";

const Body = z.object({ application_id: z.string().uuid() });

// Tells the employer about one new application. The applicant only names the application;
// recipient, wording and whether an e-mail may go out at all are decided here.
Deno.serve(async (req) => {
  const reply = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
    const user = await getSignedInUser(req);
    if (!user) return reply({ error: "Unauthorized" }, 401);
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return reply({ error: parsed.error.flatten().fieldErrors }, 400);

    const key = Deno.env.get("RESEND_API_KEY");
    if (!key) return reply({ sent: false, reason: "email_not_configured" });

    const db = serviceClient();
    // One e-mail per applicant and offer, own application only, offer still open, daily total respected.
    const { data: claim, error: claimError } = await db.rpc("claim_application_notification", {
      _application_id: parsed.data.application_id, _user: user.userId,
    });
    if (claimError) return reply({ sent: false, reason: "check_failed" }, 503);
    if (claim === "not_found") return reply({ error: "Not found" }, 404);
    if (claim !== "ok") return reply({ sent: false, reason: claim });

    // Do not even load applicant-authored content into the email function.
    const { data: a } = await db.from("job_applications").select("company_id")
      .eq("id", parsed.data.application_id).eq("applicant_user_id", user.userId).maybeSingle();
    if (!a) return reply({ error: "Not found" }, 404);
    const { data: c } = await db.from("companies").select("contact_email, user_id").eq("id", a.company_id).maybeSingle();
    let to = c?.contact_email?.trim() || null;
    if (!to && c?.user_id) to = (await db.auth.admin.getUserById(c.user_id)).data.user?.email ?? null;
    if (!to || !z.string().email().safeParse(to).success) return reply({ sent: false, reason: "no_recipient" });

    const notification = applicationNotification(appOrigin(req));
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        from: Deno.env.get("RESEND_FROM") ?? "Leslie <onboarding@resend.dev>", to: [to],
        ...notification,
      }),
    });
    if (!r.ok) { console.error(`Resend failed [${r.status}]: ${(await r.text()).slice(0, 300)}`); return reply({ sent: false, reason: "send_failed" }); }
    return reply({ sent: true });
  } catch (e) {
    console.error("notify-new-application failed", e instanceof Error ? e.message : String(e));
    return reply({ sent: false, reason: "error" });
  }
});
