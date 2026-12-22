import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { requireSystemOrAdmin } from "../_shared/auth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const denied = await requireSystemOrAdmin(req, corsHeaders);
  if (denied) return denied;

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE);

  const { data: profiles, error } = await supabase
    .from("profiles")
    .select("user_id, avatar_json, needs_rescore");

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const eligible = (profiles ?? []).filter((p: any) => {
    const av = p.avatar_json;
    return av && typeof av === "object" && Object.keys(av).length > 0;
  });

  let usersScored = 0;
  let newMatches = 0;

  for (const p of eligible) {
    try {
      // Fetch user's active preset (search intent). Skip if none.
      const { data: presetRow } = await supabase
        .from("user_presets")
        .select("*")
        .eq("user_id", p.user_id)
        .eq("active", true)
        .limit(1)
        .maybeSingle();
      if (!presetRow) {
        console.log(`no active preset for ${p.user_id}, skipping`);
        continue;
      }
      const presetId = presetRow.id as string;

      // Cache: skip when user has fresh active matches and avatar hasn't changed
      if (!p.needs_rescore) {
        const cutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
        const { count } = await supabase
          .from("cached_matches")
          .select("id", { count: "exact", head: true })
          .eq("user_id", p.user_id)
          .eq("preset_id", presetId)
          .eq("is_active", true)
          .gte("scored_at", cutoff);
        if ((count ?? 0) > 0) {
          continue;
        }
      }

      const r = await fetch(`${SUPABASE_URL}/functions/v1/match-jobs`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${SERVICE_ROLE}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ user_id: p.user_id, avatar: p.avatar_json, preset: presetRow, language: "cs", replace: true }),
      });
      if (!r.ok) {
        console.error(`match-jobs failed for ${p.user_id}:`, r.status);
        continue;
      }
      // match-jobs stores the matches itself; only the count comes back.
      const data = await r.json();
      const rows = { length: Number(data?.count ?? 0) };
      if (rows.length === 0) {
        usersScored++;
        continue;
      }
      if (p.needs_rescore) {
        await supabase.from("profiles").update({ needs_rescore: false }).eq("user_id", p.user_id);
      }
      usersScored++;
      newMatches += rows.length;
    } catch (e) {
      console.error(`error for user ${p.user_id}:`, e);
    }
  }

  return new Response(
    JSON.stringify({
      ok: true,
      summary: `Scored ${usersScored} users, ${newMatches} new matches added`,
      users_scored: usersScored,
      new_matches: newMatches,
    }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
});